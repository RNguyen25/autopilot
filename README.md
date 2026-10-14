# Autopilot

Make a plan for a same-day block of free time. **Demo** uses the local activity catalog; **AI** generates new ideas through OpenAI. Both modes preserve locked activities and let you edit, replace, or regenerate the rest.

## Run locally

Use Node.js 24, npm, and Go 1.24 or newer. Start the API and frontend in separate terminals:

```sh
cd api
go run .
```

```sh
cd web
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Demo and AI both use the Go API on port 8080. Demo needs no key. To enable AI, set `OPENAI_API_KEY` in the API process environment, then refresh the frontend's API status. The key stays on the server.

## Try it

1. Choose a time block and **Demo**, then select **Make plan**.
2. Lock an activity, edit another, or replace one. Regenerate to fill the unlocked time.
3. Select **Lock in this plan**, or return to setup and choose **AI** if a key is configured.

Plans stay in page memory and clear on reload. Locking a plan does not save it. Accounts and persistence are not implemented yet; see [ROADMAP.md](ROADMAP.md).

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

The browser suite uses controlled API responses and also exercises Demo against a local Go API. Automated AI provider tests use a mock Responses server. To make a live OpenAI request, set the API key and `OPENAI_LIVE_TEST=1`, then run `go test ./internal/generator -run TestOpenAILive -count=1 -v` from `api`.
