# Autopilot

Next.js, TypeScript, and Tailwind frontend in `web/`.

## Run locally

Use Node.js 24 and npm.

```sh
cd web
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000).

## Run the API

Install [Go 1.27.2 or newer](https://go.dev/dl/), then run in a separate terminal:

```sh
cd api
go run .
```

The API listens on `http://127.0.0.1:8080` and currently uses fake activities.

```sh
curl http://127.0.0.1:8080/plans/generate \
  -H 'Content-Type: application/json' \
  -d '{"start_time":"14:00","end_time":"17:00"}'
```

`API_ADDR` changes the listening address; `WEB_ORIGIN` changes the allowed frontend origin. By default, both localhost and 127.0.0.1 on port 3000 are allowed.

For real generation, implement `generator.Generator` in `api/internal/generator/` and replace `generator.Fake{}` in `api/main.go`.

## Checks

From `web/`, run `npm run lint` and `npm run build`.
From `api/`, run `go test ./...` and `go vet ./...`.

See [INITIAL_DEMO.md](INITIAL_DEMO.md) for the first demo's work split.
