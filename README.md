# Autopilot

Make a plan for a same-day block of free time. Choose Lazy day, Goal grind, Recovery, Social, Errand blitz, or Active recovery, then review a schedule that fills the block. Curated planning works in the browser without an API. All six day types also support AI when the Go API already has provider credentials.

## Open the website

**Website already running? [Open Autopilot](http://127.0.0.1:3000).**

Autopilot runs on your computer. Start it using the steps below before opening that link. The GitHub repository contains the code; it is not a hosted version of the website.

### First time

1. Install **Node.js 24** from [nodejs.org](https://nodejs.org/). It includes npm. For accounts and cloud saving, also install **Go 1.24 or newer** from [go.dev](https://go.dev/dl/).
2. On this GitHub page, choose **Code → Download ZIP**, then unzip it. You can also clone the repository with Git.
3. Open the extracted repository folder. It contains this README and the `web` and `api` folders.
4. On **Mac**, double-click **[Open Autopilot.command](Open%20Autopilot.command)** in Finder. It installs the website dependencies if needed, starts the available services, and opens the website automatically. Keep its Terminal window open.

If macOS reports a permission error, open Terminal in the repository folder and run `bash "Open Autopilot.command"`. If startup stops after displaying an upgrade reminder, run the launcher again.

### Next time on Mac

Double-click **Open Autopilot.command** in the repository folder. Bookmark **http://127.0.0.1:3000** for quick access while the app is running. Press **Control-C** in the launcher's Terminal window when you want to stop it.

### Windows, Linux, or manual startup

Open a terminal in the repository folder and run:

```sh
cd web
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Wait for **Ready**, then open **[Autopilot](http://127.0.0.1:3000)**. On later visits, run the same commands with `npm ci` omitted. Leave the terminal open; **Control-C** stops the website.

For accounts and cloud saving, open a second terminal in the repository folder, export the Supabase settings described below, then run:

```sh
cd api
go run .
```

The API uses port **8080**. Curated planning works immediately without an account, API, or AI credentials. Use the same browser and **127.0.0.1** address to keep access to your guest plans; `localhost` has separate browser storage.

If the website says **connection refused**, start the launcher or run the commands above. If port 3000 is in use, check whether Autopilot is already open before starting another copy.

## Accounts and cloud saving

1. Create a [Supabase](https://supabase.com/) project and apply the SQL files in [supabase/migrations](supabase/migrations) in filename order using its SQL Editor.
2. Copy `web/.env.example` to `web/.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` using the project's **Connect / API keys** settings.
3. Copy `api/.env.example` to `api/.env.local` and set the matching `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The Mac launcher loads `api/.env`, then `.env.local` overrides. For manual startup, export these values in the API terminal; Go does not load `.env` files itself.
4. In Supabase **Authentication → URL Configuration**, set the **Site URL** to `http://127.0.0.1:3000` and allow that address as an authentication redirect. Add your deployed website's exact origin when you host it.
5. Restart the website and API after changing configuration. Open **Account** to sign up, confirm your email, and sign in.

For login and group testing in `npm run dev`, set `NEXT_PUBLIC_LOCAL_DATA=1` in `web/.env.local` alongside the real Supabase URL and publishable key. Sign-in, sign-up, and password recovery use Supabase Auth. Signed-in groups use the configured Go API and Supabase group tables; personal plans and feed data stay in this browser and are separated by the signed-in user. Before signing in, Groups remains available with a local participant selected under **Planning as**; those demo groups stay in this browser. Supabase sign-in stays available through **Account / sign in**. This option is ignored in production builds.

Use only the publishable key in the frontend. Keep configuration files out of Git. Each account's profile, plans, and check-ins are protected by row-level security. Guest plans stay separate; importing them requires an explicit choice.

Open **Groups** to create a shared schedule after signing in to a configured Supabase account. Without Supabase configuration, local demo accounts can create groups shared within the same browser profile. Choose a group name, display name, day type, and time, or open a personal plan and choose **Share with group**. Create a new group or select an existing group to review replacing its schedule, then save explicitly. Shared copies have their own progress and do not change your personal plans or learning.

Copy the invitation link to your friends. Each person signs in and explicitly chooses **Join group**. Group members see only one another’s chosen display names. Every member can edit activity titles, details, times and statuses, assign one or several members, clear assignments, and save the shared schedule. Reopen a group from **Groups**. The owner can rotate or revoke the seven-day invitation and delete the group; other members can leave. Anyone with a valid invitation can join, so share it privately.

Open groups refresh every eight seconds. Unsaved drafts survive refreshes and failed saves while the page stays open. A competing save presents explicit choices to discard your draft and load the latest schedule or save your version over the latest. Save before leaving or reloading the page; group drafts are not persisted on this device. If email confirmation opens another tab, return to the tab where you opened the invitation and choose **Groups**.

Profile defaults and feedback can guide later plans. Account controls let you review the suggestions, turn personalization off, or clear learned suggestions while keeping saved plans and check-ins. AI generation supports all six existing day types when the server already has provider credentials; provider setup is separate from local curated planning.

## Try it

1. Choose a mode and a same-day time block. Optionally add up to four must-dos and open **More preferences** for energy, budget, and location. Select **Make my plan**, or use **Pick for me** for a 60-minute plan in one tap. If a well-rated mode exists in your saved days, that mode guides the quick plan.
2. Lock, edit, or swap activities. Regenerate to change only unlocked activities.
3. Start the block. The current activity has a countdown you can pause or resume. Open **Focus view** for a calmer screen. Mark an activity done, skip it, or move it later.
4. If time gets tight, open **Plans changed? Fit the rest** and choose 15, 30, or 60 minutes. Autopilot keeps completed activities and must-dos, then trims extra ideas as needed.
5. Optionally enable browser reminders while the page is open. Finish and leave a short check-in.
6. Reopen saved blocks from **Your days**, see simple completion and favorite-mode insights, and use **Share this plan** to send or copy a readable plan.
7. Open **Reset** for a guided meditation, sleep wind-down, focus session, or five-senses stress reset. Pick a duration, then pause or end at any time. Opening Reset from a running plan pauses that plan's timer. A focus session can use your current activity as its intention.

Guest plans stay in this browser's local storage, including the current plan and up to 20 earlier blocks. Signed-in plans, profile defaults, and submitted check-ins sync through Supabase; guest plans are imported only when you choose to import them. Starting a new plan keeps the previous one in **Your days**, including drafts. Personalization uses saved preferences and feedback when enabled. Reset sessions and recent completion counts remain on this device; a running Reset timer continues if you leave its tab. The app includes an installable web manifest and phone icons; installation is optional and requires a supported browser and a secure origin (or localhost). Browser reminders work while the page is open; closed-app push reminders are not included. See [ROADMAP.md](ROADMAP.md).

## Configuration

- `OPENAI_API_KEY`: enables AI; server only.
- `OPENAI_MODEL`: OpenAI model; defaults to `gpt-4o-mini`.
- `PORT`: API port; defaults to `8080`.
- `API_ADDR`: optional API listen address; overrides `PORT` (for example, `127.0.0.1:8080`).
- `WEB_ORIGIN`: comma-separated allowed browser origins; defaults to `http://localhost:3000` and `http://127.0.0.1:3000`.
- `NEXT_PUBLIC_API_URL`: frontend API address; defaults to `http://localhost:8080`.
- `ALLOW_CLIENT_AI_KEYS`: developer Claude keys from the web dev panel. By default the API accepts them only from loopback origins (`localhost`, `127.0.0.1`); `1` accepts them from every allowed origin, `0` turns them off.
- `NEXT_PUBLIC_DEV_TOOLS`: set to `1` to include the dev panels (palette switcher, Claude key) in a production build. They are always on in `npm run dev`.

Set variables in the relevant process. The Go server does not load `.env` files automatically. Add the frontend origin to `WEB_ORIGIN` if it differs from the default.

### Dev panels

In `npm run dev`, two buttons sit in the bottom-right corner. The palette button previews the five color palettes (`?palette=<id>` in the URL also works). The Claude button takes your own Anthropic API key, model (Claude Haiku 5.5 by default) and effort (`high` by default). The key stays in that browser's local storage. **AI ideas** then sends it with each request to the local API, which forwards it to the Claude Messages API for that request only and never stores or logs it.

## Checks

```sh
cd api
go test -race ./...
go vet ./...
go build -o /tmp/autopilot-api .
```

```sh
cd web
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Run both SQL isolation scripts in [supabase/tests](supabase/tests) on an isolated database after applying migrations. Account and group browser scenarios require the mock configuration in [web/TESTING.md](web/TESTING.md).

The browser suite uses controlled API responses and also exercises Demo against a local Go API. Automated AI provider tests use a mock Responses server. To make a live OpenAI request, set the API key and `OPENAI_LIVE_TEST=1`, then run `go test ./internal/generator -run TestOpenAILive -count=1 -v` from `api`.
