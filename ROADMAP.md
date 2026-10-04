# Autopilot roadmap

Updated: October 3, 2026. Source: [reviewed proposal](docs/proposal-summary.md).

The proposal estimates four weeks for MVP, five for Phase 2, and three optional
stretch weeks. The sequence below is a suggested breakdown, not fixed deadlines.
Every task has acceptance criteria and blockers in GitHub. Issues are unassigned
until the team agrees owners. Native dependency links and issue bodies identify
prerequisites; later-phase completion gates are scheduling gates, not claims that
planning those features is technically impossible earlier.

[MVP milestone](https://github.com/RNguyen25/autopilot/milestone/1).

## Start next: a runnable project skeleton

Begin the Go backend **#4**, frontend **#5**, and shared contract **#7** in parallel.
Connect the two services in **#6** once both skeletons exist. Validation **#2**
uses the agreed contract and the Go module rather than creating a competing scaffold.

- [ ] [#4: Scaffold the Go backend and health endpoint](https://github.com/RNguyen25/autopilot/issues/4) — no issue prerequisites.
- [ ] [#5: Scaffold the Next.js frontend](https://github.com/RNguyen25/autopilot/issues/5) — no issue prerequisites.
- [ ] [#6: Connect the frontend to backend health and document fresh-clone setup](https://github.com/RNguyen25/autopilot/issues/6) — blocked by #4, #5.
- [ ] [#7: Define the time-block and plan contract](https://github.com/RNguyen25/autopilot/issues/7) — no issue prerequisites.

Exit: a teammate can clone, launch both services, and see that they communicate.

## Collaboration and repository setup

- [x] Review the complete proposal and save project context, summary, and roadmap.
- [x] Verify `Ungter` has accepted write access and Issues is enabled.
- [x] Merge [setup PR #3](https://github.com/RNguyen25/autopilot/pull/3), as authorized by the owner without teammate review.
- [ ] [#1: teammate clone-and-first-PR exercise](https://github.com/RNguyen25/autopilot/issues/1).
- [ ] [#26: Enable main protection after the GitHub plan upgrade](https://github.com/RNguyen25/autopilot/issues/26) — no issue prerequisites. External prerequisite recorded in the issue.
- [ ] Add the two remaining teammates when their usernames arrive and repeat #1.

The repository stays private. GitHub currently rejects protection on the owner’s
plan; #26 is blocked by the owner’s upgrade. That does not block application work.
Use reviewed PRs by team agreement until protection can enforce the policy.

## MVP, week 1: valid Lazy block input and persistence foundations

- [ ] [#2: Implement free-block validation in Go](https://github.com/RNguyen25/autopilot/issues/2) — blocked by #4, #7.
- [ ] [#8: Expose free-block creation and validation through the Go API](https://github.com/RNguyen25/autopilot/issues/8) — blocked by #2.
- [ ] [#9: Build the Lazy-mode time-block entry screen](https://github.com/RNguyen25/autopilot/issues/9) — blocked by #5, #8.
- [ ] [#10: Decide MVP identity and persistence ownership](https://github.com/RNguyen25/autopilot/issues/10) — no issue prerequisites.
- [ ] [#11: Set up the development PostgreSQL database](https://github.com/RNguyen25/autopilot/issues/11) — no issue prerequisites. External prerequisite recorded in the issue.
- [ ] [#12: Add initial block and plan database migrations](https://github.com/RNguyen25/autopilot/issues/12) — blocked by #7, #10, #11.
- [ ] [#13: Save and reload blocks and plans through the Go API](https://github.com/RNguyen25/autopilot/issues/13) — blocked by #4, #12.

Exit: users submit valid Lazy blocks with clear errors; persistence uses an agreed
ownership model. Database setup can proceed alongside application work when owner
access is available. #10 resolves the proposal’s MVP/auth timing mismatch.

## MVP, week 2: generate and display a valid schedule

- [ ] [#14: Curate the initial Lazy activity catalog](https://github.com/RNguyen25/autopilot/issues/14) — no issue prerequisites.
- [ ] [#15: Validate generated schedule coverage and ordering](https://github.com/RNguyen25/autopilot/issues/15) — blocked by #4, #7.
- [ ] [#16: Define generation interfaces and provider configuration](https://github.com/RNguyen25/autopilot/issues/16) — blocked by #4, #7. External prerequisite recorded in the issue.
- [ ] [#17: Generate and repair a Lazy schedule in the Go service](https://github.com/RNguyen25/autopilot/issues/17) — blocked by #8, #14, #15, #16.
- [ ] [#18: Display the generated plan and generation states](https://github.com/RNguyen25/autopilot/issues/18) — blocked by #9, #17.

Exit: a Lazy block yields an ordered plan covering its interval. Curating #14 can
start immediately; generation #17 waits for its input, validation, and provider
interface. Provider credentials are needed for a real-provider check, while fake
provider development/tests can proceed independently of credentials.

## MVP, week 3: revision controls

- [ ] [#19: Define veto, lock, and light-edit behavior](https://github.com/RNguyen25/autopilot/issues/19) — blocked by #7.
- [ ] [#20: Veto an activity and regenerate the remaining block](https://github.com/RNguyen25/autopilot/issues/20) — blocked by #18, #19.
- [ ] [#21: Preserve locked activities across regeneration](https://github.com/RNguyen25/autopilot/issues/21) — blocked by #18, #19.
- [ ] [#22: Lightly edit and lock a plan item](https://github.com/RNguyen25/autopilot/issues/22) — blocked by #21.

Exit: veto, locks, light edits, and regeneration preserve the agreed invariants.
Veto #20 and lock support #21 can proceed in parallel after shared rules #19 and
plan display #18. Light edits #22 require lock support.

## MVP, week 4: checks, measurement, and demo

- [ ] [#23: Add meaningful frontend and backend CI checks](https://github.com/RNguyen25/autopilot/issues/23) — blocked by #5, #2.
- [ ] [#24: Define pilot metrics and measure time to a filled schedule](https://github.com/RNguyen25/autopilot/issues/24) — blocked by #18.
- [ ] [#25: Verify and document the complete Lazy MVP demo](https://github.com/RNguyen25/autopilot/issues/25) — blocked by #6, #13, #20, #22, #23, #24.

CI #23 can start as soon as the frontend and validator exist; it need not wait
until week 4. Demo #25 waits for the integrated features, persistence, and checks.
Once CI check names are stable, add them to main protection when available.

## Phase 2: modes and personalization — approximately five weeks

[Phase 2 milestone](https://github.com/RNguyen25/autopilot/milestone/2). Deferred until the stable MVP.

- [ ] [#27: Define the first additional mode and its constraints](https://github.com/RNguyen25/autopilot/issues/27) — blocked by #25.
- [ ] [#28: Generate validated plans for the first additional mode](https://github.com/RNguyen25/autopilot/issues/28) — blocked by #27.
- [ ] [#29: Add the mode picker and mode-specific inputs](https://github.com/RNguyen25/autopilot/issues/29) — blocked by #27.
- [ ] [#30: Add Supabase sign-in and frontend session handling](https://github.com/RNguyen25/autopilot/issues/30) — blocked by #25, #11.
- [ ] [#31: Verify Supabase identity and enforce user-scoped API access](https://github.com/RNguyen25/autopilot/issues/31) — blocked by #30, #13.
- [ ] [#32: Collect and store end-of-block feedback](https://github.com/RNguyen25/autopilot/issues/32) — blocked by #31, #24.
- [ ] [#33: Personalize one mode using bounded feedback history](https://github.com/RNguyen25/autopilot/issues/33) — blocked by #32, #28.
- [ ] [#34: Run and report a pilot against the proposal targets](https://github.com/RNguyen25/autopilot/issues/34) — blocked by #32, #29, #28, #24.

Mode work and Auth can proceed in parallel after the MVP gate. Mode UI #29 and
backend generation #28 share contract #27 and can proceed in parallel. Feedback
waits for verified ownership and scoring; personalization waits for feedback.
Pilot #34 verifies the live mode integration and reports actual observations without
waiting for personalization. Stretch waits for both the pilot and personalization.

## Optional stretch planning — approximately three weeks if time remains

[Stretch milestone](https://github.com/RNguyen25/autopilot/milestone/3). Planning tickets only; implementation remains conditional.

- [ ] [#35: Scope optional group sessions and membership rules](https://github.com/RNguyen25/autopilot/issues/35) — blocked by #34, #33.
- [ ] [#36: Scope optional posts/feed and clarify customizable journaling](https://github.com/RNguyen25/autopilot/issues/36) — blocked by #34, #33.

These tickets clarify group privacy/conflict behavior and the proposal’s
journalism/journaling ambiguity before creating smaller implementation tasks.

## Scope and external blockers

- MVP is Lazy only; extra modes, accounts, feedback, and personalization are Phase 2 unless the team explicitly changes scope.
- #26: an eligible GitHub plan is needed for private-repository branch protection.
- #11: owner-approved Supabase project access/connection configuration is needed; no database has been provisioned by this setup.
- #16: a real-provider smoke check needs a selected provider and credentials; interface/fake work can proceed.
- #10: MVP identity/ownership must be decided before schema/storage are finalized.
- #7 and #19: agree time and revision semantics before dependent implementation.
- Calendar deadlines, owners, versions, and hosting choices remain subject to team agreement.
- Keep Autopilot a thin scheduling layer; calendar replacement and habit tracking are outside scope.
