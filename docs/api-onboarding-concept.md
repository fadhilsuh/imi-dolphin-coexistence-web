# WhatsApp connection types: concept

Status: concept on branch `commerce-concept`. Clickable in the console; everything about Business API channels is simulated in
the browser (`src/apinum/`). Nothing reaches Meta or the backend. The full concept, with its decisions and their status, is the
doc "WhatsApp connection types: how the platform should behave" (Claude Docs, 27 to 28 Nov 2026). This file summarises what the
clickable part shows.

## The model

- **Members are always Business app numbers (Coexistence).** A salesperson or branch owner keeps the WhatsApp Business app;
  3Dolphins gets a copy of the chats. Added on the **Board** with **Add member**, as today.
- **Business API numbers are network channels.** A shop or customer-service line that runs on the WhatsApp Business Platform
  only and is answered by agents. An admin connects it once in **Settings → WhatsApp Business API**. There is no invitation and
  no owner page.
- Only Business API channels can use catalogs and product messages: Meta does not support them on Coexistence numbers
  ("Business tools … Not supported"; probe on 27 Nov 2026: `(#10) … SMB business type`).

## What the concept shows

| Where | What |
|---|---|
| **Settings → WhatsApp Business API** | The network's channels: name, number, branch, display name, state, quality, messaging limit, catalog, default for commerce. **Connect number**: a checklist (including deleting the WhatsApp account first when the number is on the app, and a warning when the network has no sending system), then Meta's signup window, simulated. |
| **Channel page** (`/n/:id/channels/:cid`) | Setup steps (Meta signup, registered with a PIN that 3Dolphins generates, display name approved), Meta details, catalog, default for commerce, history, Disconnect, and a "Meta's side" panel with Simulate buttons: number registered (adds three example chats), name approved or declined, business verified, quality changes, Meta restricts or lifts. |
| **Conversations** | A switch: **Members' phones** (the real list, unchanged) or **Business API**. The Business API list has tabs (All, Needs reply, Held by agents, Template only), a channel filter, and one **reply state** per row. |
| **Business API conversation** (`/n/:id/conversations/api/:cid`) | The reply state in the header and the side panel decides the reply box: free text (plus Send product when the channel has a catalog), a template picker after 24 hours, or read-only when another agent holds the chat or the number is restricted. Delivery ticks, Release, and Simulate buttons (customer writes, another agent replies, 24 hours pass). |
| **Commerce → Meta connection** | Notes that only Business API channels can use a catalog. |

## The reply state

One function, `replyState` in `src/apinum/store.ts`, answers "who can reply now, and how" from the number's type, the holder,
the 24-hour window, the network's reply setting and the number's state. In the real build it comes from the service's send
rule (`lib/coex/sendrule.js`). For members' phones it adds "Owner on phone", with Take over when the network allows takeovers.
The real members' list does not use it yet: it needs the window's end time in the list answer.

## Building it for real

Most of the backend exists: the standard Embedded Signup intent `wa_cloud_standard` (`lib/registries.js`, profile `standard`)
does token exchange, system users, credit line, subscribe, **register with PIN** and the number-level callback. To add:

| Area | Change |
|---|---|
| Database | A `channels` table per network (phone number ID, WABA, display name and status, quality, messaging limit, branch, default, catalog), or `members.kind = channel`. PIN stored encrypted. |
| Settings | Launch Embedded Signup from the console for an admin (no member link), with `wa_cloud_standard`. |
| Webhooks | `phone_number_quality_update`, `phone_number_name_update`, `account_update` for restrictions. |
| Conversations | Conversations keyed by channel as well as member; the reply state (window end) in the list answer. |
| Catalog | `POST /{waba_id}/product_catalogs` with `catalog_id`, then `POST /{phone_id}/whatsapp_commerce_settings`. |

## Open points

The doc's decisions 2 to 14, especially: a sending system required for Business API (2), who owns the catalog (6, to test on a
real Business API number), templates in the console (12), assignment (13), and previews in the list (14).
