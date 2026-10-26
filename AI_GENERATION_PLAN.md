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

## Resume checkpoint — 2026-10-26

- Branch: `ai-generation-all-modes`, based on `phase-2-handoff` (PR #49). Worktree: `/private/tmp/autopilot-ai-generation`. Supabase work is separate.
- Implemented: six contextual AI prompts; validated request preferences; fixed-duration must-dos reserved around locks; UI engine selection for all day types; matching curated behavior; source labels. Changes are WIP and unmerged.
- Passed: Go race suite, Go vet, frontend lint, TypeScript, production build, and all six browser day-type mapping cases.
- Browser suite: 11 passed, 9 failed. Resume by fixing ambiguous must-do/alert selectors and AI-health mock setup in `web/e2e/`, then rerun and address remaining failures. Existing traces are in the worktree's ignored `web/test-results/`.
- Test ports: 3107/8107. Build with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8107`; run Playwright with `E2E_WEB_PORT=3107 E2E_API_PORT=8107`, `GOCACHE=/private/tmp/autopilot-ai-gocache`, and `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/autopilot-playwright`. Use `CI=1` so existing servers are never reused.
- No API key configured or live calls made. Finish browser checks and review before opening the implementation PR; live model/preference fit remains deferred.
