# Implementation Plan: Live Astrologer Voice

## Overview
Embed a full-duplex Gemini Live astrologer in Celestial Insights. Typed and spoken turns share one LiveKit conversation while connected; answers are audible and transcribed. The existing Ollama chat remains the offline text fallback. Voice covers the active generated natal or compatibility report, with no transcript/audio persistence.

## Architecture Decisions
- Add a minimal astrology-only Python LiveKit worker under `voice/`; reuse Jarvis's realtime configuration patterns, not its personal tools, global memory, relay, or UI.
- Add same-origin Express endpoints for short-lived LiveKit tokens and authenticated server-to-server room-context retrieval.
- Keep report JSON in a bounded, expiring in-memory context store keyed by cryptographically random room ID. Never place chart data or credentials in the browser token.
- Dispatch only the `celestial-astrologer` agent. Require an active Pro/Premium subscription in production; local development remains usable without changing the existing subscription database.
- Merge LiveKit transcriptions and typed turns into the existing `Chatbot.tsx`; preserve the current Ollama path while voice is disconnected.
- Enable spoken barge-in. Do not copy Jarvis's echo gate, which disables the microphone during replies.

## Task List

### Phase 1: Contract and Backend
- [ ] Task 1: Add validated voice-token and room-context APIs
- [ ] Task 2: Add focused backend tests for validation, entitlement, dispatch, context isolation, and expiry

### Checkpoint: Backend
- [ ] Node tests pass and the existing server still starts

### Phase 2: Voice Worker
- [ ] Task 3: Add the minimal Gemini Live astrology worker and dependency/setup files
- [ ] Task 4: Add worker construction, context-fetch, prompt, and interruption tests

### Checkpoint: Worker
- [ ] Python tests pass and the worker registers with the configured LiveKit deployment

### Phase 3: Unified Chat UI
- [ ] Task 5: Add a scoped React LiveKit adapter and voice controls to the existing chat
- [ ] Task 6: Merge typed/spoken transcript updates and retain Ollama fallback behavior

### Checkpoint: Integration
- [ ] TypeScript and production build pass
- [ ] Component-level tests cover connection states, typed send, transcript merge, and fallback

### Phase 4: End-to-End Verification and Documentation
- [ ] Task 7: Document environment and run commands; wire optional voice startup
- [ ] Task 8: Exercise token issuance, agent dispatch, browser connection, typed input, audio/transcription, interruption, and report switching

## Risks and Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Existing uncommitted user work | Accidental inclusion or loss | Use targeted edits; do not reset/stash/commit pre-existing changes |
| Speaker echo causes self-interruption | Broken barge-in | Use browser echo cancellation and real model-side activity detection; test with speakers and document headphones as best experience |
| Compatibility reports are not persisted | Missing voice context | Use validated short-lived server-side room context rather than profile-only lookup |
| No multi-user auth exists | Cross-user exposure in public deployment | Random room IDs, authenticated worker context fetch, short TTLs, production entitlement check; document that public multi-user deployment still needs user auth |
| Gemini/LiveKit limits interrupt long calls | Dropped sessions | Preserve resumption, compression, bounded history, and explicit connection error states |

## Open Questions
None for this implementation; product decisions were confirmed with the user.
