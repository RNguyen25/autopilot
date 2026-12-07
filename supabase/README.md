# Account storage

Apply SQL files in `migrations/` in timestamp order to a Supabase project
with asymmetric Auth signing keys (ES256 or RS256). Runtime requests use the user JWT and publishable key, with no service-role key. Personal tables use owner-only RLS; group tables use membership RLS. Explicit grants restrict table access. Saved
activities must continuously fill their block, which can span 15–480 minutes.

For an installation from the original schema (`profiles.default_day_type` and
`saved_plans.payload`), apply `20261111170000_upgrade_legacy_accounts.sql` as
one transaction. It preserves valid data and aborts if a saved plan cannot be
converted. On legacy projects, apply this upgrade before adding group tables.
Do not rerun the initial table-creation migration over that schema.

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


## Group sessions

Apply `20261111164338_group_flows.sql` if the group tables are missing. If it
was already applied through the SQL Editor, skip rerunning it.

The group migration adds `group_sessions` and `group_members` in `public` and
hashed `group_invites` in the unexposed `autopilot_private` schema. Both public
tables enable RLS and grant authenticated users SELECT only. Membership lookup
and atomic mutation functions are narrowly scoped SECURITY DEFINER functions in
the private schema with an empty search path and an explicit `auth.uid()` check;
public `group_action(payload jsonb)` is SECURITY INVOKER. PUBLIC and anon cannot
execute the private functions or wrapper. Do not expose `autopilot_private` in
the Data API schema configuration.

Group reads return a member's groups and that group's member UUIDs/display names
only. They never read or share other users' profiles, emails, personal plans or
check-ins. Lists fetch lightweight summaries in pages; schedules load on demand.
The API forwards the verified user JWT to every group query and RPC. The existing
account configuration and asymmetric signing keys also enable group endpoints.

`group_action` strictly checks top-level keys, reuses `session_valid` with group
scalar checks, validates assignments against real activity IDs/current members,
and normalizes assignee UUIDs. Row locks serialize membership and invite changes
with schedule edits. Updates and owner deletion require `expected_revision`;
stale writes return 409 even when called directly through the Data API. Direct
table mutations are denied, so REST callers cannot bypass this contract.
Members can leave; the same transaction removes their assignments and increments
the revision. Owners delete instead of leaving. A group supports 100 members.

The API generates 32 random invitation bytes, returns the token only when
creating/rotating it, and the database stores only SHA-256. Invitation URLs place
the token in a fragment (`/groups#invite=...`); the page removes it from the
address bar and retains a pending invite in that tab's session storage until an
explicit join or dismissal. An invite expires after seven days. Rotation or
revocation invalidates earlier links while preserving existing memberships.
Invite possession permits joining; distribute links privately. Invites are not
listed, logged or recoverable through the group tables.

Run both rolled-back scripts as an administrator on a local/isolated database:

```sh
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/accounts_isolation.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/groups_isolation.sql
```

The group script checks owner bootstrap, outsider/anonymous isolation, direct
table/RPC bypasses, malformed/nested fields, valid and invalid joins, member
editing, profile-derived identity and profileless rejection, multi-member
assignments, mixed-case UUID normalization, stale revisions,
nonmember/duplicate/block assignment rejection, invite rotation, revocation
and expiry, owner-only management, leaving and cascading deletion. It uses
four temporary Auth identities and sends no emails. Run Supabase's
security advisors against the isolated database after schema changes. Hosted
Auth delivery, deployment CORS/redirects, and cross-browser live project behavior
still require deployment verification.

## Community feed

Apply `20261111180000_social_feed.sql` after the account and group migrations.
Skip it if it was already applied through the SQL Editor. Handles, posts, likes,
comments and follows are visible to signed-in
accounts; writes are scoped to the authenticated owner. A handle is required to
post, comment or follow, while liking does not require one. Personal plans,
preferences and check-ins stay in their owner-only account tables.

Post photos use the private `community-posts` Storage bucket. The database stores
only each owner's UUID-folder path and image dimensions. The API creates
short-lived signed URLs when it returns feed data. Authenticated accounts may
read community photos; upload, update and delete are restricted to the caller's
own UUID folder. Photos are re-encoded without EXIF data in the browser before
upload.

## Group profile identity

Apply `20261207120000_group_social_identity.sql` after the community feed
migration. It updates the public `group_action(payload jsonb)` wrapper to derive
the member display name from the authenticated user's `social_profiles` row,
using the handle when the profile display name is blank. Creating or joining a
group requires that social profile; profile data is not added to group reads.
Run `tests/groups_isolation.sql` after applying it.
