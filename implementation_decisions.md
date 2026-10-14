# Implementation decisions

Open questions from the `generation_demo` branch (Person 3, generation) for Person 2 (API) to decide before connecting the generator.

## 1. Which generator signature and module path to connect?

`main` and `schedule-api` disagree:

| | `main` | `schedule-api` |
| --- | --- | --- |
| Interface | `Generate(ctx, minutes int, excluded []string)` | `Generate(ctx, durationMinutes int)` |
| Module path | `autopilot/api` | `github.com/RNguyen25/autopilot/api` |

`generation_demo` is branched from `main` and implements the `main` signature, which passes vetoed titles so the generator can avoid them. The package code does not depend on the module path; only imports do.

**Options:**

- **Keep `main`'s signature:** `schedule-api` adds the `excluded` parameter, and `Fake` ignores it.
- **Use `schedule-api`'s signature:** the generator drops veto support, or vetoes move to the API.

Also decide which module path to keep.

## 2. Rescale AI durations or return an error when they miss the total?

The model sometimes returns durations that do not add up to the requested minutes. On this branch, the generator rescales them proportionally, using 5-minute steps when possible, so the plan fills the block exactly. This makes "2–5 PM covers exactly three hours" reliable. The API still validates every plan.

**Options:**

- **Rescale (current):** demo plans are reliable, but the generator may change the model's durations.
- **Return an error:** model output stays unchanged, but the user sees occasional failures.
- **Retry once, then rescale or error:** fewer adjusted plans, but slower and more expensive when the first reply misses.
