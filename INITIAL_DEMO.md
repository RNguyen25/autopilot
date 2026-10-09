# Initial Lazy demo

**Goal:** enter a start/end time, click Generate, and see a Lazy schedule. One minimal page, same-day times, no database. Plans stay in page memory.

## Person 1 — UI

Use Next.js, TypeScript, and Tailwind in `web/`.

1. Build two time inputs, a Generate button, and an activity list.
2. Use sample activities while the backend is being built.
3. Connect the API and add loading/error states.

## Person 2 — API

Use Go in `api/`; own the Go project setup.

1. Build `POST /plans/generate` and validate start/end times.
2. Use a fake generator; calculate activity times and check that durations fill the block.
3. Connect the real generator and return useful errors.

## Person 3 — generation

Build the Go package in `api/internal/generator/`.

1. Prepare a small Lazy activity catalog and prompt.
2. Call OpenAI with structured output; keep the API key on the server.
3. Return activities with positive durations totaling the requested minutes.

## Shared format

- Request: `start_time` and `end_time`, using `HH:MM`.
- Response: `activities`, each with `title`, `description`, `start_time`, and `end_time`.
- Generator: accepts available minutes; returns `title`, `description`, and `duration_minutes` for each activity. Person 2 calculates clock times.
- Error response: `{"error":"Readable explanation"}` with a non-success status.

Person 2 and Person 3 agree on the Go function signature before connecting their code. Person 3 can start the catalog/prompt while Person 2 creates the Go project. Everyone works on a separate branch.

## Connect and demo

Connect UI → API with fake activities, then plug in real generation. Each person adds their startup instructions to the README.

**Done:** 2–5 PM produces a readable schedule covering exactly three hours. Invalid input and generation failures show clear errors.
