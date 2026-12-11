# Project memory

## Product intent & audience

- Chat app (Vite + React) with a TTS reading feature ("Voz e leitura") offering Google cloud voice (multi-key quota limits, HTTP 429 fallback) and device voice.
- Audience: Brazilian Portuguese users (pt-BR voice filtering, all UI copy in Portuguese); user has no local model possibility and limited/no reliable internet — offline support is a real user need.
- Long reading sessions and low-light usage ("quarto escuro") are first-class; accessibility/comfort features matter.
- Chat replies: Gemini-only provider strategy — fallback cascade solely among the user's Gemini keys and Gemini backup models (no OpenRouter/OpenAI/Kimi/community network).

## Brand personality & voice

- Friendly, plain Brazilian Portuguese; conversational error toasts ("A voz do aparelho falhou nessa frase.", "Não foi possível retomar o áudio"), not technical.
- Honesty valued: don't overpromise (e.g., no fake offline AI replies; say plainly that new AI answers require internet).

## Visual design & UX direction

- Y2K retro aesthetic; themes grouped as Retrô, Afetivos, Sombrios, Sazonais.
- Appearance system: `src/lib/appearance.ts` (`theme`, light/dark `mode`, `comfortMode`/`comfortIntensity`, `midnightMode`, `automatic`, `font`, `bubbles`, `textSize`) + CSS variables in `src/styles.css` via `data-*` attrs (`data-mode`, `data-comfort`, `data-midnight`, `data-bubbles`).
- Modes: Original Lumen (neutral palette + translucent violet user bubble), Claro/Escuro, Conforto Ocular — warm sepia blend (not darkening), intensity slider controls only the mix. Madrugada/"Ultra-escuro": true-black `#070709` background, translucent dark-gray bubbles, muted `#d1d5db` text, no glows — atop any theme.
- Every theme has an illustrated background image (no flat colors) with a veil overlay; Madrugada and Conforto intentionally revert to plain background.
- Per-theme typography (Scrapbook handwritten, Editorial, Terminal/Cyberpunk monospace, Vaporwave futuristic, serif) + distinct bubble styles/glows; all Google Fonts must load (relevant to offline: fonts should come from cached copy).
- Mode overrides (Madrugada, comfort) must out-rank theme blocks in CSS specificity.
- Bubble styles: auto/original/rounded/pixel/minimal; pixel = square corners, 2px borders, hard offset shadow, `image-rendering: pixelated`.
- Controls: header palette button opens drawer/popover; gallery + sliders in Settings; all reversible and persisted.
- Avoid: heavy full-screen yellow filters (kill contrast).
- Google voice selector tabs "Favoritas", "Femininas", "Masculinas" with timbre labels and star/favorite toggles.
- Planned offline UX: friendly offline banner ("sem internet" warning), "salvo no aparelho" badge on local conversation copies, Google voice grayed/hidden offline with "precisa de internet", queued messages shown as "aguardando internet..." with cancel option.

## Decisions, constraints & rationale

- Device voice: never `synth.pause()` (Android bug freezes queue, `onend` never fires). Split into sentences (`splitSentences` on `.!?…\n`), speak per-utterance, track `currentSentenceIndex`; pause = `synth.cancel()` + save index; resume from saved sentence, re-deriving continuation explicitly.
- "Ticket" ref guards against stale `onend`/`onerror` callbacks after stop/switch.
- "Apenas falas entre aspas" com emoção: reads full message secretly but speaks only quoted lines (intentional).
- Google voice: single `Audio` instance; pause/resume via same element; on 429/quota fallback to device voice; timeout halved for faster auto-switch.
- Prefetch/queue next chunk while current plays; on prefetch failure retry across other keys before device-voice fallback.
- Madrugada as boolean `midnightMode` forcing dark; CSS overrides under `[data-midnight="true"]`.
- Offline plan approved direction (honest mode): PWA-style cached app shell so it opens offline; local copies of recent conversations for reading; device voice works fully offline; outbound message queue auto-sends on reconnect; tests to protect online mode.
- Suite: 125 tests passing; build verified.

## Open questions & assumptions

- Offline plan pending user answers: primary goal (rereading vs. continued chatting), queue send behavior (all-at-once vs. one-by-one), and storage limit for local conversation copies (e.g., only 20 most recent?).
- Block-based playback may need a cancellation guard if users switch controls mid-playback.
- Voices assumed filtered to pt-BR (`isBrazilianVoice`); other locales untested.
- Whether automatic day/night rotation should also toggle `midnightMode` is undecided.
- Comfort intensity slider mapping may need user tuning.
- Repeated quota exhaustion during prefetch untested in long sessions.
- Offline storage tech (service worker/cache vs. other persistence for conversation copies) not yet chosen.