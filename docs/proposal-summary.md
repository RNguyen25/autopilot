# Autopilot proposal summary

Source: **CS 4094 Capstone Proposal — Autopilot.pdf**, eight pages, reviewed in full,
including both diagrams, on October 3, 2026.
[Original Google Doc](https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0).
This summary reflects the supplied PDF; subsequent Google Doc edits are not automatically synchronized.

## Purpose and users

Autopilot reduces decision fatigue by filling a free block with a coherent sequence
of activities after the user chooses a mode and constraints. Primary users are
college students with open afternoons/weekends; adults with free days are secondary.
It is a thin scheduling layer, not a life operating system, habit tracker, or
replacement calendar (pages 1–2).

## Success targets

The proposal's targets (pages 1–2), not achieved results, are:

- At least 80% of sessions fill a block within two minutes of choosing a mode.
- At least 60% of scheduled items are marked done, qualified by "if decided on."
- At least 50% of activities remain in the chosen mode and appeal to the user,
  measured by an end-of-block survey.

Sample size, denominators, the meaning of "decided on," and survey scoring need
agreement. The proposal supplies approximate phase durations but no calendar deadline.

## Feature phases

**MVP, approximately four weeks (page 5):** Lazy mode only; start/end block definition
with valid duration; ordered schedule with rough durations and correct block coverage;
validation; veto to remove an item; lock to preserve an item across regeneration;
light edit followed by locking.

**Phase 2, approximately five weeks (pages 5–6):** additional modes such as Active
Recovery, Social, and Errand Blitz; mode picker and mode-specific inputs/guardrails;
constraint validation; end-of-block ratings and stored feedback; personalization
from feedback history; an account system.

**Stretch, approximately three weeks if time permits (page 6):** group sessions,
posts/feed, and more customizable posts. The proposal calls the last item
"expansion into journalism"; confirm whether journaling was intended.

## Proposed architecture — not implemented

The table on pages 6–7 and diagram on page 8 specify:

- Next.js/React frontend; the diagram adds Tailwind.
- Go REST/JSON backend with explicit interfaces and loose coupling.
- PostgreSQL for blocks, ordered plan items, seeds, locks, feedback, and later groups.
- Supabase Auth for identity; the browser holds its session/access token.
- The frontend accesses Supabase directly only for identity. Application data goes
  through the Go API, which verifies bearer JWTs and scopes SQL access by user.
- Server-side non-deterministic agentic generation with templates, guardrails,
  validation, and repair.
- First-party curated seeds plus user plans/feedback as generation inputs.

Versions, generation provider, hosting, deployment configuration, exact routes,
schema details, and interface definitions are unspecified.

## Ambiguities and planning assumptions

- The general flow/diagram on pages 3–4 starts with Goal Grind/Recovery and lists
  Lazy as later; the explicit MVP list requires Lazy only. The roadmap follows the
  explicit phase list and preserves this mismatch for team review.
- The broad flow includes swapping, running, progress/skips, and feedback; these
  are not all explicit MVP requirements. Feedback is expressly Phase 2.
- The architecture assumes authenticated requests, but accounts are scheduled for
  Phase 2. Decide MVP identity/persistence before implementation.
- Define block limits, time-zone/overnight behavior, veto persistence, light-edit
  scope, and whether locks preserve content, placement, or both.
- Define behavior when locks make a block impossible to fill.
- Confirm progress tracking and a pilot measurement protocol for the OKRs.

The weekly breakdown and validation details in `ROADMAP.md` are suggested planning,
not additional commitments quoted from the proposal.
