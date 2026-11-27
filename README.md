# imi-dolphin-coexistence-web

The web front end for **CP-8 Coexistence** in 3Dolphins: it connects a business's existing **WhatsApp Business app** numbers to 3Dolphins (Meta's "Coexistence" onboarding), so the owner keeps using the app on their phone while the network's team sees and answers the one-to-one chats in 3Dolphins.

The app has two parts:

| Part | Who uses it | Routes | Sign-in |
|---|---|---|---|
| **Customer console** | A network's admins and managers | `/sign-in`, `/`, `/n/:networkId/*` | Email + password, then a 6-digit emailed code |
| **Owner's invitation pages** | The owner of a WhatsApp Business number who was invited | `/i/:token` | None: the link token is the only credential |

It is a single-page app (React 19, React Router 7, Vite 6, TypeScript). It has no backend of its own and talks only to the onboarding service ([`imi-dolphin-embedded-signup-backend`](https://github.com/HirdianSurakusumah/imi-dolphin-embedded-signup-backend)), always **on the same origin** under `/api` so that session cookies are first-party (`SameSite=Strict`).

## Features

### Customer console (`/n/:networkId/...`)

| Screen | Route | What it does |
|---|---|---|
| Your networks | `/` | Lists the networks the person belongs to; goes straight to the board when there is only one |
| Board | `board` | Members (connected numbers) with their state (Invited, Syncing, Connected, Sync missed, Disconnected, Removed), sync progress, filters kept in the URL, CSV export, and **Add member** (with a summary of what Coexistence can and cannot do, see `src/coex/Capabilities.tsx`) |
| Member | `members/:memberId` | One member's details; resend the invitation or reconnect link, copy the link, remove the member |
| Conversations | `conversations` | Conversation list with holder badges; release a conversation |
| Conversation | `conversations/:conversationId` | Opening a thread needs a recorded reason and note (it shows in the access log); timed access; reply, optionally taking the conversation over |
| Dashboard | `dashboard` | Figures and trend charts for a chosen period |
| Follow-up | `follow-up` | Rows that need attention; send a reminder to the owner or dismiss with a reason |
| Access log | `access-log` | Who opened which conversation, when and why; CSV export |
| Settings | `settings` | Network settings, **People** (invite, resend, remove admins/managers) and **History** of changes |

Other console behaviour:

- **Roles**: `admin` or `manager` per network. A network switch appears when the person belongs to more than one.
- **Refusals from the service** send the person to the right place (`src/auth/session.tsx`): `session_ended` / `password_changed` → sign-in, `no_role_here` → `/no-access`, `no_role_anywhere` → `/no-network`.
- **No automatic refresh**: each screen loads data once; reloading fetches current data.
- **Times and periods are in WIB** (UTC+7) whatever the computer's time zone (`src/lib/time.ts`).
- The console text is English only.

### Sign-in pages

Sign in → 6-digit code, set password (from an invitation or reset link, `/set-password/:token`), forgot password. These pages and the console frame (`src/shell/Shell.tsx`) are meant to be shared with CP-9, which is why sign-in and session code is kept apart in `src/auth` and `src/api`.

### Owner's invitation pages (`/i/:token`)

- Open in the network's language, with a **Bahasa Indonesia / English** switch that keeps the page's state. All text is in `src/copy/owner.ts`.
- The owner gives consent (saved first), then **Meta's Embedded Signup** opens from the same button press (`src/owner/meta.ts` loads the Facebook JS SDK). The resulting code is sent to the service's `POST /api/complete`. No Meta token ever reaches the browser.
- Handles a blocked pop-up and a window closed before finishing, with a "Try again" that reopens Meta's window directly.

## Requirements

- Node.js **22 or newer**
- The onboarding service running locally (by default on `http://localhost:3000`) for anything beyond the build and the tests

## Getting started

```bash
npm install
npm run dev
```

The dev server runs on <http://localhost:5173> and proxies `/api` to the onboarding service. To point it somewhere else:

```bash
API_TARGET=http://localhost:4000 npm run dev
```

There are no environment variables read by the app itself and no `.env` file is needed: everything (Meta app ID, config IDs, access reasons, whether invitation links can be copied) comes from the service at run time, for example from `GET /api/console/config`.

Useful switches on the **service** side when developing:

- `COEX_SKIP_SIGNIN_CODE`: sign in without the emailed code (development only).
- `COEX_SHOW_LINKS`: shows "Copy invitation link" buttons in the console, so you can open an owner's page without email.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on port 5173 with the `/api` proxy |
| `npm run build` | Type-check (`tsc -b`) and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm test` | Run the tests once (Vitest + Testing Library, jsdom) |
| `npm run typecheck` | Type-check only |

## Project structure

```
src/
  main.tsx              Routes: owner pages, sign-in pages, and the signed-in console
  api/client.ts         The one fetch wrapper: same-origin, JSON, errors as ApiError(status, code)
  auth/
    pages.tsx           Sign in, code (6 boxes), set password, forgot password
    session.tsx         SessionProvider (GET /api/console/me), useMe, refusal handling
  shell/Shell.tsx       Console frame: side navigation, network switch, account menu, dialogs, landing
  coex/
    Board.tsx           Board, Add member, Member page
    Conversations.tsx   Conversation list, release, access dialog, thread and reply
    Figures.tsx         Dashboard, Follow-up, Access log, period control
    Settings.tsx        Settings, People, History
    Capabilities.tsx    What a connected WhatsApp Business app number can and cannot do
    common.tsx          useLoad, useNet, useToast, CSV download, loading and error states
  owner/
    OwnerPage.tsx       The owner's pages and their action bar
    meta.ts             Facebook SDK loading and Embedded Signup
    owner.css
  copy/owner.ts         Owner-page texts in Bahasa Indonesia and English
  lib/time.ts           WIB dates, period choices, time and duration formats
  components/
    Select.tsx          Accessible dropdown (listbox in a portal)
    CopyLink.tsx        Fetch-on-demand copyable invitation link
    icons.tsx
    ui/                 AffectUI Pro stat card and trend chart (copied under licence, unchanged)
  styles/
    tokens.css          Design tokens
    console.css         Console styles
```

Tests sit next to the code they cover (`*.test.ts`, `*.test.tsx`).

## API

All calls go through `api()` in `src/api/client.ts` with `credentials: 'same-origin'`. The app uses:

- `/api/console/auth/*`: sign-in, code, resend code, sign-out, forgot password, invitation and reset links
- `/api/console/me`, `/api/console/config`
- `/api/console/networks/:networkId/...`: `board`, `members`, `conversations`, `dashboard`, `follow-up`, `access-log`, `settings`, `people`, `history` (plus `board.csv` and `access-log.csv` exports)
- `/api/console/networks/:networkId/live`: Server-Sent Events, opened with `EventSource` by `useLive` (`src/coex/live.ts`). It sends `change` with a conversation ID (never content) when a message, reply or hold changes, and `ping` every 20 s. The conversation list and the open thread reload on it, so new messages show without a page reload. If the stream does not get through (for example a proxy that buffers it), the page polls every 15 s instead
- `/api/coex/links/:token` and `/api/coex/links/:token/consent`: the owner's pages
- `/api/complete`: finishes Meta's Embedded Signup

Errors come back as `{ error: { code, message } }`; screens choose their text from `code`.

## Deployment

`render.yaml` deploys the app to Render as a **static site** (`imi-coex-web`):

- Build: `npm ci && npm run build`, published from `dist/`.
- `/api/*` is rewritten to the onboarding service (`https://imi-es-backend.onrender.com/api/*`) so the browser sees one origin. Change this destination if the service's URL differs.
- Every other path is rewritten to `/index.html` for client-side routing.
- Headers: a strict `Content-Security-Policy` that allows only the Facebook SDK and Meta's sign-up frames as outside sources, `frame-ancestors 'none'`, and `Referrer-Policy: no-referrer`. If you add a new outside source (script, image, font, API), it must be added to the CSP or the browser will block it.

The service must also allow this site's origin (its `FRONTEND_URL` and related settings) and send its links (invitations, password resets) to this site's address.
