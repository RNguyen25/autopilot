# Autopilot roadmap

**DRAFT FOR TEAM DISCUSSION** — Proposal-based direction, not an approved schedule. No dates, owners, or tickets are assigned here.

Source: [CS 4094 capstone proposal](https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0), as supplied in the PDF.

Before implementation, the team should review the proposal, agree on MVP scope, and confirm the stack. The first coding step would be a small frontend/backend skeleton that everyone can run locally.

Autopilot aims to reduce decision fatigue by filling a free block with a coherent schedule after the user chooses a mode. It is a focused scheduling tool, not a replacement calendar or habit tracker.

The proposal recommends a Next.js/React frontend, Go REST API, PostgreSQL, and Supabase Auth. These are proposed choices; the team should confirm them before implementation. The proposal estimates about four weeks for MVP, five for Phase 2, and three optional stretch weeks. These are planning estimates, not deadlines.

## MVP — Lazy mode only (~4 weeks suggested)

- **Define a valid free block:** let the user set start and end times; reject invalid durations.
- **Generate a schedule:** fill the block with ordered activities and rough durations; validate that the schedule covers the block.
- **Review and revise:** let the user veto an item, lock an item across regeneration, and lightly edit then lock an item.
- **Demonstrate the flow:** run block entry through generation and revision, with clear handling when input or generation fails.

## Phase 2 — modes, accounts, and personalization (~5 weeks suggested)

After the Lazy MVP is stable, add a mode picker and additional modes one at a time, with mode-specific inputs, guardrails, and constraint validation. Add accounts and user-scoped data, collect and store end-of-block feedback, and use a user’s feedback history to personalize later schedules. Evaluate the proposal’s success targets with the team’s agreed measurement method.

## Optional stretch — only if time remains (~3 weeks estimated)

Explore group sessions, then posts and a feed. Keep these outside committed scope until the MVP and Phase 2 are secure. Clarify whether the proposal’s “journalism” expansion means journaling before planning customizable posts.

## Success targets from the proposal

- At least 80% of sessions produce a filled block within two minutes of choosing a mode.
- At least 60% of scheduled items are marked done, if decided on.
- At least 50% of activities stay in the chosen mode and appeal to the user, measured by an end-of-block survey.

These are targets, not results. Agree on denominators, the meaning of “if decided on,” survey scoring, and sample size before evaluating them.

## Questions to resolve

- The general workflow names Goal Grind and Recovery, but the explicit MVP list says Lazy mode only. Use Lazy for MVP unless the team changes that requirement.
- Accounts are listed in Phase 2, while the architecture diagram assumes authenticated API requests. Decide how MVP data is owned and protected before saving it, and how that choice transitions to accounts.
- Agree on time-zone and overnight-block behavior, any duration limits, veto persistence, what a lock preserves, and what happens when locked items cannot fit.
- The MVP list omits progress tracking even though follow-through is a success target; decide how the team will measure it.
