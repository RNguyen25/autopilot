Run `npm run lint` and `npm run build` with Node 24. Public configuration is embedded at build time.

The browser suite covers curated guest planning without a working API, preferences for all six AI day types, provider failures, must-do durations, locks, edits, timers, check-ins, history, and learning reset. Account scenarios use the real Supabase browser SDK against intercepted HTTP responses. They never contact Supabase or an AI provider.

To run all browser scenarios, build with these harmless test-only values (never use this build as your deployed app):

```sh
NEXT_PUBLIC_SUPABASE_URL=https://phase2-auth.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test npm run build
E2E_AUTH=1 NEXT_PUBLIC_SUPABASE_URL=https://phase2-auth.supabase.co npm run test:e2e
```

The same mocked build runs the community feed scenarios in `e2e/social.spec.ts`: choosing a handle (including a taken one), posting a block with a template, a fresh caption and a photo, likes and double-tap likes, profile grids, deleting your own post, posting about today, and the phone layout.

Feed scenarios also cover following from a post and from suggestions, the Following and Everyone feeds, follower lists, unfollowing, inline and sheet comments, deleting your own comment, and removing someone else's comment on your own post.

Mock mode (the dev login used when Supabase is not configured) is a development aid and is not part of this suite, which runs a production build where mock mode is off.

Without `E2E_AUTH=1`, account and feed scenarios are explicitly skipped. The Playwright config starts the production frontend on isolated port 3003. Set `E2E_REAL_API=1` (with Go on PATH) to also start the local demo API and exercise the real API smoke test. Install Chromium with `npx playwright install chromium` if needed. After testing, rebuild with your intended public configuration or with both Supabase variables empty for guest-only use.

For different ports, set `E2E_WEB_PORT` and `E2E_API_PORT`; build with the matching `NEXT_PUBLIC_API_URL`. Use `CI=1` to require fresh test servers rather than reuse an existing process.

Mocked scenarios validate browser isolation and save handling. They do not replace live verification of email delivery, project URL allowlists, JWT verification, row policies, or database migrations.

Adaptive “Fit the rest” blocks may be as short as 15 minutes. Their full duration, including completed activities, must remain between 15 minutes and eight hours and must end before midnight. New plans still start at 30 minutes.


Group scenarios in `e2e/groups.spec.ts` use the same `E2E_AUTH=1` configuration
and intercept both Supabase Auth and the Go group's HTTP contract. Two isolated
browser contexts join through a copied invitation and edit one shared schedule,
including multiple assignees, assignment clearing, and status changes. Additional
checks cover dirty concurrent refreshes, immediate stale-save conflict recovery,
explicit reload/overwrite choices, failed-save draft retention/retry, invite
persistence through account navigation, explicit joining/invalid invitations,
pending-save signout, planner-to-group copies, reopened groups and a 390px mobile
layout. A mobile screenshot is captured in the Playwright test output.

Run only these scenarios after the configured build with:

```sh
E2E_AUTH=1 NEXT_PUBLIC_SUPABASE_URL=https://phase2-auth.supabase.co npx playwright test e2e/groups.spec.ts
```

Group edits are explicit saves. Polling every eight seconds never replaces a
dirty editor; account identity changes abort requests and discard the displayed
group. Unsaved group drafts are kept in memory while the page is open, not
restored after a full reload. Invitation fragments are cleared from the URL and
retained in that tab's session storage, so confirmation links opened elsewhere
should be followed by returning to the invitation tab. These mocked tests do not
replace `supabase/tests/groups_isolation.sql`, real database concurrency checks,
or live deployment verification.

Phase 4 group controls reuse social profiles. The group scenarios cover profile
setup from a retained invitation, handle conflicts, blank display name fallback,
explicit joining, activity add/remove/reorder, editing and locks, must dos,
regeneration, assignments, rapid repeated swaps, and saved timing changes.
AI-sourced group plans regenerate their open activities through the mocked
`/plans/generate` endpoint, send locked work as fixed activities, and can switch
to curated ideas without another request.
The timing cases include 06:45–08:45, 60 and 90 minute presets, and a custom
77 minute duration. Timing and duration controls are specific to groups.

`e2e/group-planner.spec.ts` also checks the pure scheduling operations: complete
swap cycles return to the initial suggestion, fixed activities and required
durations survive generation and resizing, open activities stay continuous,
and deleted activity assignments are removed. Go account tests verify that
group identity comes from the verified caller's current social profile rather
than a supplied name, including missing profiles and unavailable storage.

`e2e/time-controls.spec.ts` covers inline time entry, AM/PM changes, keyboard
adjustments, phone layout, and navigating from Plan to Groups and back. Free
one-hour curated plans include at least three distinct activities; fixed must
dos and locked activities retain their original durations. The Go demo
generator and AI activity-count prompt use the same three-idea minimum for
unconstrained blocks of at least fifteen minutes. Very short free gaps can
contain fewer activities rather than cutting into a reserved task.
