import { useEffect, useState } from "react";
import { LoaderCircle, Pause, Play, Square, Star, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  GOOGLE_VOICES,
  isBrazilianVoice,
  voiceGender,
  VOICE_TRAITS,
  type VoiceOptions,
} from "@/lib/voice-options";
import type { SpeechState } from "@/hooks/use-speech";

type Gender = "feminina" | "masculina" | "favoritas";

export function VoiceControls({ options, update, preview, state, stop }: {
  options: VoiceOptions; update: (patch: Partial<VoiceOptions>) => void;
  preview: () => void; state: SpeechState; stop: () => void;
}) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    function load() { setVoices(synth?.getVoices().filter((v) => isBrazilianVoice(v.lang)) ?? []); }
    load(); synth?.addEventListener("voiceschanged", load);
    return () => synth?.removeEventListener("voiceschanged", load);
  }, []);
  const active = state.id === "voice-preview";
  const isGoogle = options.mode === "google";
  const current = isGoogle ? options.voice : options.deviceVoice;
  const [gender, setGender] = useState<Gender>(
    isGoogle && options.favorites.includes(options.voice) ? "favoritas" : voiceGender(options.voice),
  );
  const favoriteGoogle = GOOGLE_VOICES.filter((v) => options.favorites.includes(v));

  function toggleFavorite(voice: string) {
    const next = options.favorites.includes(voice)
      ? options.favorites.filter((f) => f !== voice)
      : [...options.favorites, voice];
    update({ favorites: next });
  }

  const listed = isGoogle
    ? gender === "favoritas"
      ? favoriteGoogle
      : GOOGLE_VOICES.filter((v) => voiceGender(v) === gender)
    : [];

  const timbre = VOICE_TRAITS[current]?.timbre;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="voice-mode">Origem da voz</Label>
        <Select value={options.mode} onValueChange={(mode) => update({ mode: mode === "device" ? "device" : "google" })}>
          <SelectTrigger id="voice-mode"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="google">Google · neural</SelectItem>
            <SelectItem value="device">Aparelho · sem chamada à chave</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="voice-reading">Leitura</Label>
        <Select value={options.reading} onValueChange={(reading) => update({ reading: reading === "full" ? "full" : "dialogue" })}>
          <SelectTrigger id="voice-reading"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="dialogue">Apenas falas entre aspas</SelectItem>
            <SelectItem value="full">Mensagem completa</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {isGoogle ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Voz · português brasileiro</Label>
            {timbre && <span className="text-xs text-muted-foreground">{timbre}</span>}
          </div>
          <Tabs value={gender} onValueChange={(value) => setGender(value as Gender)}>
            <TabsList className="w-full">
              <TabsTrigger value="favoritas" className="flex-1 gap-1">
                <Star className="size-3.5" aria-hidden />
                Favoritas{favoriteGoogle.length ? ` (${favoriteGoogle.length})` : ""}
              </TabsTrigger>
              <TabsTrigger value="feminina" className="flex-1">Femininas</TabsTrigger>
              <TabsTrigger value="masculina" className="flex-1">Masculinas</TabsTrigger>
            </TabsList>
          </Tabs>
          <Select
            value={listed.includes(current as never) ? current : ""}
            onValueChange={(voice) => update({ voice })}
          >
            <SelectTrigger id="voice-name">
              <SelectValue placeholder={gender === "favoritas" ? "Nenhuma favorita ainda" : "Escolha uma voz"} />
            </SelectTrigger>
            <SelectContent>
              {listed.map((voice) => (
                <SelectItem key={voice} value={voice}>
                  {voice} · {VOICE_TRAITS[voice]?.timbre ?? ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-1.5">
            {listed.map((voice) => (
              <Button
                key={voice}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => update({ voice })}
                className={`rounded-full border px-2.5 py-1 text-xs ${current === voice ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
              >
                {voice}
              </Button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Toque na estrela para favoritar:</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={options.favorites.includes(current) ? `Remover ${current} das favoritas` : `Favoritar ${current}`}
              disabled={!isGoogle}
              onClick={() => toggleFavorite(current)}
            >
              <Star className={`size-4 ${options.favorites.includes(current) ? "fill-amber-400 text-amber-400" : ""}`} aria-hidden />
              {options.favorites.includes(current) ? "Favoritada" : "Favoritar"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="voice-name">Voz · português brasileiro</Label>
          <Select value={options.deviceVoice} onValueChange={(voice) => update({ deviceVoice: voice })}>
            <SelectTrigger id="voice-name"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="default">{voices.length ? "Padrão pt-BR" : "Sem voz pt-BR instalada"}</SelectItem>
              {voices.map((voice) => <SelectItem key={voice.voiceURI} value={voice.voiceURI}>{voice.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-3">
        <div className="flex justify-between"><Label>Velocidade</Label><span className="text-sm text-muted-foreground">{options.rate.toFixed(1)}×</span></div>
        <Slider aria-label="Velocidade da voz" min={0.5} max={2} step={0.1} value={[options.rate]} onValueChange={([rate]) => { if (rate !== undefined) update({ rate }); }} />
      </div>
      {options.mode === "device" && <div className="space-y-3">
        <div className="flex justify-between"><Label>Tom</Label><span className="text-sm text-muted-foreground">{options.pitch.toFixed(1)}</span></div>
        <Slider aria-label="Tom da voz" min={0.5} max={2} step={0.1} value={[options.pitch]} onValueChange={([pitch]) => { if (pitch !== undefined) update({ pitch }); }} />
      </div>}
      <Button type="button" variant="outline" onClick={active ? stop : preview}>
        {active ? state.phase === "loading" ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" /> : <Square className="size-4" /> : <Volume2 className="size-4" />}
        {active ? state.phase === "loading" ? "Cancelar teste" : "Parar teste" : "Ouvir teste"}
      </Button>
    </div>
  );
}

function time(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`; }
export function VoicePlayer({ state, audio, togglePause, stop }: {
  state: SpeechState; audio: HTMLAudioElement | null; togglePause: () => void; stop: () => void;
}) {
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    setPosition(0); setDuration(0);
    if (!audio) return;
    function sync() { setPosition(audio?.currentTime ?? 0); setDuration(Number.isFinite(audio?.duration) ? audio?.duration ?? 0 : 0); }
    sync(); audio.addEventListener("timeupdate", sync); audio.addEventListener("loadedmetadata", sync);
    return () => { audio.removeEventListener("timeupdate", sync); audio.removeEventListener("loadedmetadata", sync); };
  }, [audio]);
  if (!state.id) return null;
  return (
    <div role="region" aria-label="Reprodutor de voz" className="shrink-0 border-t border-border bg-background px-4 py-2">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <Button size="icon" variant="ghost" aria-label={state.phase === "loading" ? "Cancelar geração" : state.phase === "paused" ? "Retomar áudio" : "Pausar áudio"} onClick={togglePause}>
          {state.phase === "loading" ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" /> : state.phase === "paused" ? <Play className="size-4" /> : <Pause className="size-4" />}
        </Button>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex justify-between gap-2 text-xs text-muted-foreground">
            <span aria-live="polite">{state.phase === "loading" ? "Gerando áudio…" : state.source === "device" ? "Voz pt-BR do aparelho" : "Voz Google"}{state.total > 1 ? ` · ${state.chunk}/${state.total}` : ""}</span>
            {audio && <span className="shrink-0 tabular-nums">{time(position)} / {time(duration)}</span>}
          </div>
          {audio && <Slider aria-label="Posição do áudio" value={[position]} min={0} max={duration || 1} step={0.1} disabled={!duration} onValueChange={([value]) => { if (value !== undefined) { audio.currentTime = value; setPosition(value); } }} />}
        </div>
        <Button size="icon" variant="ghost" aria-label="Parar áudio" onClick={stop}><Square className="size-4" /></Button>
      </div>
    </div>
  );
}
