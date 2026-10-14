# Autopilot

Phase 1 of Autopilot: turn a same-day free block into a gentle Lazy-mode schedule. The Next.js app lets you generate a plan, veto an activity, lock activities across regeneration, edit an activity, and lock in the full plan. The Go API validates times and keeps the schedule contiguous.

## Run locally

Use Node.js 24, npm, and Go 1.24 or newer. In two terminals:

```sh
cd api
go run .
```

```sh
cd web
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The API listens on port 8080 by default. Without an API key it uses a small local activity catalog, so the full flow works immediately and the UI labels its output **Demo plan**. You can also run the web app alone: if the local API is unreachable, it uses a browser-side demo catalog for a working preview. The Go API remains the source for AI-backed plans and server-side validation.

For AI generation, set `OPENAI_API_KEY` in the API process environment before `go run .` (PowerShell: `$env:OPENAI_API_KEY="sk-..."`). Optionally set `OPENAI_MODEL` (default `gpt-4o-mini`). The key stays on the server.

### Generation

`api/internal/generator` drafts plans. Its small Lazy catalog (`catalog.go`) drives the local demo generator and grounds the OpenAI prompt (`prompt.go`). `openai.go` calls the Responses API with a strict JSON schema, so the model returns `title`, `description`, and `duration_minutes` for each activity. The generator drops vetoed or blank activities; veto matching strips punctuation and enforces exact normalized titles, while avoiding close variants is best effort through the prompt. If the model's durations miss the requested total, it rescales them proportionally, using 5-minute steps when possible, so they fill the block exactly. The API still validates every plan. OpenAI failures return a readable error, and the API never substitutes demo activities.

To check generation against the real API without the web app, ask for a three-hour plan:

```sh
cd api
OPENAI_API_KEY=sk-... OPENAI_LIVE_TEST=1 go test ./internal/generator -run TestOpenAILive -count=1 -v
```

Optional configuration:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | unset | Enables AI generation; server only |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model for generation |
| `PORT` | `8080` | Go API port |
| `WEB_ORIGIN` | `http://localhost:3000` | Allowed browser origin |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8080` | Browser URL for the API |

If you change the web origin, set `WEB_ORIGIN` to the same origin. Phase 1 keeps plans in page memory; reloads clear them. Accounts, database storage, feedback, and additional modes belong to later phases in [ROADMAP.md](ROADMAP.md).

## Checks

```sh
cd api && go test ./...
cd web && npm run lint && npm run build
```

The API accepts `POST /plans/generate` with `start_time` and `end_time` in `HH:MM`, plus optional `locked_activities` and `excluded_titles`. It returns ordered activities with `title`, `description`, `start_time`, and `end_time`. Blocks must be 30 minutes to 8 hours and end on the same day.

See [INITIAL_DEMO.md](INITIAL_DEMO.md) for the original team work split.
