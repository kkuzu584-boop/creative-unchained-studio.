# Project memory

## Product intent & audience

- Chat app (Vite + React) with a TTS reading feature ("Voz e leitura") offering Google cloud voice (multi-key quota limits, HTTP 429 fallback) and device voice.
- Audience: Brazilian Portuguese users (pt-BR voice filtering, all UI copy in Portuguese).
- Long reading sessions and low-light usage ("quarto escuro") are first-class; accessibility/comfort features matter.
- Chat replies: Gemini-only provider strategy — fallback cascade solely among the user's Gemini keys and Gemini backup models (no OpenRouter/OpenAI/Kimi/community network).

## Brand personality & voice

- Friendly, plain Brazilian Portuguese; conversational error toasts ("A voz do aparelho falhou nessa frase.", "Não foi possível retomar o áudio"), not technical.

## Visual design & UX direction

- Y2K retro aesthetic; themes grouped as Retrô, Afetivos, Sombrios, Sazonais.
- Appearance system: `src/lib/appearance.ts` (`theme`, light/dark `mode`, `comfortMode`/`comfortIntensity`, `midnightMode`, `automatic`, `font`, `bubbles`, `textSize`) + CSS variables in `src/styles.css` via `data-*` attrs (`data-mode`, `data-comfort`, `data-midnight`, `data-bubbles`).
- Modes: Original Lumen (neutral palette + translucent violet user bubble), Claro/Escuro, Conforto Ocular — now a warm sepia blend (not darkening): light in light mode, cozy in dark; intensity slider controls only the mix; text stays sharp. Madrugada/"Ultra-escuro": true-black `#070709` background, translucent dark-gray bubbles, muted `#d1d5db` text, no glows — works atop any theme.
- Every theme now has an illustrated background image (no flat colors) with a veil overlay for legibility; in Madrugada and Conforto the background intentionally reverts to plain (no wallpaper over mode overrides).
- Per-theme typography (Scrapbook handwritten, Editorial typographic, Terminal/Cyberpunk monospace, Vaporwave futuristic, classic serif) + distinct bubble styles/glows; all Google Fonts must load.
- CSS specificity: mode overrides (Madrugada, comfort) must out-rank theme blocks.
- Bubble styles: auto/original/rounded/pixel/minimal; pixel = square corners, 2px borders, hard offset shadow, `image-rendering: pixelated`.
- Controls: header palette button opens drawer/popover (theme, light/dark, comfort, midnight, "Restaurar original" one-tap reset); gallery + sliders in Settings; all reversible and persisted.
- Avoid: heavy full-screen yellow filters (kill contrast).
- Google voice selector has tabs "Favoritas", "Femininas", "Masculinas" with timbre labels (fina, grossa, grave…) and star/favorite toggles.

## Decisions, constraints & rationale

- Device voice: never `synth.pause()` (Android bug freezes queue, `onend` never fires). Split text into sentences (`splitSentences` on `.!?…\n`), speak per-utterance, track `currentSentenceIndex`; pause = `synth.cancel()` + save index; resume = new utterance from saved sentence, re-deriving continuation explicitly (avoid out-of-scope function refs).
- "Ticket" ref guards against stale `onend`/`onerror` callbacks after stop/switch.
- "Apenas falas entre aspas" com emoção: reads full message secretly to sense emotion but speaks only quoted lines (intentional, unchanged).
- Google voice: single `Audio` instance; pause/resume via same element; on 429/quota failure fall back to device voice. Google timeout halved — faster auto-switch to device voice on slow/failed responses.
- Prefetch/queue: next chunk generated while current plays; on prefetch failure, immediate retry across other available keys before device-voice fallback.
- Madrugada as boolean `midnightMode` also forcing dark; CSS overrides under `[data-midnight="true"]` above theme specificity.
- Suite: 125 tests passing (timeout test expectation fixed); build verified.

## Open questions & assumptions

- Block-based playback may need a cancellation guard if users switch controls mid-playback.
- Voices assumed filtered to pt-BR (`isBrazilianVoice`); other locales untested.
- Whether automatic day/night rotation should also toggle `midnightMode` is undecided.
- Comfort intensity slider mapping (exact sepia/contrast values) may need user tuning.
- Repeated quota exhaustion during prefetch (rapid fallback loops to device voice) untested in long sessions.