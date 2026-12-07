<p align="center">
  <a href="https://autopilot-zeta-lovat.vercel.app"><img src="docs/readme/banner.png" alt="Autopilot: free time, figured out. Pick a feeling, set a time, go." width="100%"></a>
</p>

<p align="center">
  <a href="#overview"><img src="docs/readme/tab-overview.png" alt="01 Overview" height="44"></a>
  <a href="#features"><img src="docs/readme/tab-features.png" alt="02 Features" height="44"></a>
  <a href="#screenshots"><img src="docs/readme/tab-screens.png" alt="03 Screenshots" height="44"></a>
  <a href="#stack"><img src="docs/readme/tab-stack.png" alt="04 Stack" height="44"></a>
  <a href="#run-it"><img src="docs/readme/tab-run.png" alt="05 Run it" height="44"></a>
  <a href="#deploy"><img src="docs/readme/tab-deploy.png" alt="06 Deploy" height="44"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-111111?style=for-the-badge&logo=nextdotjs&logoColor=111111&labelColor=ffd60a" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-111111?style=for-the-badge&logo=react&logoColor=111111&labelColor=ff7bac" alt="React 19">
  <img src="https://img.shields.io/badge/Go-1.24-111111?style=for-the-badge&logo=go&logoColor=111111&labelColor=00a6a6" alt="Go 1.24">
  <img src="https://img.shields.io/badge/Supabase-Auth%20%C2%B7%20Postgres%20%C2%B7%20Storage-111111?style=for-the-badge&logo=supabase&logoColor=111111&labelColor=fff8e7" alt="Supabase">
  <img src="https://img.shields.io/badge/Claude-Haiku%205.5-111111?style=for-the-badge&logo=anthropic&logoColor=111111&labelColor=ff4b1f" alt="Claude Haiku 5.5">
  <img src="https://img.shields.io/badge/Vercel-hosted-111111?style=for-the-badge&logo=vercel&logoColor=111111&labelColor=ffd60a" alt="Hosted on Vercel">
</p>

<p align="center">
  <a href="https://autopilot-zeta-lovat.vercel.app"><img src="docs/readme/tab-live.png" alt="Open the live site" height="48"></a>
</p>

<a id="overview"></a>
<img src="docs/readme/head-overview.png" alt="01 / Overview: What it is." width="100%">

Autopilot makes a plan for a same-day block of free time. Pick how you want the day to feel, set a start and end time, and get a schedule that fills the block to the minute. Then run it with a timer, bend it when life happens, check in when you're done, and share it if you like.

- **Six kinds of day:** Lazy day, Goal grind, Recovery, Social, Errand blitz and Active recovery.
- **Two plan engines:** *Curated* plans are built instantly in the browser with no API at all. *AI ideas* asks Claude (Haiku 5.5 on high effort) through the Go API, then fits the reply to your block exactly.
- **Guest or account:** guest plans stay in this browser. Sign in with a Supabase account to sync plans, defaults and check-ins, and to use Groups and the Feed.

It is built to cut decision fatigue, not to replace your calendar or become a habit tracker. See [ROADMAP.md](ROADMAP.md).

<a id="features"></a>
<img src="docs/readme/head-features.png" alt="02 / Features: What it does." width="100%">

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Plan</h3>
      <ul>
        <li>Blocks from 30 minutes to 8 hours, within the same day.</li>
        <li>Up to four must-dos, each with an exact length.</li>
        <li>Energy, budget and place preferences.</li>
        <li><b>Pick for me</b> makes a 60-minute plan in one tap.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Shape it</h3>
      <ul>
        <li>Lock, edit or swap any activity.</li>
        <li>Regenerate only what isn't locked.</li>
        <li>Share a readable copy of the plan.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Live it</h3>
      <ul>
        <li>A countdown for the current activity that you can pause and resume.</li>
        <li><b>Focus view</b>: one activity at a time, full screen.</li>
        <li>Mark things done, skip them or move them later.</li>
        <li><b>Fit the rest</b> squeezes what's left into 15, 30 or 60 minutes. Done items and must-dos stay, and you can undo it.</li>
        <li>Optional browser reminders while the page is open.</li>
      </ul>
    </td>
    <td valign="top">
      <h3>Look back</h3>
      <ul>
        <li>A short check-in when the block ends: what you finished, fit, energy, and what to change.</li>
        <li><b>Your days</b> keeps past blocks, with completion and favorite-mode insights.</li>
        <li>Opt-in personalization learns from check-ins. Review it, turn it off or reset it anytime; plans and check-ins stay.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Plan together</h3>
      <ul>
        <li>Start a group schedule, or share a separate copy of one of your plans.</li>
        <li>Invite people with a private link that lasts seven days. Joining is always an explicit choice.</li>
        <li>Everyone can edit activities, times and statuses, and assign one or more people to each activity.</li>
        <li>Members see only each other's display names. Open groups refresh every eight seconds, and competing saves never overwrite silently.</li>
      </ul>
    </td>
    <td valign="top">
      <h3>Share your day</h3>
      <ul>
        <li>Post a block or a whole day as a card (ticket, poster, checklist or stamp) with a caption Autopilot writes for you.</li>
        <li>Add an optional photo. It is resized and stripped of location data in the browser, then re-encoded by the API (4 MB max).</li>
        <li>Pick a handle, then like, comment and follow. Following and Everyone feeds, profiles and suggestions.</li>
        <li>Posts are visible to signed-in accounts; plans, preferences and check-ins stay private.</li>
      </ul>
    </td>
  </tr>
</table>

The app also ships an installable web manifest and phone icons.

<a id="screenshots"></a>
<img src="docs/readme/head-screens.png" alt="03 / Screenshots: Take a look." width="100%">

<details open>
  <summary><img src="docs/readme/tab-landing.png" alt="Landing" height="36"></summary>
  <br>
  <img src="docs/readme/screens/landing-hero.png" alt="Landing page hero: Free time, figured out." width="100%">
  <img src="docs/readme/screens/landing-features.png" alt="Feature tiles: lock and swap, focus view, fit the rest, plan together, your days, learns gently" width="100%">
  <img src="docs/readme/screens/landing-faq.png" alt="FAQ section" width="100%">
</details>

<details>
  <summary><img src="docs/readme/tab-planner.png" alt="Planner" height="36"></summary>
  <br>
  <img src="docs/readme/screens/plan-setup.png" alt="Planner setup: pick a pace, set a time, add must-dos" width="100%">
  <img src="docs/readme/screens/plan-review.png" alt="A generated two-hour lazy day plan" width="100%">
  <img src="docs/readme/screens/plan-focus.png" alt="Focus view with a countdown for the current activity" width="100%">
</details>

<details>
  <summary><img src="docs/readme/tab-feed.png" alt="Feed" height="36"></summary>
  <br>
  <img src="docs/readme/screens/feed.png" alt="Community feed with profile, stories and suggestions" width="100%">
  <img src="docs/readme/screens/feed-post.png" alt="A stamp-style post card for a finished errand blitz" width="100%">
</details>

<details>
  <summary><img src="docs/readme/tab-phone.png" alt="Phone" height="36"></summary>
  <br>
  <table>
    <tr>
      <td width="50%"><img src="docs/readme/screens/mobile-landing.png" alt="Landing page on a phone" width="100%"></td>
      <td width="50%"><img src="docs/readme/screens/mobile-plan.png" alt="A plan on a phone" width="100%"></td>
    </tr>
  </table>
</details>

<details>
  <summary><img src="docs/readme/tab-palettes.png" alt="Palettes" height="36"></summary>
  <br>
  <table>
    <tr>
      <td width="50%"><img src="docs/readme/screens/landing-hero.png" alt="Volcán palette" width="100%"><p align="center"><b>Volcán</b> (default)</p></td>
      <td width="50%"><img src="docs/readme/screens/landing-jacaranda.png" alt="Jacaranda palette" width="100%"><p align="center"><b>Jacaranda</b></p></td>
    </tr>
  </table>
</details>

Feed screenshots use the built-in mock accounts (see [Dev mode](#dev-mode)).

<a id="stack"></a>
<img src="docs/readme/head-stack.png" alt="04 / Stack: How it's built." width="100%">

```mermaid
flowchart LR
  B["Browser<br/>Next.js 16 · React 19<br/>curated planner runs here"]
  A["Go API<br/>net/http"]
  S[("Supabase<br/>Auth · Postgres + RLS · Storage")]
  C["Claude Haiku 5.5<br/>Anthropic Messages API"]
  B -- "sign-in" --> S
  B -- "AI plans, saved plans,<br/>groups, feed" --> A
  A -- "PostgREST + Storage<br/>with the user's JWT" --> S
  A -- "AI ideas" --> C
```

| Part | What's in it |
| --- | --- |
| [`web/`](web) | Next.js 16 (App Router), React 19, Tailwind CSS 4, Motion, lucide icons. `@supabase/supabase-js` for sign-in, `@supabase/ssr` helpers in `src/utils/supabase`, and `src/proxy.ts` to keep cookie sessions fresh. |
| [`api/`](api) | Go 1.24, standard library only. `internal/plans` builds plans (curated catalog, Claude or OpenAI) and fits them to the block. `internal/accounts` verifies Supabase JWTs (ES256/RS256 via JWKS) and forwards the user's token to PostgREST for profiles, saved plans, groups and the feed. |
| [`supabase/`](supabase) | SQL migrations with row-level security on every table, a private `community-posts` Storage bucket, and rolled-back isolation tests. See [supabase/README.md](supabase/README.md). |

The API never uses a service-role key: every database request runs as the signed-in user, so RLS decides what they can see.

<a id="run-it"></a>
<img src="docs/readme/head-run.png" alt="05 / Run it: Run it locally." width="100%">

**Just want to try it?** Open the [live site](https://autopilot-zeta-lovat.vercel.app). To run your own copy:

### 1. The website

Install **Node.js 24** ([nodejs.org](https://nodejs.org/)), then from the repository folder:

```sh
cd web
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open **http://127.0.0.1:3000**. Curated planning works right away, with no account, API or AI key. Keep using `127.0.0.1` (not `localhost`) so your guest plans stay in the same browser storage.

On a **Mac**, you can instead double-click **[Open Autopilot.command](Open%20Autopilot.command)**. It installs dependencies, starts the website (and the API when configured) and opens the browser. Keep its Terminal window open; **Control-C** stops it.

### 2. The API (for AI, accounts, groups and the feed)

Install **Go 1.24+** ([go.dev](https://go.dev/dl/)), set the variables you need (below), then in a second terminal:

```sh
cd api
go run .
```

It listens on port **8080**. Go doesn't read `.env` files, so export the variables in that terminal (the Mac launcher loads `api/.env` and `api/.env.local` for you).

### 3. Accounts (optional)

1. Create a [Supabase](https://supabase.com/) project with asymmetric JWT signing keys, and apply the files in [supabase/migrations](supabase/migrations) in filename order.
2. Copy `web/.env.example` to `web/.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Give the API the matching `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to `http://127.0.0.1:3000` and allow it as a redirect URL.
5. Restart both, open **Account**, sign up, confirm your email and sign in.

Use only the publishable key in the frontend, and keep `.env` files out of Git. Guest plans are imported into an account only when you choose to.

### Configuration

| Variable | Where | What it does |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | API | Turns on AI ideas with Claude. Server only. |
| `CLAUDE_MODEL` | API | Claude model. Default `claude-haiku-5-5`. |
| `CLAUDE_EFFORT` | API | `low`, `medium`, `high`, `xhigh` or `max`. Default `high`. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | API | OpenAI instead, used only when no Anthropic key is set. Model default `gpt-4o-mini`. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | API | Account, group and feed storage. Without them those endpoints return 503; guest planning still works. |
| `WEB_ORIGIN` | API | Comma-separated browser origins allowed to call the API. Default `http://localhost:3000,http://127.0.0.1:3000`. |
| `PORT`, `API_ADDR` | API | Listen port (default `8080`) or a full address like `127.0.0.1:8080`. |
| `ALLOW_CLIENT_AI_KEYS` | API | Developer Claude keys from the web dev panel: loopback origins by default, `1` everywhere, `0` off. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Web | Supabase sign-in in the browser. |
| `NEXT_PUBLIC_API_URL` | Web | API address. Default `http://localhost:8080`. |
| `NEXT_PUBLIC_DEV_TOOLS` | Web | `1` includes the dev panels in a production build. |
| `NEXT_PUBLIC_MOCK_ACCOUNTS` | Web | `0` turns off mock accounts in dev. |

<a id="dev-mode"></a>

### Dev mode

`npm run dev` adds two buttons in the bottom-right corner:

- **Palette** previews the color palettes (`?palette=jacaranda` in the URL works too).
- **Claude key** takes your own Anthropic key, model and effort. The key stays in that browser and is sent to the local API for each request only; it is never stored or logged.

Without Supabase variables, dev builds also offer **Dev login (mock accounts)**: seeded accounts, posts, comments and follows that live in your browser, so you can try the Feed without a backend. Groups need a real Supabase project.

### Checks

```sh
cd api
go test -race ./...
go vet ./...
```

```sh
cd web
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Run the SQL isolation scripts in [supabase/tests](supabase/tests) against an isolated database after applying migrations. Browser account scenarios use the mock setup in [web/TESTING.md](web/TESTING.md). Automated AI tests use mock provider servers and never call a real model.

<a id="deploy"></a>
<img src="docs/readme/head-deploy.png" alt="06 / Deploy: Ship it." width="100%">

The live site runs as two Vercel projects backed by one Supabase project:

| Vercel project | Root directory | Preset | Environment variables |
| --- | --- | --- | --- |
| `autopilot` (website) | `web` | Next.js | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_URL` |
| `autopilot-api` | `api` | Go | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `WEB_ORIGIN`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_EFFORT` |

The projects aren't connected to Git, so pushing doesn't deploy. Deploy from each folder with the [Vercel CLI](https://vercel.com/docs/cli):

```sh
cd web && vercel deploy --prod
cd api && vercel deploy --prod
```

When the website's address changes (a new domain, for example):

1. Add the new origin to the API's `WEB_ORIGIN` and redeploy the API. Anything not listed there is refused.
2. Add it to Supabase **Authentication → URL Configuration** as the Site URL and a redirect URL, so confirmation and password-reset emails land on the right site.

Vercel limits request bodies to 4.5 MB, which is why photo uploads are capped at 4 MB.

<p align="center">
  <a href="https://autopilot-zeta-lovat.vercel.app"><img src="docs/readme/cta.png" alt="Your next free block is waiting. Make my plan." width="100%"></a>
</p>
