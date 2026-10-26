# Integration decisions

The generation and schedule API work now use one frontend/API contract.

## Generator interface and module

Keep `Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error)` so hard-vetoed titles reach both generators. The API owns locked intervals and calls the selected generator for each unlocked gap. An optional `previous_titles` request field carries up to 50 titles to avoid temporarily during regeneration; it is not persisted or merged into hard vetoes. `generator.GenerateFresh` combines the two lists for the request, and Local may reuse its pool only when temporary history exhausts it. It never overrides hard vetoes or retries AI provider errors. One context limits the complete generation request to 25 seconds.

Use module `autopilot/api` and Go 1.24 as the minimum version. Keep the generation branch's Local and OpenAI implementations; remove the obsolete repeating Fake generator. The schedule API handler and HTTP protections live in `api/internal/plans`.

## Duration fitting

Keep proportional rescaling when drafted durations miss the total or contain nonpositive values. Use five-minute steps when the gap length permits them. This keeps generated segments contiguous and exact while retaining the model's relative duration weights. The API independently validates titles, descriptions, positive durations, and the exact total before assigning clock times.

Each generated segment is capped at eight activities. A full schedule can contain additional activities when fixed locked intervals divide it into multiple segments. Exact normalized veto titles are removed; semantic variants remain best effort through prompt instructions.

The Local generator shuffles selected catalog activities without fixed opener or closer positions. Its catalog contains varied, low-preparation activities with short concrete descriptions. If local fallback would reproduce the exact prior order, it changes the order when at least two distinct activities are available.

## Demo and AI selection

The frontend selects `mode: "demo"` or `mode: "ai"` explicitly. Demo always uses the catalog, even with a configured API key. AI uses OpenAI and fails visibly if unavailable; there is no browser-side or server-side fallback after an explicit AI request. Requests that omit mode retain the existing automatic default for compatibility.

`GET /health` lets the frontend distinguish an unavailable API from an API without AI configuration. It reports configuration availability rather than probing OpenAI credentials. The key remains in the server environment.

## Frontend revision behavior

Regeneration preserves explicitly locked activities, including edits. Veto replaces the selected unlocked slot by preserving all other activities for that request, but does not permanently lock those other activities. The response includes `source` so the UI labels the actual generator. Plans and history now persist in browser localStorage; lock-in confirms the current plan. Accounts and cloud persistence are proposed in [AUTH_PERSISTENCE_PLAN.md](AUTH_PERSISTENCE_PLAN.md).
