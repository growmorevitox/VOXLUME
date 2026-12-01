# VOXLUME

**A personal, voice-first AI command center for a content creator.** Talk to a glowing orange-and-cyan AI core that runs your YouTube channel analytics, Google Calendar meetings (with an AI note-taker), an AI phone receptionist, a research-only stock dashboard, long-term memory, tasks and a spoken daily briefing.

- **Private & locked** — the whole site (pages *and* APIs) is behind an admin username + password (and/or your Google account). Nobody else can use your API keys.
- **Add keys from the website** — paste each key in **Settings → API keys**, press **Save & test**. Keys are encrypted on the server; each integration switches to `LIVE` on its own. No demo/sample data: anything not connected shows a "Connect in Settings" card.
- **You stay in control** — anything that publishes, invites, calls or uploads waits for your **Approve / Edit / Cancel**, and a **Pause VOXLUME** switch blocks every action.

---

## Contents

1. [Quick start](#1-quick-start)
2. [Login, lock & API keys](#2-login-lock--api-keys)
3. [API setup guides](#3-api-setup-guides)
   - [AUTH_SECRET](#31-auth_secret-required-for-sign-in) · [Gemini](#32-gemini-ai-brain) · [ElevenLabs](#33-elevenlabs-voice) · [Google (sign-in, YouTube, Calendar)](#34-google-oauth-youtube--calendar) · [Supabase](#35-supabase-database) · [Recall.ai](#36-recallai-meeting-note-taker) · [Calls (Vapi / ElevenLabs Agents + Twilio)](#37-ai-phone-receptionist-vapi-or-elevenlabs-agents--twilio) · [Market data](#38-market-data-research-only)
4. [Using VOXLUME](#4-using-voxlume)
5. [Security & safety](#5-security--safety)
6. [Deploying to Vercel](#6-deploying-to-vercel)
7. [Troubleshooting](#7-troubleshooting)
8. [Project structure](#8-project-structure)

---

## 1. Quick start

**You need:** [Node.js](https://nodejs.org/) **LTS (20.9 or newer)** and a terminal.

```bash
# 1. Get the code (clone it, or download the ZIP and unzip it)
git clone <your-repo-url> voxlume
cd voxlume

# 2. Install dependencies
npm install

# 3. Create your local settings file
cp .env.example .env.local        # Windows PowerShell: Copy-Item .env.example .env.local

# 4. Create your admin login (prints ADMIN_USERNAME / ADMIN_PASSWORD_HASH / AUTH_SECRET lines)
node -e "const c=require('crypto');const u=process.argv[1],p=process.argv[2],s=c.randomBytes(16);console.log('ADMIN_USERNAME='+u+'\nADMIN_PASSWORD_HASH=scrypt$'+s.toString('base64url')+'$'+c.scryptSync(p,s,64,{N:16384,r:8,p:1}).toString('base64url')+'\nAUTH_SECRET='+c.randomBytes(32).toString('base64url'))" "myadmin" "my-long-password"
#    → paste the three lines into .env.local

# 5. Start the app
npm run dev
```

Open **http://localhost:3000**, sign in with your admin username + password, then go to **Settings → API keys**.

| Command          | What it does                                   |
| ---------------- | ---------------------------------------------- |
| `npm run dev`    | Development server with hot reload             |
| `npm run build`  | Production build (also type-checks everything) |
| `npm start`      | Serve the production build                     |
| `npm run lint`   | ESLint                                         |

> **Restart `npm run dev` after editing `.env.local`** — environment variables are read at start-up.

---

## 2. Login, lock & API keys

**The site is always locked.** `proxy.ts` blocks every page and API for visitors who aren't signed in (pages redirect to `/signin`, APIs return `401`). Only the webhook endpoints (which verify their own signatures) and the sign-in page are public.

Two ways in:

1. **Admin username + password** — set `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (scrypt hash, see Quick start) and `AUTH_SECRET` as environment variables. The plain password is never stored anywhere. Login is rate-limited (5 tries / 10 min per IP); the session is an httpOnly signed cookie valid for 7 days.
2. **Google** (optional, after you add Google keys) — only the account in `ALLOWED_EMAIL` can sign in. While signed in as admin, **Settings → Connect Google** links your YouTube/Calendar account.

**API keys from the website.** Every integration card in **Settings** has its key fields and a **Save & test** button. Saved keys are encrypted with AES-256-GCM (key derived from `AUTH_SECRET`) and stored:

- on **Vercel** — in a **private Vercel Blob** store connected to the project (`BLOB_READ_WRITE_TOKEN` is added automatically when you connect the store);
- locally — in `.voxlume/secrets.enc` (git-ignored).

Keys set as real environment variables always win and show as `ENV` (read-only) in Settings. The browser only ever receives masked previews like `AIz••••abcd`.

**Test connection** (and **Test all**) calls `/api/health/<service>` and reports `LIVE`, `OFF` or `ERROR` with a plain-English message.

| Integration            | Unlocks                                                    | Env vars                                                                              | Free tier?                                    |
| ---------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Gemini**             | Real AI conversation, tools, ideas, scripts, notes         | `GEMINI_API_KEY`, `GEMINI_MODEL`                                                      | Yes (rate-limited)                            |
| **ElevenLabs**         | Natural voice; speech-to-text fallback                     | `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID`                    | Yes (default voices only via API)             |
| **Google**             | Owner-only sign-in, live YouTube + Analytics + Calendar    | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, `ALLOWED_EMAIL`            | Yes                                           |
| **Supabase**           | Permanent storage (memories, tasks, approvals, logs…)      | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                                           | Yes                                           |
| **Recall.ai**          | AI note-taker bot that joins Google Meet                   | `RECALL_API_KEY`, `RECALL_REGION`, `RECALL_WEBHOOK_SECRET`                            | Paid (usage-based)                            |
| **Calls**              | AI phone receptionist + call log                           | `CALLS_PROVIDER`, `VAPI_*` or `ELEVENLABS_AGENT_*`, `CALLS_WEBHOOK_SECRET`            | Paid (minutes + Twilio number)                |
| **Market data**        | Real prices, indicators, headlines                         | `MARKET_PROVIDER`, `MARKET_API_KEY`, `MARKET_OUTPUTSIZE`                              | Yes (very limited — see 3.8)                  |

Without Supabase, memories and tasks live in your **browser** (localStorage), and approvals / the action log live in the **server's memory** (they reset when the server restarts). Not-connected integrations return `409 not_connected` and the UI shows a "Connect in Settings" card.

---

## 3. API setup guides

All values go in **`.env.local`** (local) or your hosting provider's **Environment Variables** (production). `.env.example` explains every variable. **Never commit `.env.local`** — it's already in `.gitignore`.

### 3.1 AUTH_SECRET (required for sign-in)

A random secret that encrypts your session cookie **and** your Google refresh token (AES-256-GCM).

```bash
npx auth secret            # generates one and adds AUTH_SECRET to .env.local — or:
openssl rand -base64 32    # then paste the output yourself
```

It must end up as `AUTH_SECRET=...` in your env file. Changing it later simply signs you out.

### 3.2 Gemini (AI brain)

1. Go to **[Google AI Studio → API keys](https://aistudio.google.com/apikey)** and click **Create API key**.
2. Set `GEMINI_API_KEY=...`.
3. Optional: `GEMINI_MODEL=` — leave blank to use the current stable Flash model (`gemini-3.8-flash`). See the [models list](https://ai.google.dev/gemini-api/docs/models).

### 3.3 ElevenLabs (voice)

1. Sign in at **[elevenlabs.io](https://elevenlabs.io)** → profile menu → **API Keys** → create a key → `ELEVENLABS_API_KEY=...`.
2. Pick a voice: **Voices** → choose one → **⋯ → Copy voice ID** → `ELEVENLABS_VOICE_ID=...`.
   - **Free plan:** use one of the **default/premade** voices. Voices from the **Voice Library** require a paid plan when used via the API (VOXLUME will show a clear message and fall back to the browser voice).
3. Optional: `ELEVENLABS_MODEL_ID=` — default `eleven_flash_v2_5` (low latency, Hindi + English, respects the speed slider).

The same key powers the speech-to-text fallback (for browsers without built-in speech recognition) and, optionally, ElevenLabs Agents for calls.

### 3.4 Google OAuth (YouTube & Calendar)

This turns on **owner-only sign-in** and live YouTube/Calendar data.

**a) Create a project and enable the APIs**

1. Open the **[Google Cloud Console](https://console.cloud.google.com/)** → project picker → **New project**.
2. **APIs & Services → Library**, search and **Enable** each of:
   - **YouTube Data API v3**
   - **YouTube Analytics API**
   - **Google Calendar API**

**b) OAuth consent screen**

1. **APIs & Services → OAuth consent screen** (may be called **Google Auth Platform → Branding / Audience**).
2. User type **External** → fill in app name (e.g. "VOXLUME") and your email.
3. **Scopes**: add `openid`, `email`, `profile`, `.../auth/youtube.readonly`, `.../auth/yt-analytics.readonly`, `.../auth/youtube.force-ssl`, `.../auth/calendar.events` (and `.../auth/youtube.upload` if you'll enable uploads).
4. **Test users → Add users →** add **your own Google account** (the one that owns the channel). While the app is in *Testing*, only test users can sign in.

**c) OAuth client**

1. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
2. **Authorized JavaScript origins:** `http://localhost:3000` and later `https://<your-app>.vercel.app`
3. **Authorized redirect URIs** (must match exactly):
   ```
   http://localhost:3000/api/auth/callback/google
   https://<your-app>.vercel.app/api/auth/callback/google
   ```
4. Copy the values into `GOOGLE_CLIENT_ID=` and `GOOGLE_CLIENT_SECRET=`.

**d) Lock it to you**

```env
ALLOWED_EMAIL=you@gmail.com     # the ONLY account that can sign in
AUTH_SECRET=...                 # from 3.1
```

If `ALLOWED_EMAIL` is empty, VOXLUME refuses everyone (fails closed).

**e) Uploads (optional)** — turn on **Settings → Allow Uploads**. VOXLUME then asks Google for the extra `youtube.upload` permission (incremental consent). Every upload still needs your approval, and the file goes **directly from your browser to YouTube**.

> **Good to know:** while the OAuth app is in **Testing**, Google expires refresh tokens after **7 days**, so you'll need to sign in again weekly. Videos uploaded through the API by **unverified** apps may be locked to *private* until your project passes Google's audit.

### 3.5 Supabase (database)

1. Create a project at **[supabase.com](https://supabase.com)**.
2. Open **SQL Editor → New query**, paste the whole of **`supabase/schema.sql`** and **Run** (safe to run again after updates).
3. **Project Settings → API**: copy the **Project URL** → `SUPABASE_URL=` and the **service_role** key → `SUPABASE_SERVICE_ROLE_KEY=`.

Security: every table has **Row Level Security enabled with no policies**, and the public `anon`/`authenticated` roles have no table privileges — only the server (service-role key) can read or write. **Never** put the service-role key in a `NEXT_PUBLIC_` variable.

Once configured, memories, tasks, approvals, the action log, the Pause switch, calls, meetings, the watchlist and the market-data cache are stored in Postgres. (Existing browser-only data is not migrated.)

### 3.6 Recall.ai (meeting note-taker)

1. Create an account at **[recall.ai](https://www.recall.ai)** and note your **region** (e.g. `us-west-2`).
2. **Developers → API Keys** → create a key → `RECALL_API_KEY=`; set `RECALL_REGION=us-west-2` (or yours).
3. **Webhooks:** add the endpoint `https://<your-app>/api/webhooks/recall`. Create a **workspace verification secret** (starts with `whsec_`) → `RECALL_WEBHOOK_SECRET=`.

The bot always joins as **"VOXLUME (AI Note-taker)"** and only after you approve. Without the webhook secret, VOXLUME polls for status instead (webhooks are rejected). After the call it downloads the transcript and Gemini writes the summary, decisions and action items ("Add my tasks" adds yours to Tasks).

### 3.7 AI phone receptionist (Vapi or ElevenLabs Agents + Twilio)

**Option A — Vapi (default, `CALLS_PROVIDER=vapi`)**

1. Get a phone number from **[Twilio](https://www.twilio.com)** and **import it into [Vapi](https://vapi.ai)** (free Vapi numbers can't place outbound calls).
2. In Vapi create an **Assistant** for the receptionist.
3. Set `VAPI_API_KEY` (private key), `VAPI_ASSISTANT_ID`, `VAPI_PHONE_NUMBER_ID`.
4. Assistant **Server URL** → `https://<your-app>/api/webhooks/calls`, and add the HTTP header **`x-vapi-secret: <your secret>`**. Put the same secret in `CALLS_WEBHOOK_SECRET=`.

**Option B — ElevenLabs Agents (`CALLS_PROVIDER=elevenlabs`)**

1. Create an **Agent** in ElevenLabs and connect your Twilio number.
2. Set `ELEVENLABS_AGENT_ID` and `ELEVENLABS_AGENT_PHONE_NUMBER_ID` (uses `ELEVENLABS_API_KEY`).
3. Add a **post-call webhook** → `https://<your-app>/api/webhooks/calls` with **HMAC** enabled; put its signing secret in `CALLS_WEBHOOK_SECRET=`.

In **Calls → AI receptionist** set the greeting, business hours, information to collect and forwarding, then **Save** — VOXLUME pushes the greeting and instructions to your provider. The receptionist **always says it's an AI** (VOXLUME adds that to the greeting if you leave it out). Every finished call is logged with a summary and an intent (Brand Deal / Personal / Spam); **Call back** always needs your approval.

### 3.8 Market data (research only)

VOXLUME **never places trades** — there is no broker or order code at all.

- **Alpha Vantage** (default): free key at **[alphavantage.co](https://www.alphavantage.co/support/#api-key)** → `MARKET_API_KEY=`. Free keys get **~25 requests/day** and **~100 days** of history: the 50-day average and RSI work, but **SMA200 needs a premium key** with `MARKET_OUTPUTSIZE=full`. News headlines are included for US tickers.
- **Twelve Data** (`MARKET_PROVIDER=twelvedata`): free plan has 300 days of history (SMA200 works) but covers **US stocks only**; NSE/BSE need a paid plan.

Prices are cached for 12 hours (in Supabase when configured). Indicators (SMA50, SMA200, RSI14) are always computed in code; AI research notes are checked for advice-like wording and cleaned automatically.

---

## 4. Using VOXLUME

- **Core** — the orb. Tap the mic (or type), use quick actions like *"Aaj ka briefing"*, or turn on **Hey Voxlume** (listens only while this tab is open and visible; a **HEY VOXLUME** badge shows when it's listening). Replies stream as text and are spoken; tap the mic while it talks to interrupt, or mute.
- **YouTube** — channel stats, 28/60/90-day analytics, monetization progress, recent videos, AI ideas, Script Lab, comment reply drafts (posting needs approval) and scheduled uploads.
- **Meetings** — today's and upcoming Calendar events, create meetings (inviting guests needs approval), send the AI note-taker.
- **Calls** — call log with AI summaries and intent, live call status, receptionist settings, call back (approval).
- **Stocks** — watchlist, candlestick chart with 50-DMA/SMA200/RSI, headlines, AI research notes. *Research only · Not financial advice.*
- **Memory** — what VOXLUME remembers; add/edit/delete, and accept or reject "Save this?" suggestions.
- **Tasks** — tasks from meetings, conversations and you, plus the spoken **Daily briefing**.
- **Settings** — integration status & tests, voice (speed, language, test), behaviour toggles, **Pause VOXLUME**, action log.

**Voice needs:** Chrome or Edge for built-in speech recognition (other browsers use the ElevenLabs speech-to-text fallback), and **HTTPS** (or `localhost`) for microphone access.

**Install it as an app:** in Chrome/Edge use *Install VOXLUME* in the address bar; on iPhone use *Share → Add to Home Screen*.

---

## 5. Security & safety

- Only `ALLOWED_EMAIL` can sign in; every page and API route checks the session (`proxy.ts` + per-route guard).
- Secret keys never reach the browser — Settings shows only "set / not set".
- Google refresh tokens are AES-256-GCM encrypted (key derived from `AUTH_SECRET`); the session the browser can read contains no tokens.
- Logs redact anything that looks like a token or key.
- Webhooks (Recall, Vapi, ElevenLabs) are verified **before** parsing, with timing-safe comparison and replay protection; without a secret they're rejected.
- Sensitive actions (post reply, upload, invite guests, send meeting bot, start a call) require **Approve / Edit / Cancel**. **Pause VOXLUME** blocks every tool and external action, server-side.
- The meeting bot and phone receptionist always identify themselves as AI.
- Stocks are research-only; no trading capability exists.
- `/api/chat` and `/api/tts` are rate-limited (~30 requests/minute); all inputs are validated with Zod.
- Security headers (no framing, no MIME sniffing, microphone allowed for this site only). The service worker never caches API responses or pages.

---

## 6. Deploying to Vercel

1. Push the project to GitHub (make sure `.env.local` is **not** committed).
2. In **[Vercel](https://vercel.com/new)** → **Add New → Project** → import the repo. Framework preset: **Next.js** (defaults are fine).
3. **Settings → Environment Variables:** add every variable you use from `.env.local`, plus
   ```env
   NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app
   ```
   (`NEXT_PUBLIC_APP_URL` must match your real address — YouTube uploads from the browser depend on it.)
4. **Deploy.**
5. **Update external services with the production URL:**
   - Google OAuth client → redirect URI `https://<your-app>.vercel.app/api/auth/callback/google` and JavaScript origin `https://<your-app>.vercel.app`
   - Recall webhook → `https://<your-app>.vercel.app/api/webhooks/recall`
   - Vapi Server URL / ElevenLabs post-call webhook → `https://<your-app>.vercel.app/api/webhooks/calls`
6. **Verify the build:**
   - Run `npm run build` locally first — it type-checks and must finish without errors.
   - After deploying, open the site, sign in, then **Settings → Test all**. Every integration you configured should show `LIVE`; fix anything showing `ERROR` using its message.
   - Try a voice command on Core (HTTPS is automatic on Vercel).

Notes: chat/voice/webhook routes run on Node.js serverless functions (up to 60 s). In-memory caches and rate limits are per instance — use Supabase for anything that must persist.

---

## 7. Troubleshooting

| Problem | Fix |
| --- | --- |
| **`redirect_uri_mismatch`** on Google sign-in | The redirect URI in your OAuth client must match **exactly**: `http://localhost:3000/api/auth/callback/google` locally and `https://<your-app>.vercel.app/api/auth/callback/google` in production (scheme, domain, port and path). Also add the matching JavaScript origin. |
| **"Only the owner's Google account can sign in"** | Signing in with a different account than `ALLOWED_EMAIL`, or `ALLOWED_EMAIL` is empty. Also make sure that account is a **test user** on the consent screen. |
| **`403 accessNotConfigured`** / "API not enabled" | Enable **YouTube Data API v3**, **YouTube Analytics API** and **Google Calendar API** in the same Cloud project as your OAuth client, then wait a minute. |
| **"Missing OAuth permission"** | You signed in before a scope was added. Sign out and sign in again (Settings shows which permissions are granted). |
| **Signed out every week** | Your OAuth app is in *Testing*; Google expires refresh tokens after 7 days. Publish the app to stop this. |
| **`429` / quota exceeded** | YouTube quota resets daily at midnight Pacific; VOXLUME caches analytics for 10 minutes. Alpha Vantage free keys allow ~25 requests/day (prices are cached 12 h). Gemini/ElevenLabs: wait a moment or upgrade the plan. VOXLUME's own limit is ~30 chat/voice requests per minute. |
| **Voice unavailable for free users** | ElevenLabs Voice Library voices need a paid plan via the API — choose a **default/premade** voice ID, or upgrade. VOXLUME falls back to the browser voice meanwhile. |
| **Microphone doesn't work** | Allow mic access (padlock icon in the address bar → Microphone → Allow), check the OS privacy settings, and close other apps using the mic. Built-in recognition needs Chrome or Edge. |
| **Mic / wake word blocked on a phone or LAN address** | Browsers only allow the microphone on **HTTPS** or `localhost`. Use the Vercel URL (HTTPS) or a tunnel; `http://192.168.x.x:3000` won't work. |
| **iPhone doesn't speak replies** | Safari needs one tap first (mic or send) before audio can play. |
| **Webhook returns 401 / 503** | 503 = the secret env var isn't set; 401 = signature/secret mismatch. Re-copy `RECALL_WEBHOOK_SECRET` / `CALLS_WEBHOOK_SECRET` and the Vapi `x-vapi-secret` header. |
| **Supabase "tables missing"** | Run `supabase/schema.sql` in the SQL Editor. "Access denied" means you used the anon key instead of the **service_role** key. |
| **SMA200 shows "–"** | Free Alpha Vantage keys return ~100 days. Use a premium key with `MARKET_OUTPUTSIZE=full`, or Twelve Data for US stocks. |
| **Old version after deploying** | Hard-refresh (Ctrl/Cmd + Shift + R). The service worker never caches pages, but your browser may hold the old tab. |
| **Changes to `.env.local` ignored** | Restart `npm run dev`. On Vercel, redeploy after changing variables. |

---

## 8. Project structure

```
app/
  (app)/core|youtube|meetings|calls|stocks|memory|tasks|settings   ← module screens
  api/chat            Gemini chat + function calling (streams NDJSON)
  api/tts | api/stt   ElevenLabs voice output / speech-to-text fallback
  api/approvals       create / list / decide sensitive actions
  api/youtube/[...]   YouTube data + AI ideas / scripts / replies
  api/calendar        Google Calendar events
  api/meetings/bot    note-taker status / request
  api/calls/*         call log, live call, receptionist
  api/stocks | api/watchlist   research data + AI notes
  api/memory | api/tasks | api/briefing | api/control (pause)
  api/webhooks/recall | api/webhooks/calls     signed webhooks
  api/health/[service] integration health checks
  signin/             owner sign-in page
  manifest.ts         PWA manifest
components/voxlume/    VoxlumeCore orb, GlassPanel, ScreenCard, HudBar, Toast, Caption, ApprovalCard, StepChip…
components/modules/   one folder per module
lib/integrations/     adapters: gemini, elevenlabs, youtube, calendar, recall, calls, market, memory (+ mocks/)
lib/tools/registry.ts AI tool registry (name, description, Zod schema, needsApproval, handler)
lib/server/           repo (Supabase / memory), auth guard, rate limit, webhook verification, health
lib/voice/            speaker (TTS streaming + analyser), listener (speech, wake word, recorder)
supabase/schema.sql   database schema with RLS
public/sw.js          service worker (privacy-first)
```

Test-only overrides (`GOOGLE_API_ROOT_URL`, `ELEVENLABS_BASE_URL`, `RECALL_BASE_URL`, `VAPI_BASE_URL`, `MARKET_BASE_URL`) exist so integrations can be tested against local mocks — leave them unset.
