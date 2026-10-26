# Supabase development setup

- Project: `autopilot-dev` in the Autopilot free organization.
- Reference: `pdgyfocmxvikcrndwgos`; region: `us-west-2`.
- [Dashboard](https://supabase.com/dashboard/project/pdgyfocmxvikcrndwgos).
- Email/password auth and email confirmation enabled; anonymous sign-ins disabled.
- Site URL: `http://localhost:3000`. Allowed callbacks: `/auth/callback` on localhost and 127.0.0.1, port 3000. Add the deployed app's exact callback when its URL is known.

## Database

`migrations/202610260001_profiles_and_saved_plans.sql` was applied through the SQL editor on October 26, 2026. It creates `profiles` and `saved_plans` with authenticated ownership policies. Guest roles have no table access. New tables automatically receive RLS and are not automatically granted Data API privileges.

Saved plan IDs are unique per user. `revision` increments on update; the storage API must include the expected revision in its update filter and handle no matching rows as a conflict. Detailed session JSON validation belongs in Go.

`tests/ownership.sql` passed in the development SQL editor: separate account visibility, cross-account write rejection, anonymous read rejection, and revision increments. Its fixtures are rolled back. This verifies database policies, not the unfinished app login flow.

Before the first Supabase CLI migration push to this existing project, link the project and mark the manually applied migration:

```sh
supabase link --project-ref pdgyfocmxvikcrndwgos
supabase migration repair 202610260001 --status applied
```

For a fresh project, apply the migration normally instead of marking it applied.

## Application configuration

Local configuration is in ignored `web/.env.local` and `api/.env` files. Only the project URL and publishable key are needed for the planned user-scoped integration. Find the publishable key under Dashboard → Settings → API Keys.

- Frontend: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Go: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`.
- Go does not load `.env` automatically; export variables before starting the API.

Next: implement #45's auth UI, JWT verification, storage endpoints, and guest import. The current app still uses browser storage. The configured `/auth/callback` route must be implemented with that work. [Supabase's default email service](https://supabase.com/docs/guides/auth/auth-smtp) only sends to organization members and is rate-limited; configure a team-owned SMTP sender before general-user signups.
