# Auth and persistence — handoff

Tracks [#45](https://github.com/RNguyen25/autopilot/issues/45). Proposed first pass: email/password accounts, profile defaults, and saved plans using Supabase Auth + PostgreSQL.

## Current state

No Supabase integration. `web/src/app/page.tsx` stores the current session and up to 20 plans in `autopilot-product-v1` localStorage. Preferences and feedback live inside each session.

## Build order

1. **Project and schema:** create a shared Supabase development project; configure localhost/deployment auth redirects and email confirmation. Commit migrations in `supabase/migrations/`.
2. **Identity:** add sign-up, sign-in, confirmation, password reset, and sign-out in Next.js using Supabase's supported session handling. Keep guest planning available. Go verifies bearer JWT signatures, issuer, audience, and expiry against project signing keys; allow `Authorization` in CORS.
3. **Storage API:** add authenticated `GET/PATCH /me`, `GET/POST /saved-plans`, and `GET/PUT/DELETE /saved-plans/{id}`. Derive ownership from the token, never the request body. Go forwards the user JWT to Supabase's Data API so row-level security applies; do not use a service-role key for these operations.
4. **Frontend persistence:** extract shared Session/preferences types and a storage adapter from `page.tsx`. Use account storage while signed in; keep guest storage separate. Show loading/save errors and retain unsaved changes for retry.

## Minimum records

- `profiles`: `user_id` referencing `auth.users`, display name, default day type, energy/budget/place/must-dos, timestamps.
- `saved_plans`: plan UUID, `user_id`, timestamps, schema version, and validated session JSON containing activities, statuses, locks, preference snapshot, and existing feedback. Preserve historical preference snapshots when defaults change.
- Enable RLS on both tables: authenticated users can select/insert/update/delete only their own rows. Never permit ownership changes. Reject invalid payloads in Go; use revision checks to reject stale saves rather than overwrite another device's edits.

On first sign-in, offer to import guest plans. Deduplicate current/history by UUID and make retries idempotent per account. Keep local data until confirmed saved. Clear account state on sign-out or account switch; never automatically copy one account's cache into another. Pause active timers on import; notification permission remains device-specific.

Reset/wellbeing history stays device-only in this first pass. New feedback collection remains #47; preserve feedback already present in imported plans.

## Setup and acceptance

- Frontend: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Go: project URL and publishable key; derive JWKS/issuer from that project. No privileged key in browser code.
- Done: sign in on another browser and reopen plans/preferences; two accounts cannot read, alter, or import each other's records. Test expired tokens, sign-out, failed saves, import retries, and guest planning.

Auth UI and storage API can proceed in parallel once schema/session contracts are agreed. Cloud testing needs the project and configuration; no credentials belong in issues or Git.

References: [Supabase Next.js auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).
