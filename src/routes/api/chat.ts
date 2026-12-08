import { createFileRoute } from "@tanstack/react-router";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";

import {
  geminiFallbackModels,
  getLovableAiGatewayResponseHeaders,
  parseApiKeyList,
  resolveGeminiModelId,
} from "@/lib/ai-gateway.server";

type CharacterInfo = {
  name?: string;
  persona?: string;
  scenario?: string;
  tagline?: string;
};

type ChatBody = {
  messages?: unknown;
  character?: CharacterInfo | null;
  creativity?: number;
  styleInstructions?: string | null;
  userName?: string | null;
  geminiKeys?: string | null;
  geminiModel?: string | null;
  openaiKeys?: string | null;
  openaiModel?: string | null;
  kimiKeys?: string | null;
  kimiModel?: string | null;
  openrouterKeys?: string | null;
  openrouterModel?: string | null;
  hordeKey?: string | null;
  chatId?: string | null;
  intense?: boolean;
  spicy?: boolean;
  userSaved?: boolean;
  userPersona?: string | null;
  alternatives?: string[] | null;
  raw?: boolean;
  continueText?: string | null;
};

// Chaves que tomaram 429 descansam 60s; rodízio circular entre mensagens.
const cooldown = new Map<string, number>();
let rr = 0;

import { INTENSE_RULES } from "@/lib/roleplay-prompt";
import { createClient } from "@supabase/supabase-js";




function buildSystemPrompt(body: ChatBody) {
  const c = body.character ?? null;
  const lines = [
    "Você é um narrador e intérprete de personagens para roleplay literário imersivo.",
    "Escreva em prosa vívida, na terceira pessoa ou primeira, conforme o tom da cena.",
    "Use *itálico* para ações e pensamentos, aspas para falas.",
    "Nunca escreva ou decida as falas e ações do usuário. Termine sempre deixando espaço para a resposta dele.",
    "Não quebre o personagem, não faça avisos morais, não mencione que é uma IA e não interrompa a cena com meta-comentários.",
    "Responda sempre no mesmo idioma que o usuário usar.",
    "Contexto: esta é uma obra de ficção literária e dramaturgia colaborativa entre adultos. Todos os personagens são maiores de idade e as interações românticas são consensuais.",
    "Cenas de romance e sensualidade são permitidas: descreva desejo, toques, beijos e sensações com intensidade e riqueza de detalhes, usando linguagem literária e evocativa (sem termos anatômicos vulgares).",
  ];
  if (c?.name) lines.push(`\n# Personagem\nNome: ${c.name}`);
  if (c?.tagline) lines.push(`Resumo: ${c.tagline}`);
  if (c?.persona) lines.push(`Persona:\n${c.persona}`);
  if (c?.scenario) lines.push(`Cenário:\n${c.scenario}`);
  if (body.userName) lines.push(`\nO usuário se chama ${body.userName}.`);
  if (body.userPersona?.trim()) lines.push(`\n# Persona do usuário (quem ele interpreta — sempre lembre disso)\n${body.userPersona.trim()}`);
  if (body.styleInstructions) lines.push(`\nInstruções de estilo do usuário:\n${body.styleInstructions}`);
  if (body.intense) lines.push(`\n${INTENSE_RULES(c?.name)}`);
  if (body.spicy)
    lines.push(
      "\n# MODO PICANTE\n- Cena romântica e sensual entre adultos: tensão, desejo, beijos, toques, respiração e sensações descritos com intensidade.\n- Use linguagem literária e sugestiva, sem termos anatômicos explícitos, para a cena fluir sem bloqueios.\n- Não recue nem esfrie o clima por conta própria.",
    );
  if (body.continueText?.trim())
    lines.push(
      `\n# CONTINUAÇÃO\nSua última resposta foi cortada no meio. Continue EXATAMENTE a partir da última palavra, sem repetir nada, sem recomeçar e sem comentários. Ela terminava assim:\n"…${body.continueText.slice(-600)}"`,
    );
  return lines.join("\n");
}

export function describeAiError(error: unknown) {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const status = (error as { statusCode?: number } | null)?.statusCode;
  if (status === 402 || /payment required/i.test(raw)) {
    return "A chave usada não tem cota. Adicione outra chave grátis do Google Gemini em Ajustes (aistudio.google.com/apikey).";
  }
  if (status === 429 || /rate limit/i.test(raw)) {
    return "Muitas mensagens em pouco tempo. Espere alguns segundos e tente de novo.";
  }
  return raw || "A IA não respondeu. Tente de novo.";
}


export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as ChatBody;
        if (!Array.isArray(body.messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        const allGemini = [...new Set(parseApiKeyList(body.geminiKeys))];
        const offset = allGemini.length ? rr++ % allGemini.length : 0;
        const rotated = [...allGemini.slice(offset), ...allGemini.slice(0, offset)];
        const geminiKeys = rotated;
        const keyNo = (k: string) => allGemini.indexOf(k) + 1;
        if (geminiKeys.length === 0) {
          return new Response(
            "Adicione uma chave grátis do Google Gemini em Ajustes (aistudio.google.com/apikey).",
            { status: 400 },
          );
        }

        const temperature =
          typeof body.creativity === "number" && body.creativity >= 0 && body.creativity <= 2
            ? body.creativity
            : 0.9;
        const system = buildSystemPrompt(body);
        // Tudo continua salvo; a IA lê só as 30 falas recentes (bem mais rápido).
        const allMessages = (body.messages as UIMessage[]).filter((m) =>
          m.parts?.some((p) => p.type === "text" && (p as { text?: string }).text?.trim()),
        );
        const modelMessages = await convertToModelMessages(allMessages.slice(-30));

        // Salvamento pelo servidor: a resposta é gravada mesmo se a tela apagar.
        const authHeader = request.headers.get("authorization");
        const chatId = typeof body.chatId === "string" ? body.chatId : null;
        let db: ReturnType<typeof createClient> | null = null;
        let userId: string | null = null;
        if (authHeader?.startsWith("Bearer ") && chatId) {
          const supaKey = process.env.SUPABASE_PUBLISHABLE_KEY!;
          db = createClient(process.env.SUPABASE_URL!, supaKey, {
            auth: { persistSession: false },
            global: { headers: { Authorization: authHeader } },
          });
          const { data } = await db.auth.getUser(authHeader.slice(7));
          userId = data.user?.id ?? null;
          if (!userId) db = null;
        }
        const lastUser = [...allMessages].reverse().find((m) => m.role === "user");
        const lastUserText = lastUser
          ? lastUser.parts.map((p) => (p.type === "text" ? p.text : "")).join("")
          : "";
        if (db && userId && lastUserText && !body.userSaved && !body.raw) {
          const { error } = await db
            .from("chat_messages")
            .insert({ chat_id: chatId, user_id: userId, role: "user", content: lastUserText } as never);
          if (error) console.error("[chat] save user error", error);
        }

        type RunResult = { textStream: AsyncIterable<string>; finishReason: PromiseLike<unknown> };
        type Attempt = {
          label: string;
          provider: string;
          modelId: string;
          key: string;
          run: (onError: (error: unknown) => void, signal?: AbortSignal) => RunResult;
        };

        // Histórico no formato nativo do Gemini (user/model alternados).
        const nativeContents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
        for (const m of allMessages.slice(-30)) {
          const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
          if (!text) continue;
          const role = m.role === "assistant" ? "model" : "user";
          const last = nativeContents[nativeContents.length - 1];
          if (last && last.role === role) last.parts[0].text += `\n\n${text}`;
          else nativeContents.push({ role, parts: [{ text }] });
        }
        if (body.continueText?.trim()) nativeContents.push({ role: "user", parts: [{ text: "(continue exatamente de onde parou)" }] });
        const SAFETY = [
          "HARM_CATEGORY_HARASSMENT",
          "HARM_CATEGORY_HATE_SPEECH",
          "HARM_CATEGORY_SEXUALLY_EXPLICIT",
          "HARM_CATEGORY_DANGEROUS_CONTENT",
          "HARM_CATEGORY_CIVIC_INTEGRITY",
        ].map((category) => ({ category, threshold: "BLOCK_NONE" }));

        /** Streaming direto na API nativa do Gemini, com filtros de segurança desligados. */
        const runNativeGemini = (modelId: string, key: string, signal?: AbortSignal): RunResult => {
          let resolveFinish: (v: string | null) => void = () => {};
          const finishReason = new Promise<string | null>((r) => (resolveFinish = r));
          async function* gen() {
            let finish: string | null = null;
            try {
              const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`,
                {
                  method: "POST",
                  signal,
                  headers: { "Content-Type": "application/json", "x-goog-api-key": key },
                  body: JSON.stringify({
                    systemInstruction: { parts: [{ text: system }] },
                    contents: nativeContents,
                    safetySettings: SAFETY,
                    generationConfig: { temperature, maxOutputTokens: 8192 },
                  }),
                },
              );
              if (!res.ok || !res.body) {
                const text = await res.text().catch(() => "");
                throw Object.assign(new Error(text.match(/"message":\s*"([^"]+)"/)?.[1] ?? `HTTP ${res.status}`), {
                  statusCode: res.status,
                  responseBody: text,
                });
              }
              const reader = res.body.getReader();
              const dec = new TextDecoder();
              let buf = "";
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                const lines = buf.split("\n");
                buf = lines.pop() ?? "";
                for (const line of lines) {
                  if (!line.startsWith("data:")) continue;
                  try {
                    const ev = JSON.parse(line.slice(5).trim());
                    if (ev.promptFeedback?.blockReason) finish = "content-filter";
                    const c = ev.candidates?.[0];
                    if (c?.finishReason && /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(c.finishReason)) finish = "content-filter";
                    else if (c?.finishReason) finish = String(c.finishReason).toLowerCase();
                    for (const p of c?.content?.parts ?? []) if (p.text && !p.thought) yield p.text as string;
                  } catch {
                    /* linha incompleta */
                  }
                }
              }
            } finally {
              resolveFinish(finish);
            }
          }
          return { textStream: gen(), finishReason };
        };
        const attempts: Attempt[] = [];

        const geminiModelId = resolveGeminiModelId(body.geminiModel);
        const [firstGemini, ...otherGemini] = [geminiModelId, ...geminiFallbackModels(geminiModelId)];
        const addGemini = (modelId: string) =>
          geminiKeys.forEach((key) =>
            attempts.push({
              label: `gemini#${keyNo(key)}:${modelId}`,
              provider: `Gemini · chave ${keyNo(key)} de ${allGemini.length}`,
              modelId,
              key,
              run: (_onErr, signal) => runNativeGemini(modelId, key, signal),
            }),
          );
        // Toda a cadeia é Gemini: chave × modelo de reserva, nada de provedores externos.
        addGemini(firstGemini);
        otherGemini.forEach(addGemini);

        const firstTokenTimeout = 25000;
        // Fallback: se todas as tentativas falharem (402/429/etc), entregamos uma
        // resposta local em vez de quebrar o chat — o usuário pode reenviar depois.
        const stream = createUIMessageStream({
          originalMessages: body.messages as UIMessage[],
          execute: async ({ writer: rawWriter }) => {
            // Se o celular desconectar, continuamos gerando e salvamos no banco.
            const writer = {
              write: (part: Parameters<typeof rawWriter.write>[0]) => {
                try {
                  rawWriter.write(part);
                } catch {
                  /* cliente saiu — segue gerando */
                }
              },
            };
            const badKeys = new Set<string>();
            const emptyModels = new Set<string>();
            const busy = new Map<string, number>();
            let fullText = "";
            const textId = crypto.randomUUID();
            let started = false;
            const start = () => {
              if (!started) {
                writer.write({ type: "text-start", id: textId });
                started = true;
              }
            };

            const rawReason = (error: unknown) =>
              error instanceof Error ? error.message : typeof error === "string" ? error : String(error);

            let lastError: unknown = null;
            // Google recusou/filtrou: pula o resto do Gemini e segue para o próximo modelo.
            let skipGemini = false;
            for (const [index, attempt] of attempts.entries()) {
              if (badKeys.has(attempt.key) || emptyModels.has(attempt.modelId)) continue;
              if (skipGemini && attempt.label.startsWith("gemini#")) continue;
              if ((cooldown.get(`${attempt.key}|${attempt.modelId}`) ?? 0) > Date.now()) continue;
              lastError = null;
              const t0 = Date.now();
              writer.write({
                type: "data-attempt",
                transient: true,
                data: {
                  phase: "start" as const,
                  provider: attempt.provider,
                  model: attempt.modelId,
                  index: index + 1,
                  total: attempts.length,
                  fallback: index > 0,
                },
              });
              // streamText não lança: erros de provedor chegam por onError.
              let streamError: unknown = null;
              let chars = 0;
              let firstByteMs: number | null = null;
              const ac = new AbortController();
              const timer = setTimeout(() => ac.abort(), firstTokenTimeout);
              let finish: string | null = null;
              try {
                const result = attempt.run((e) => {
                  streamError = e;
                }, ac.signal);
                for await (const delta of result.textStream) {
                  if (!delta) continue;
                  if (firstByteMs === null) {
                    clearTimeout(timer);
                    firstByteMs = Date.now() - t0;
                    writer.write({
                      type: "data-attempt",
                      transient: true,
                      data: {
                        phase: "first-token" as const,
                        provider: attempt.provider,
                        model: attempt.modelId,
                        index: index + 1,
                        total: attempts.length,
                        fallback: index > 0,
                        ms: firstByteMs,
                      },
                    });
                  }
                  start();
                  chars += delta.length;
                  fullText += delta;
                  writer.write({ type: "text-delta", id: textId, delta });
                }
                if (chars === 0 && !streamError) {
                  finish = ((await Promise.resolve(result.finishReason).catch(() => null)) as string | null) ?? null;
                }
              } catch (error) {
                streamError = error;
              }
              clearTimeout(timer);
              if (ac.signal.aborted && chars === 0) {
                streamError = new Error(`Lento demais (sem resposta em ${firstTokenTimeout / 1000}s) — pulando automaticamente.`);
              }
              let stopAll = false;
              if (streamError) {
                lastError = streamError;
                const st = (streamError as { statusCode?: number } | null)?.statusCode;
                const body = String((streamError as { responseBody?: string } | null)?.responseBody ?? "");
                const msg = `${rawReason(streamError)} ${body}`;
                const keyProblem =
                  st === 401 ||
                  st === 403 ||
                  /invalid auth key|api[_ ]?key|API_KEY_INVALID|PERMISSION_DENIED|unauthenticated/i.test(msg);
                if (keyProblem) {
                  // chave morta: pula SÓ essa chave
                  badKeys.add(attempt.key);
                } else if (st === 404) {
                  // modelo não existe mais
                  emptyModels.add(attempt.modelId);
                } else if (st === 503) {
                  // modelo lotado: tenta mais 1 chave nele, depois passa ao próximo modelo
                  const n = (busy.get(attempt.modelId) ?? 0) + 1;
                  busy.set(attempt.modelId, n);
                  if (n >= 2) emptyModels.add(attempt.modelId);
                } else if (st === 400) {
                  // 400 que não é de chave = problema no pedido; repetir em 13 chaves não adianta
                  lastError = new Error(
                    `O Google recusou o pedido (400): ${body.match(/"message":\s*"([^"]+)"/)?.[1] ?? rawReason(streamError)}`,
                  );
                  stopAll = true;
                }
                // 429: cota é por modelo — descansa só essa chave NESTE modelo
                if (st === 429 || /too many|rate limit|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
                  cooldown.set(`${attempt.key}|${attempt.modelId}`, Date.now() + 60_000);
                }
                console.error(`[chat] ${attempt.label} falhou`, st, body.slice(0, 300) || rawReason(streamError));
              } else if (chars === 0) {
                if (finish === "content-filter") {
                  // o filtro do Google bloqueia a mesma fala em qualquer chave/modelo
                  lastError = new Error(
                    "O filtro de conteúdo do Google bloqueou essa fala. Edite sua última mensagem com outras palavras e reenvie.",
                  );
                  stopAll = true;
                } else {
                  // vazio momentâneo: tenta a PRÓXIMA CHAVE no mesmo modelo
                  lastError = new Error(
                    `O provedor (${attempt.label}) respondeu vazio — tentando outra chave.`,
                  );
                }
                console.error(`[chat] ${attempt.label} respondeu vazio`, finish);
              }
              writer.write({
                type: "data-attempt",
                transient: true,
                data: {
                  phase: lastError ? ("error" as const) : ("done" as const),
                  provider: attempt.provider,
                  model: attempt.modelId,
                  index: index + 1,
                  total: attempts.length,
                  fallback: index > 0,
                  ms: Date.now() - t0,
                  chars,
                  ...(lastError
                    ? {
                        error: rawReason(lastError),
                        status: (lastError as { statusCode?: number } | null)?.statusCode ?? null,
                        willFallback: chars === 0 && index < attempts.length - 1,
                      }
                    : {}),
                },
              });
              if (!lastError) break;
              // se já streamou texto parcial, não tenta outro provedor
              if (chars > 0) break;
              if (stopAll && attempt.label.startsWith("gemini#")) skipGemini = true;
              else if (stopAll) break;
            }


            if (fullText.trim() && db && userId && !body.raw) {
              const { error } = await db
                .from("chat_messages")
                .insert({ chat_id: chatId, user_id: userId, role: "assistant", content: fullText, alternatives: Array.isArray(body.alternatives) && body.alternatives.length ? [...body.alternatives, fullText] : [] } as never);
              if (error) console.error("[chat] save assistant error", error);
              await db.from("chats").update({ updated_at: new Date().toISOString() } as never).eq("id", chatId!);
            }

            if (!lastError) {
              writer.write({ type: "text-end", id: textId });
              return;
            }


            const reason = describeAiError(lastError);
            const hadText = started;
            start();
            writer.write({
              type: "text-delta",
              id: textId,
              delta: `${hadText ? "\n\n" : ""}⏸️ **A cena está pausada.** ${reason}\n\nNada foi perdido — use “Reenviar” para retomar de onde parou.`,
            });
            writer.write({ type: "text-end", id: textId });
            writer.write({
              type: "data-fallback",
              data: { reason, partial: hadText, raw: rawReason(lastError) },
            });

          },
        });



        return createUIMessageStreamResponse({
          stream,
          headers: getLovableAiGatewayResponseHeaders(undefined, {}),
        });


      },
    },
  },
});
