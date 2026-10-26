# Account storage

Apply SQL files in `migrations/` in timestamp order to a Supabase project
with asymmetric Auth signing keys (ES256 or RS256). The migration uses no
privileged runtime function or service-role key. It enables owner-only RLS on
all three tables and explicitly grants authenticated Data API access. Saved
activities must continuously fill their block, which can span 15–480 minutes.

Set the API's `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and explicit
comma-separated `WEB_ORIGIN`. Account endpoints return a useful 503 if the first
two values are missing; guest generation remains available. The browser uses
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

The Go API verifies signature, trusted project issuer, authenticated audience
and role, expiration, optional not-before, and UUID subject before forwarding
the original bearer token plus publishable key to PostgREST. It only accepts
ES256/RS256 project keys; HS256 is intentionally unsupported. JWKS are cached
for at most ten minutes; refresh attempts are bounded to once per thirty
seconds. Requests use timeouts and never follow redirects with credentials.

Updates and deletes use the expected revision as an atomic PostgREST filter;
the database trigger assigns the next revision. A missing owned row returns
404; an existing row with a stale revision returns 409. Direct Data API callers
can still update their own data without the API's expected-revision contract.
UUID uniqueness is per account, allowing explicit guest import into separate
accounts without either copy affecting the other. Repeating the same import
returns the existing plan and never overwrites it.

`plan_feedback` stores a server-timestamped snapshot only when the session's
feedback changes. Ordinary timer, status, and title saves preserve its original
time. Reset advances the profile cutoff, keeping plans, check-ins and defaults.
Direct snapshot insertion, edits and deletion are blocked; deleting a saved
plan still cascades its own feedback. Profile deletion is reserved for Auth
account deletion, preserving the reset cutoff across ordinary API operations.

Run `tests/accounts_isolation.sql` as an administrator after migration. It uses
two temporary Auth identities inside a rolled-back transaction and checks RLS,
optimistic revision filtering, feedback/reset behavior, invalid nested JSON,
independent same-UUID imports, and cascading deletion. It sends no emails and
leaves no test users. The Go account tests use in-memory HTTP transports and
make no live Supabase or provider calls:

```sh
cd api
go test -race ./internal/accounts
go test ./...
```
