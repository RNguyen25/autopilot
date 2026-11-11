# Autopilot roadmap

[Capstone proposal](https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0)

Autopilot fills a free block after the user picks a day type. Keep it focused on reducing decision fatigue, not a replacement calendar or habit tracker.

## Implemented

- Same-day plans for six day types, with curated planning and server-side AI support for every day type.
- Preferences and exact-duration must-dos; edit, swap, lock, run, pause, complete, skip, and shorten a plan.
- Guest plans on this device, plus optional Supabase accounts, profile defaults, and user-owned cloud plans.
- Skippable end-of-block check-ins linked to saved plans, with completion, fit, energy, reuse, and suggested changes.
- Personalized suggestions with controls to review, disable, or reset learning while keeping plans and check-ins.
- Account-based group schedules with explicit invite joining, shared editing, multi-person assignments, revision conflict choices, and owner invitation controls.
- Clear local-opening instructions and a Mac launcher in the repository.

## Phase 2 implementation

1. [**Profiles and persistence — #45**](https://github.com/RNguyen25/autopilot/issues/45): email/password sign-up, confirmation, sign-in, password recovery, and sign-out; user-JWT storage API and row-level security; revision conflicts, retry, and explicit guest imports.
2. [**AI across day types — #46**](https://github.com/RNguyen25/autopilot/issues/46): separate Demo / AI source from the six existing day types; include explicit preferences and learning hints; reserve required activities and locks; validate exact coverage and return useful failures.
3. [**End-of-block feedback — #47**](https://github.com/RNguyen25/autopilot/issues/47): collect completed activities, how the block felt, and what to change; keep feedback with the user's plan and day type. Submission is optional.
4. [**Personalization — #48**](https://github.com/RNguyen25/autopilot/issues/48): use profile defaults and recent qualifying feedback for later suggestions; expose review, opt-out, and reset controls. Reset keeps historical plans and check-ins.

## Phase 3 group sessions

[**Group flows — #57**](https://github.com/RNguyen25/autopilot/issues/57): create a curated group schedule or share a separate copy of an existing plan; join through a private, expiring invitation; edit and assign activities together; reopen, leave, or delete groups. Membership RLS and atomic revision checks protect shared schedules, with no access to other members’ profiles or email addresses.

## Validation and configuration

- [Opening and setup instructions](README.md#open-the-website), [browser checks](web/TESTING.md), and [database setup and isolation checks](supabase/README.md).
- Automated generation tests use mock provider responses. Live AI quality, model access, and latency require a separately configured provider; this implementation does not provision or change its credentials.
- Live account verification remains pending: cross-browser profiles/plans, hosted isolation checks, and confirmation/recovery email delivery. Local database and mocked account tests cover the implementation.
- Verify email confirmation and password-recovery delivery in the intended deployment. Authentication return URLs must match that website's origin.
- Before exposing the generation API publicly, add server-enforced request limits and a provider usage budget. The included launcher binds local development services to loopback.
- Measure the proposal targets for setup time, completion, and mode fit with real sessions before describing those targets as achieved.

## Later

Posts and a social feed remain later Phase 3 work. Group sessions are implemented. Closed-app push reminders and cloud wellbeing-session history are outside this phase.
