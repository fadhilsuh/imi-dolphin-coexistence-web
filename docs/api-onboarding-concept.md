# WhatsApp Business API numbers: onboarding concept

Status: concept on branch `commerce-concept`. Clickable in the console; every Meta step is simulated in the browser
(`src/apinum/`). Nothing reaches Meta, the owner or the backend.

## Why

Commerce needs catalogs and product messages. Meta does not support them for Coexistence numbers (a WhatsApp Business app
number that is also on the Cloud API):

- Meta's "Onboard WhatsApp Business app users" feature table lists "Business tools (for example, catalog, orders, status)"
  as not supported on the Cloud API for these numbers.
- The live probe (`scripts/commerce-probe.js` in the backend) confirmed it on 27 Nov 2026. On the Coexistence account
  3665140800295715, `GET /{waba}/product_catalogs` answered `(#10) This operation can not be performed on SMB business type`.
  A product message from the number by catalog ID answered `(#131009) Parameter value is not valid`. The details of that
  error are still to be read; see the open points.

So a network needs a second connection type: a number that runs **only** on the WhatsApp Business Platform (Cloud API),
used through 3Dolphins.

## What the concept shows

| Where | What |
|---|---|
| **Add member** (Board) | Step 1 is the choice: **WhatsApp Business app** (Coexistence, the existing real flow) or **WhatsApp Business API**, with a side-by-side comparison. API path: what an API number gets, then owner name, email, branch, number, **display name**, and whether the number is on WhatsApp today. |
| **Board** | A panel **WhatsApp Business API numbers** under the members: state, quality rating, messaging limit, catalog. |
| **API number page** (`/n/:id/api-numbers/:mid`) | Setup steps (invited, Meta signup, PIN, display name), Meta details (WABA, phone number ID, display name status, quality, messaging limit, business verification), **catalog** to connect, history, and a "Meta's side" panel with Simulate buttons (signup, name approved or declined, business verified, quality change, failure). |
| **Owner page preview** (`/n/:id/api-numbers/:mid/owner`) | What the owner goes through: what to have ready (deleting the WhatsApp account first when the number is on the app), consent, Meta's signup window (simulated), choosing the 6-digit PIN, done. |
| **Settings → Connection types** | Which types admins may choose: Business app, Business API, or both (at least one). |
| **Commerce → Meta connection** | Notes that only API numbers can use a catalog. |

Decisions taken: the type is chosen **per member** (a network can mix both); the network's settings limit which types are
offered.

## The two types

| | WhatsApp Business app (Coexistence) | WhatsApp Business API |
|---|---|---|
| Phone app | Keeps working | Not used; the number works only through 3Dolphins |
| Catalog, product messages | Not available | Available |
| Business profile | In the app only | From 3Dolphins |
| Chat history | Up to 6 months synced | Starts empty |
| Groups, calls, status | Stay in the app | Not available |
| Throughput | 20 messages per second | Up to 80 messages per second |
| Price | App messages free | Every message at Cloud API prices |
| Meta signup | Embedded Signup with `featureType: whatsapp_business_app_onboarding` | Embedded Signup, default flow |

## States of an API number

`invited` → `registering` (Meta signup done, waiting for the PIN) → `name_review` (registered; can message, the display name
is in review) → `connected` (name approved). Side states: `name_declined` (change the name and send it again), `failed`
(send the link again), `removed`.

## Building it for real

Most of the backend exists already. The service has the standard intent `wa_cloud_standard` (`lib/registries.js`, profile
`standard`): Embedded Signup without the Coexistence feature type, then token exchange, system users, credit line, subscribe,
**register with PIN** (`registered` step), and the number-level callback (`callback_set`).

| Area | Change |
|---|---|
| Database | `members.connection_type` (`coexistence` \| `api`), `display_name`, `number_source`; API-number fields (`phone_number_id`, `waba_id` exist), `quality_rating`, `messaging_limit_tier`, `name_status`, `catalog_id`. A network setting `connection_types`. |
| Invitation | The member's type picks the intent behind the owner link: `wa_coexistence` or `wa_cloud_standard`. The owner page (`/i/:token`) shows the API steps and asks for the **PIN** before Meta's window, so `registered` can run. |
| States | API members skip contacts and history sync; `connected` comes after `registered`. Display name review from `GET /{phone}?fields=name_status`, plus the `phone_number_name_update` webhook. |
| Health | `phone_number_quality_update` and `account_update` webhooks; the quality rating and messaging limit on the board. |
| Catalog | `POST /{waba_id}/product_catalogs` with `catalog_id`, then `POST /{phone_id}/whatsapp_commerce_settings` (`is_catalog_visible=true`). Needs `catalog_management`, and Inmo Admin assigned to the catalog. |
| Meta app | Embedded Signup config without Coexistence for these numbers (`FB_CONFIG_CLOUD_STANDARD`, already set to the same config). |

## Open points

1. Read the `details` of the `131009` error from the probe (commit d3e0a59). It settles whether a Coexistence number can send
   product messages by catalog ID at all.
2. Who sets the PIN: the owner (concept) or 3Dolphins, keeping it for re-registration.
3. Moving a number from Coexistence to API later: the owner disconnects in the app, deletes the WhatsApp account, then
   connects as API. History stays on the phone.
4. Pricing and billing: every message of an API number is charged at Cloud API prices, under the 3Dolphins credit line.
5. The texts need the PM's approval (Register A).
