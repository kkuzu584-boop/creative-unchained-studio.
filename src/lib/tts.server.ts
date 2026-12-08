import { isGoogleVoice } from "./voice-options";

const TTS_MODEL = "gemini-2.5-flash-preview-tts";

function pcmToWav(pcm: Uint8Array, sampleRate = 24000) {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

// The preview/publish proxies cut silent requests at ~30 s, so the whole voice attempt must
// finish (or give up) well before that, and failures use non-5xx statuses the chat can recover from.
export const TTS_DEADLINE_MS = 15_000;
const TIMEOUT_MESSAGE = "O serviço de voz demorou demais. Tente ouvir novamente.";

// Keep provider transport and response decoding inside the same recovery boundary.
export async function handleTtsRequest(
  request: Request,
  fetchAudio: typeof fetch = fetch,
): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object")
    return new Response("Requisição de áudio inválida.", { status: 400 });
  const input = body as { text?: unknown; keys?: unknown; voice?: unknown; keyOffset?: unknown; keyPositions?: unknown; context?: unknown };
  if (input.voice !== undefined && !isGoogleVoice(input.voice))
    return new Response("Voz inválida.", { status: 400 });
  const voice = isGoogleVoice(input.voice) ? input.voice : "Fenrir";
  const context = typeof input.context === "string" ? input.context.slice(0, 4000).trim() : "";
  const text = typeof input.text === "string" ? input.text.slice(0, 4000).trim() : "";
  const keys = [...new Set((typeof input.keys === "string" ? input.keys : "")
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean))];
  if (!text) return new Response("Texto vazio.", { status: 400 });
  if (keys.length === 0)
    return new Response(
      "Adicione uma chave grátis do Google Gemini em Ajustes para ouvir as respostas.",
      { status: 400 },
    );
  let lastError = "Não foi possível gerar a voz.";
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TTS_DEADLINE_MS)]);
  const offset = typeof input.keyOffset === "number" && Number.isSafeInteger(input.keyOffset) && input.keyOffset >= 0
    ? input.keyOffset % keys.length : 0;
  const positions = Array.isArray(input.keyPositions)
    ? [...new Set(input.keyPositions.filter((i): i is number => typeof i === "number" && Number.isSafeInteger(i) && i >= 0 && i < keys.length))].slice(0, 2)
    : [offset, (offset + 1) % keys.length];
  const failed: number[] = [];
  const headers = () => ({ "X-TTS-Failed-Indices": failed.join(",") });
  const model = TTS_MODEL;
    for (let attempt = 0; attempt < 2; attempt++) {
      const keyIndex = positions[attempt];
      if (keyIndex === undefined) continue;
      const key = keys[keyIndex];
      if (!key) continue;
      if (signal.aborted) return new Response(TIMEOUT_MESSAGE, { status: 408 });
      try {
        const res = await fetchAudio(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: context
                        ? `Interprete em português do Brasil, com dicção brasileira natural e expressão calorosa. Use o texto de apoio entre <contexto> apenas para entender a emoção e a situação da cena — nunca o leia. Fale somente o texto entre <fala>.

<contexto>\n${context}\n</contexto>\n<fala>\n${text}\n</fala>`
                        : `Interprete somente o texto abaixo em português do Brasil, com dicção brasileira natural, pausas claras e expressão calorosa. Não leia estas instruções.\n\nTexto:\n${text}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              },
            }),
          },
        );
        if (!res.ok) {
          lastError = `${model}: HTTP ${res.status}`;
          if ([401, 403, 429].includes(res.status)) failed.push(keyIndex);
          await res.body?.cancel();
          if (res.status === 404) break; // mesmo modelo indisponível: não gastar outra chave
          continue;
        }
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[];
        };
        const b64 = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
          ?.inlineData?.data;
        if (!b64) {
          lastError = `${model}: resposta sem áudio`;
          continue;
        }
        const wav = pcmToWav(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        return new Response(wav, { headers: { "Content-Type": "audio/wav", "X-TTS-Key-Index": String(keyIndex), ...headers() } });
      } catch {
        if (request.signal.aborted) return new Response("Reprodução cancelada.", { status: 499 });
        if (signal.aborted) return new Response(TIMEOUT_MESSAGE, { status: 408 });
        lastError =
          "A conexão com o serviço de voz falhou ou demorou demais. Tente ouvir novamente.";
      }
    }
  return new Response(lastError, { status: 424, headers: headers() });
}
