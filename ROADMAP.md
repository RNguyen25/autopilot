# Autopilot roadmap

[Capstone proposal](https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0)

Autopilot fills a free block after the user picks a day type. Keep it focused on reducing decision fatigue, not a replacement calendar or habit tracker.

## Delivered

- Same-day plans for six day types, with curated plans and optional AI for Lazy mode.
- Preferences and must-dos; edit, swap, lock, run, pause, complete, skip, and shorten a plan.
- Saved plans and feedback-based suggestions in browser storage. No accounts or cloud sync.

## MVP check

Verify live AI schedules fit the block; measure the proposal targets for setup time, completion, and mode fit before calling the MVP validated.

## Phase 2

Start Epics 1 and 2 in parallel. Then build feedback capture, followed by personalization.

Implementation handoffs: [Auth and persistence](AUTH_PERSISTENCE_PLAN.md) · [Generation](AI_GENERATION_PLAN.md). These describe proposed work; Supabase setup and broader live generation are not delivered yet.

1. [**Profiles and persistence**](https://github.com/RNguyen25/autopilot/issues/45) — Supabase Auth; save preferences and plans to user-owned records. Set up Supabase credentials.
2. [**AI across day types**](https://github.com/RNguyen25/autopilot/issues/46) — extend server-side OpenAI inference beyond Lazy to the existing Goal Grind, Recovery, Social, Errand Blitz, and Active Recovery modes. Keep Demo / AI separate from day type; add a mode only where there’s a real gap. Validate plans against the selected time block.
3. [**End-of-block feedback**](https://github.com/RNguyen25/autopilot/issues/47) — ask what was completed, how the plan felt, and what to change; persist responses to the profile. Blocked by Epics 1 and 2.
4. [**Personalization**](https://github.com/RNguyen25/autopilot/issues/48) — use saved preferences and feedback in future plans, with controls to review or reset them. Blocked by Epics 1–3.

## Later

- Decide whether timer, focus, reset, and sharing belong in the core product.
- Keep group sessions and a social feed as stretch work.
