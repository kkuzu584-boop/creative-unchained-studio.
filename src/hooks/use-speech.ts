import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  isBrazilianVoice,
  readingText,
  splitSpeech,
  splitSentences,
  type VoiceOptions,
} from "@/lib/voice-options";
import { speechAction, VoiceCache, VoiceKeyRotation, VoiceSession } from "@/lib/voice-session";

export type SpeechState = {
  id: string | null;
  phase: "idle" | "loading" | "playing" | "paused";
  chunk: number;
  total: number;
  source: "google" | "device";
};
const IDLE: SpeechState = { id: null, phase: "idle", chunk: 0, total: 0, source: "google" };

export function useSpeech(keys: string, options: VoiceOptions) {
  const [state, setState] = useState<SpeechState>(IDLE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const session = useRef(new VoiceSession());
  const cache = useRef(new VoiceCache());
  const keyRotation = useRef(new VoiceKeyRotation());
  const release = useRef<(() => void) | null>(null);
  // Android/Chrome: speechSynthesis.pause() congela a fila e nunca dispara onend.
  // Em vez disso, cancelamos a fala e guardamos a frase para retomar depois.
  const sentencesList = useRef<string[]>([]);
  const sentenceIndex = useRef(0);
  const resumeDevice = useRef<((index: number) => boolean) | null>(null);
  const stop = useCallback(() => {
    session.current.cancel();
    release.current?.();
    release.current = null;
    audioRef.current?.pause();
    audioRef.current = null;
    window.speechSynthesis?.cancel();
    sentencesList.current = [];
    sentenceIndex.current = 0;
    resumeDevice.current = null;
    setState(IDLE);
  }, []);
  useEffect(() => {
    stop();
    return stop;
  }, [options, stop]);
  useEffect(() => {
    keyRotation.current.reset();
    stop();
  }, [keys, stop]);

  async function speak(id: string, raw: string, override?: VoiceOptions["reading"]) {
    stop();
    const text = readingText(raw, override ?? options.reading);
    if (!text) {
      toast.message("Esta mensagem não tem falas entre aspas para ouvir.");
      return;
    }
    const ticket = session.current.start();
    const spoken = text;
    // Contexto = mensagem inteira (emoção); fala = só o que será lido.
    const contextText = readingText(raw, "full");
    const hasContext = contextText !== text;
    const chunks = splitSpeech(text);

    function playDeviceSentence(index: number, id: string) {
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") return false;
      if (index >= sentencesList.current.length) {
        setState(IDLE);
        return true;
      }
      const voices = synth.getVoices().filter((voice) => isBrazilianVoice(voice.lang));
      const voice = voices.find((voice) => voice.voiceURI === options.deviceVoice) ?? voices[0];
      if (!voice || !ticket.current()) return false;
      sentenceIndex.current = index;
      const utterance = new SpeechSynthesisUtterance(sentencesList.current[index]);
      utterance.lang = "pt-BR";
      utterance.voice = voice;
      utterance.rate = options.rate;
      utterance.pitch = options.pitch;
      utterance.onend = () => {
        if (!ticket.current()) return;
        playDeviceSentence(index + 1, id);
      };
      utterance.onerror = () => {
        if (ticket.current()) {
          setState(IDLE);
          toast.error("A voz do aparelho não conseguiu reproduzir.");
        }
      };
      setState({
        id,
        phase: "playing",
        chunk: index + 1,
        total: sentencesList.current.length,
        source: "device",
      });
      synth.cancel();
      synth.speak(utterance);
      return true;
    }

    function device(remaining: string) {
      sentencesList.current = splitSentences(remaining);
      resumeDevice.current = (index: number) => playDeviceSentence(index, id);
      return playDeviceSentence(0, id);
    }

    if (options.mode === "device" || !keys.trim()) {
      if (!device(text))
        toast.error("Nenhuma voz pt-BR disponível no aparelho. Escolha Google em Voz e leitura.");
      return;
    }

    async function loadChunk(chunk: string, offset = 0): Promise<Blob> {
      const cacheKey = JSON.stringify([options.voice, chunk]);
      const cached = cache.current.get(cacheKey);
      if (cached) return cached;
      const count = new Set(keys.split(/[\s,;]+/).filter(Boolean)).size;
      const keyPositions = keyRotation.current.select(count, offset);
      if (!keyPositions.length) throw new Error("As chaves estão temporariamente sem cota.");
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: chunk,
          keys,
          voice: options.voice,
          keyPositions,
          ...(hasContext ? { context: contextText.slice(0, 4000) } : {}),
        }),
        signal: AbortSignal.any([ticket.signal, AbortSignal.timeout(20_000)]),
      });
      if (!ticket.current()) {
        await response.body?.cancel();
        throw new Error("Cancelado");
      }
      const failures = (response.headers.get("X-TTS-Failed-Indices") ?? "")
        .split(",")
        .filter(Boolean)
        .map(Number);
      keyRotation.current.failed(failures);
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("Google indisponível");
      }
      const blob = await response.blob();
      if (!ticket.current()) throw new Error("Cancelado");
      const selected = response.headers.get("X-TTS-Key-Index");
      if (selected !== null) keyRotation.current.succeeded(Number(selected));
      cache.current.put(cacheKey, blob);
      return blob;
    }
    // Only one generation in flight; prepare the next bounded block while this one plays.
    let prepared: Promise<Blob | null> | null = null;

    for (let index = 0; index < chunks.length; index++) {
      const chunk = chunks[index];
      if (!chunk || !ticket.current()) return;
      setState({ id, phase: "loading", chunk: index + 1, total: chunks.length, source: "google" });
      try {
        // Se o trecho preparado em segundo plano falhar, tenta gerar agora antes de desistir.
        const blob = prepared ? (await prepared) ?? (await loadChunk(chunk)) : await loadChunk(chunk);
        prepared = null;
        if (!ticket.current()) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = options.rate;
        audioRef.current = audio;
        const finished = new Promise<boolean>((resolve, reject) => {
          let released = false;
          const cleanup = () => {
            if (released) return;
            released = true;
            audio.onended = null;
            audio.onerror = null;
            URL.revokeObjectURL(url);
          };
          release.current = () => {
            cleanup();
            resolve(false);
          };
          audio.onended = () => {
            cleanup();
            resolve(true);
          };
          audio.onerror = () => {
            cleanup();
            reject(new Error("Não foi possível tocar o áudio."));
          };
        });
        // Attach rejection before play() so browser media failures cannot become unhandled.
        const completion = finished.catch(() => false);
        await audio.play();
        if (!ticket.current()) return;
        setState({
          id,
          phase: "playing",
          chunk: index + 1,
          total: chunks.length,
          source: "google",
        });
        const next = chunks[index + 1];
        if (next && ticket.current()) prepared = loadChunk(next).catch(() => null);
        if (!(await completion)) {
          if (ticket.current()) {
            stop();
            toast.error("Não foi possível tocar o áudio.");
          }
          return;
        }
        release.current = null;
        audioRef.current = null;
      } catch {
        if (!ticket.current()) return;
        release.current?.();
        release.current = null;
        audioRef.current?.pause();
        audioRef.current = null;
        if (device(chunks.slice(index).join(" ")))
          toast.message("Usando a voz pt-BR do aparelho; Google indisponível.");
        else {
          setState(IDLE);
          toast.error("A voz do Google demorou ou falhou. Tente novamente.");
        }
        return;
      }
    }
    if (ticket.current()) setState(IDLE);
  }

  function togglePause() {
    if (state.phase === "loading") {
      stop();
      return;
    }
    if (state.phase === "paused") {
      if (state.source === "device") {
        // Recomeça da frase pendente; evita o pause() nativo que trava no Android.
        if (!resumeDevice.current?.(sentenceIndex.current)) setState(IDLE);
        return;
      }
      void audioRef.current?.play().catch(() => {
        stop();
        toast.error("Não foi possível retomar o áudio.");
      });
      setState((current) => ({ ...current, phase: "playing" }));
    } else if (state.phase === "playing") {
      if (state.source === "device") {
        // Cancela em vez de pause(): a frase atual volta a ser falada ao retomar.
        window.speechSynthesis?.cancel();
      } else audioRef.current?.pause();
      setState((current) => ({ ...current, phase: "paused" }));
    }
  }
  function activate(id: string, raw: string) {
    const action = speechAction(state.id === id, state.phase);
    if (action === "start") void speak(id, raw);
    else if (action === "cancel") stop();
    else togglePause();
  }
  return { state, audioRef, speak, stop, togglePause, activate };
}
