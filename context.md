# Autopilot

> RAG context for agents. Prefer this file for current architecture facts.
> last_updated: 2026-10-03

## Product summary

- Autopilot is a CS 4094 capstone intended to reduce decision fatigue by filling a free block with ordered activities after the user chooses a mode.
- Primary users are college students with open afternoons/weekends; adults with free days are secondary.
- The planned delivery is a web application, not a replacement calendar, habit tracker, or life-management platform.
- The complete eight-page supplied proposal PDF, including both diagrams, was reviewed on 2026-10-03; `docs/proposal-summary.md` records requirements and ambiguities.
- Original source: `https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0`; the summary reflects the supplied PDF, not a live sync.
- Current repository state is documentation only; no application code is implemented.
- Setup PR `https://github.com/RNguyen25/autopilot/pull/3` was merged into `main` with the owner’s explicit approval to proceed without teammate review.
- The issue-linked roadmap update is prepared on `roadmap-tickets`; future changes still use the normal PR workflow.

## Tech stack

- Implemented: repository documentation, GitHub issue form, and PR template; no application dependencies or manifests.
- Proposed, not implemented: Next.js/React with Tailwind, Go REST/JSON backend, PostgreSQL, and Supabase Auth.
- Proposed generation: server-side non-deterministic agentic generation with templates, guardrails, validation/repair, curated seeds, and user plans/feedback.
- Versions, generation provider, hosting, and deployment configuration are unspecified.

## Repository layout

- `README.md` — product introduction, context/roadmap links, and Monday onboarding goal.
- `AGENTS.md` — context-loading and repository conventions.
- `context.md` — current facts and explicitly labeled planned scope.
- `ROADMAP.md` — setup milestones, suggested four-week MVP sequence, Phase 2, and stretch.
- `docs/proposal-summary.md` — reviewed proposal, success metrics, architecture intent, and open decisions.
- `docs/starter-issues.md` — two initial work items and publication links/status.
- `docs/repository-setup.md` — verified access, intended branch policy, and protection limitations.
- `.github/pull_request_template.md` — purpose, related issue, and validation prompts.
- `.github/ISSUE_TEMPLATE/` — small work-item form and chooser configuration.
- `docs/team/` — reserved for introductions added by each teammate in their own PR.
- No frontend, backend, database, or application test directories exist yet.

## Commands

- `clone (SSH)`: `git clone git@github.com:RNguyen25/autopilot.git`.
- `clone (HTTPS)`: `git clone https://github.com/RNguyen25/autopilot.git`.
- `review whitespace`: `git diff --check`; use `git diff --cached --check` after staging new files.
- `install`, `dev`, `build`, `test`, and `lint`: None; application tooling is not configured.

## Core domain concepts

- None implemented. Planned vocabulary is in `docs/proposal-summary.md` and Planned / out of scope below.

## Data model

- None implemented. The proposal names blocks, ordered plan items, locks, seeds, feedback, and later groups, without a final schema.

## API routes

- None implemented. The proposal specifies Go REST/JSON without exact routes.

## UI surfaces

- None implemented. Planned MVP: Lazy-only block entry, plan review, and veto/lock/light-edit controls.

## Key flows

- Contributor exercise: each teammate clones, pushes their own branch, opens a PR into `main`, and receives another contributor's review; completion is not verified.
- Planned MVP: define a valid block → generate a Lazy plan → review/veto/lock/light-edit → regenerate preserving locks. No product flow is implemented.

## Realtime / sync

- None implemented. The proposal does not require realtime transport for MVP.

## Auth and identity

- No application identity system is implemented.
- Proposed architecture: frontend accesses Supabase directly only for identity; app data goes through Go, which verifies bearer JWTs and scopes SQL access by user.
- Accounts are scheduled for Phase 2, while the architecture assumes authenticated requests; MVP identity is an open decision.
- GitHub SSH and API access are available as `RNguyen25`; the repository is private and the owner has admin permission.
- `Ungter` has accepted write access; no invitations were pending on 2026-10-03. Two additional teammates' usernames remain unknown.

## Conventions

- Read `AGENTS.md`, this context, and `ROADMAP.md`; live code is authoritative for shipped behavior.
- Use plain, descriptive branch names without tool, model, or assistant attribution; roadmap update branch: `roadmap-tickets`.
- Use small GitHub Issues and reviewed PRs into `main`; Issues is enabled. Do not push directly to `main`.
- The work backlog contains onboarding #1, the refined validator #2, and roadmap tickets #4–#36, grouped into MVP, Phase 2, and optional stretch milestones; all are currently unassigned.
- Issue bodies and native GitHub blocked-by links record prerequisites and downstream blockers. `ROADMAP.md` links every ticket and identifies parallel work.
- Start Go scaffold #4, Next.js scaffold #5, and shared contract #7 in parallel; health integration #6 follows #4/#5, while validation #2 follows #4/#7.
- The owner removed the contribution-guide file; do not recreate it without a new request.
- Each teammate adds their own `docs/team/<github-handle>.md` and performs their own clone/push.
- Never commit credentials or local environment values.
- No application CI exists; docs receive link, whitespace, and manual source checks.

## Planned / out of scope

- Proposal MVP (~4 weeks): Lazy only, valid start/end block, ordered/validated schedule covering the block, veto, locks preserved across regeneration, light edit then lock.
- `ROADMAP.md` is a suggested weekly breakdown linked to individual issues and dependencies. The runnable skeleton comes before validation; dates, owners, and exact contracts need team agreement.
- Proposed development storage is Supabase-hosted PostgreSQL, to be confirmed/provisioned in #11; #10 decides MVP identity/ownership before #12 schema and #13 persistence. No project has been provisioned by this repository setup.
- Proposal Phase 2 (~5 weeks): additional modes/constraints, end-of-block feedback, accounts, and feedback-based personalization.
- Proposal stretch (~3 optional weeks): group sessions, posts/feed, and customizable posts; confirm whether "journalism" means journaling.
- Targets: at least 80% of sessions fill a block within two minutes; 60% follow-through; 50% mode fit/appeal. Sample size, denominators, and scoring need definition.
- Planned `main` policy: PR, one approval, dismissed stale approvals, resolved conversations, no force pushes/deletion, administrator enforcement. Add required CI after meaningful checks exist.
- The owner chose to keep the repository private and upgrade the GitHub plan. Protection is pending feature availability and tracked in #26; it does not block application work.

## Known gaps

- GitHub returned HTTP 403 for rulesets and classic protection on the current private-repository plan; documentation does not enforce protection.
- Application code, runnable commands, and CI are absent; proposed technologies are not installed or deployed.
- General workflow pages start with Goal Grind/Recovery while the explicit MVP requires Lazy only; follow the explicit phase list.
- MVP identity, time-zone/overnight handling, duration limits, lock timing/conflicts, veto persistence, progress scope, and metric scoring need team decisions.
- Approximate phase durations are provided, but calendar deadlines, team ownership, grading rubric, and pilot sample size are not.
