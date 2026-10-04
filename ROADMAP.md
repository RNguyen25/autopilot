# Autopilot roadmap

Updated: October 3, 2026. Source: [reviewed proposal](docs/proposal-summary.md).

The proposal estimates four weeks for MVP, five for Phase 2, and three optional
stretch weeks. This weekly breakdown is a suggested implementation sequence;
actual dates, deadlines, and owners need team agreement.

## Monday, October 5: verify collaboration

Exit: Richard and the existing teammate can push branches, open PRs, and review one another.

- [x] Publish project context, roadmap, and issue/PR templates on `capstone-repo-setup`.
- [x] Review the complete proposal and capture its requirements and ambiguities.
- [x] Verify `Ungter` has accepted write access and Issues is enabled; no invitations are pending.
- [x] Publish [#1: first teammate PR](https://github.com/RNguyen25/autopilot/issues/1) and [#2: Go free-block validation](https://github.com/RNguyen25/autopilot/issues/2).
- [x] Open [setup PR #3](https://github.com/RNguyen25/autopilot/pull/3) and request `Ungter`’s review.
- [ ] Merge the setup PR after the teammate’s review.
- [ ] Have `Ungter` clone and open their own small introduction PR; Richard reviews it.
- [ ] Protect `main` once the owner's GitHub plan supports private-repository protection.
- [ ] Add the two remaining teammates when their usernames arrive and repeat the exercise.

The owner chose to keep the repository private and upgrade the GitHub plan. Until
protection is available, reviewed PRs are a team convention, not technical enforcement.

## MVP, week 1: define and validate a Lazy block

Exit: valid free-block input is accepted and invalid input receives a clear error.

- Start with the small Go validator ticket and meaningful edge-case tests.
- Agree on time-zone/overnight handling and any duration limits; do not invent limits.
- Scaffold Next.js and the Go service with documented install/run/check commands.
- Define a minimal REST contract for a time block and ordered plan items.
- Build the Lazy-only block-entry screen and connect it to the service.
- Decide MVP identity/persistence: accounts are Phase 2 in the explicit feature list.

## MVP, week 2: generate a valid schedule

Exit: a Lazy block produces an ordered plan covering the requested interval.

- Curate a small set of Lazy activities with plausible rough durations.
- Define explicit generator and storage interfaces in Go.
- Build generation behind the interface, selecting a provider and configuring credentials outside version control.
- Validate positive durations, ordering, overlap, and block coverage before returning a plan.
- Add bounded repair and a clear failure response for invalid generation.
- Display the plan with understandable loading/error states.

The validation details make the proposal's validation requirement testable; they
are planning recommendations rather than an API specification in the source.

## MVP, week 3: veto, lock, edit, and regenerate

Exit: users revise a plan while retaining locked items across regeneration.

- Agree on lock timing, veto persistence, and impossible-lock behavior.
- Implement item removal and regeneration of the remaining block.
- Preserve locked items and reject changes violating the agreed lock rules.
- Implement light edits followed by locking and validate edited schedules.
- Test the complete define → generate → revise flow.

## MVP, week 4: stabilize and demonstrate

Exit: the Lazy flow is reproducible from a fresh clone and ready for a demo.

- Check invalid input, generation failure, repeated regeneration, and conflicting locks.
- Add meaningful frontend/backend CI and document the demo setup.
- Require passing CI on `main` once checks exist and protection is available.
- Measure time from mode selection to a filled schedule against the two-minute target.
- Agree on progress tracking and pilot scoring; do not silently move Phase 2 feedback into MVP.
- Demo the flow and update `context.md` to describe implemented behavior.

## Phase 2: modes and personalization — approximately five weeks

Dependency: stable Lazy MVP and agreed identity/data ownership.

1. Add a mode picker and one additional mode at a time with required inputs and guardrails.
2. Add Supabase Auth and user-scoped PostgreSQL persistence; verify JWTs in Go.
3. Collect/store end-of-block feedback with agreed scoring.
4. Personalize generation using bounded feedback history.
5. Evaluate the 80%/60%/50% targets, reporting definitions and sample size alongside results.

## Stretch: approximately three weeks, only if time remains

Group sessions, then posts/feed and customizable journaling-style posts if the
team confirms that interpretation. Open separate stretch issues only after
MVP and Phase 2 commitments are secure.

## Scope and open decisions

- MVP is Lazy only, despite other initial modes in the general workflow diagram.
- Autopilot is not a replacement calendar, habit tracker, or general life-management platform.
- Provider, hosting, versions, final schema/routes, owners, and calendar deadlines are unset.
- Agree on auth timing, time rules, lock/veto semantics, progress scope, and metric scoring.
- Track ready milestones with small GitHub Issues and reviewed PRs.
