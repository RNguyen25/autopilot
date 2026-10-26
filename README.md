# Autopilot

Make a plan for a same-day block of free time. Choose Lazy day, Goal grind, Recovery, Social, Errand blitz, or Active recovery, then review a schedule that fills the block. Curated plans work in the browser; AI plans support all six day types and your preferences when the Go API has an OpenAI key.

## Run locally

Use Node.js 24 and npm. Start the frontend:

```sh
cd web
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Curated plans work immediately. For optional AI plans, also use Go 1.24 or newer and start the API in a separate terminal:

```sh
cd api
OPENAI_API_KEY=your_key_here go run .
```

The API listens on port 8080 by default. Keep the key in the API process environment; the frontend never needs it.

## Try it

1. Choose a mode and a same-day time block. Optionally add up to four must-dos with their durations and open **More preferences** for energy, budget, and location. Choose **Curated** or **AI ideas**, then **Make my plan**. **Pick for me** makes a curated 60-minute plan; saved feedback can guide its mode.
2. Lock or edit activities; swap optional ideas. Must-dos stay required, and edits update their saved titles. Regenerate to change unlocked ideas while keeping required durations.
3. Start the block. The current activity has a countdown you can pause or resume. Open **Focus view** for a calmer screen. Mark an activity done, skip it, or move it later.
4. If time gets tight, open **Plans changed? Fit the rest** and choose 15, 30, or 60 minutes. Autopilot keeps completed activities and must-dos, then trims extra ideas as needed.
5. Optionally enable browser reminders while the page is open. Finish and leave a short check-in.
6. Reopen saved blocks from **Your days**, see simple completion and favorite-mode insights, and use **Share this plan** to send or copy a readable plan.
7. Open **Reset** for a guided meditation, sleep wind-down, focus session, or five-senses stress reset. Pick a duration, then pause or end at any time. Opening Reset from a running plan pauses that plan's timer. A focus session can use your current activity as its intention.

The current plan and up to 20 earlier blocks are saved in this browser's local storage. Starting a new plan keeps the previous one in **Your days**, including drafts. Feedback from well-fitting completed blocks influences later curated suggestions on the same device. Reset sessions and recent completion counts are also saved on this device; a running Reset timer continues if you leave its tab. The app includes an installable web manifest and phone icons; installation is optional and requires a supported browser and a secure origin (or localhost). Browser reminders work only while the page is open. There are no accounts, automatic cross-device sync, or closed-app push reminders yet; those need an online service. See [ROADMAP.md](ROADMAP.md).

## Configuration

- `OPENAI_API_KEY`: enables AI; server only.
- `OPENAI_MODEL`: OpenAI model; defaults to `gpt-4o-mini`.
- `PORT`: API port; defaults to `8080`.
- `API_ADDR`: optional API listen address; overrides `PORT` (for example, `127.0.0.1:8080`).
- `WEB_ORIGIN`: comma-separated allowed browser origins; defaults to `http://localhost:3000` and `http://127.0.0.1:3000`.
- `NEXT_PUBLIC_API_URL`: frontend API address; defaults to `http://localhost:8080`.

Set variables in the relevant process. The Go server does not load `.env` files automatically. Add the frontend origin to `WEB_ORIGIN` if it differs from the default.

## Checks

```sh
cd api
go test -race ./...
go vet ./...
go build -o /tmp/autopilot-api .
```

```sh
cd web
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite uses controlled API responses and also exercises Demo against a local Go API. Automated provider tests use a mock Responses server; they require no OpenAI key. Live validation is deferred until credentials are configured. To sample all six types, set the key and `OPENAI_LIVE_TEST=1`, then run `go test ./internal/generator -run TestOpenAILive -count=1 -v` from `api`.

### Generation contract

`POST /plans/generate` keeps `{activities, source}` responses. `mode: demo|ai` selects the generator; `day_type` selects `lazy|focus|recovery|social|errands|active` (default `lazy`). `preferences` accepts `energy`, `budget`, `place`, and up to four `must_dos: [{title, duration_minutes}]`.

Must-dos are reserved before generating free gaps. Matching locks count once; impossible combinations return 422. AI errors are surfaced without a curated fallback. The browser's curated planner supports every day type; the API's legacy Demo endpoint uses its Lazy catalog. Before hosting the AI endpoint publicly, add server-enforced request limits and a usage budget.
