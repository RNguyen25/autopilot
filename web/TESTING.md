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
