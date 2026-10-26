# Generation — handoff

Tracks [#46](https://github.com/RNguyen25/autopilot/issues/46). Build on the existing Go OpenAI integration; this work can start independently of accounts and Supabase.

## Current state

The API and UI support all six day types with explicit preferences and timed must-dos. Go reserves must-dos and locks before filling gaps through the Responses API. Curated planning remains available without credentials. `/health` reports configuration, not a successful provider connection. Live model access, latency, and subjective mode/preference fit remain unverified until key setup.

## Build order

1. **Enable and verify:** configure `OPENAI_API_KEY` on the Go server and confirm model access/billing. Keep `OPENAI_MODEL` configurable (current default: `gpt-4o-mini`). Run the existing opt-in `TestOpenAILive`; record model, date, latency, and whether the plan fits. Never record the key.
2. **Extend the contract:** add `day_type` (`lazy`, `focus`, `recovery`, `social`, `errands`, `active`) and `preferences` (energy, budget, place, must-dos) to the generation request and Go generator input. Keep `mode: demo|ai` separate from day type; omitted day type defaults to Lazy for compatibility. Bound and validate all fields before calling the provider. Proposed must-do contract: up to four `{title, duration_minutes}` items, initially 15 minutes each with editable durations. Reserve required items before filling free gaps; count an already-locked required item once. Return 422 if required items and locks cannot fit.
3. **Generate all six types:** add day-specific instructions and pass explicit preferences, hard vetoes, temporary history, and required activities to the existing generator. Keep the API's gap/lock logic and exact duration checks. Required activities must survive fitting; impossible combinations return a clear error. Use manual review for subjective mode fit and automated checks for timing and required items.
4. **Connect the UI:** send the selected day type and preferences, remove the Lazy/no-preferences restriction, and use the returned `source` label. Explicit AI requests must show provider errors rather than silently switch to curated generation. Keep curated planning usable without credentials.

## Shared boundaries

- Keep the response `{activities, source}` and current activity time fields.
- Keep provider calls and keys in Go. Reuse structured output, the request deadline, vetoes, and locked intervals.
- Explicit request preferences work before #45; after persistence ships, load profile defaults into the same fields. Feedback-driven personalization stays in #48.
- Before sharing a hosted AI endpoint, add server-enforced request limits and a usage budget; return useful quota/timeout errors. Local development does not depend on sign-in.

## Done when

- AI is selectable for all six day types, including customized requests.
- Tests cover request mapping, exact coverage, locks, vetoes, must-dos, impossible blocks, and provider failures. Browser tests prove personalized requests actually reach the API.
- Run small live samples across all six types; record timing, preference/mode fit, and failures separately from mocked test results. Missing credentials remain an explicit live-validation blocker.

Primary files: `web/src/app/page.tsx`, `web/src/lib/plans.ts`, `api/internal/plans/handler.go`, and `api/internal/generator/`.

Reference: [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses).

## Implementation status

- Implemented on `ai-generation-all-modes`, based on the handoff in PR #49. Auth/Supabase integration remains separate.
- Automated validation: Go race tests and vet; frontend lint, TypeScript, production build; browser coverage for all six types, preferences, timed must-dos, edits, locks, reflow, vetoes, engine persistence, and provider errors.
- No live API calls made. After configuring the server key, run the opt-in all-six-mode samples and review timing, preference fit, and failure behavior.
- Before public hosting, add server-enforced request limits and a usage budget.
