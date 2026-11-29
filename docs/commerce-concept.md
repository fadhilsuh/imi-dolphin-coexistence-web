# 3Dolphins Commerce: concept in the console

A working concept of the BRD **"3Dolphins Commerce – Quality Catalog & Product Messaging (MSGR)" v0.2** (24 Nov 2026), built into the
Coexistence console as a new **Commerce** section. It is meant for review with Product, PS and Engineering before detailed requirements:
every screen works, but **Meta, the channels and the checkout partners are simulated in the browser**. Nothing is sent anywhere.

## How to run it

```bash
npm --prefix imi-dolphin-embedded-signup-backend start        # the onboarding service on :4000 (for sign-in only)
npm --prefix imi-dolphin-coexistence-web-commerce run dev -- --port 5174
```

Sign in as a network admin, then open **Commerce** in the side navigation. The demo data is an automotive-parts tenant (BRD §10).
State is kept per network in this browser's `localStorage`; **Meta connection → Concept switches → Reset demo data** starts over.

## The idea in one line

Catalog quality is the gate: products only reach Meta when they pass Meta's mandatory checks, and only products Meta has
published *and approved* can be sent in a conversation, and only while that conversation's window is open. Every number on the
dashboards says who reported it (3Dolphins, Meta or the partner).

## Screens and what they cover

| Screen | Route | BRD requirements |
|---|---|---|
| Overview (Conversion Operations) | `commerce` | FR-OPS-01 to -06, -08: readiness, publishing, delivery by channel, integration health, funnel (Phase 2), exception queue with retry, token alert |
| Catalogs + New catalog | `commerce/catalogs` | FR-CAT-01 to -06: the four sources (manual, CSV/XLSX, Meta Business Extension, Catalog API), one primary source per catalog |
| Catalog | `commerce/catalogs/:id` | FR-PROD-01 to -03, FR-QUAL-01 to -03, FR-PUB-01, -02, FR-SYNC-01, -02: readiness score, issue report, products with search/filters, variants by item group, stock, bulk edit, **Update stock** (items_batch), publish, sync, retry, sync log |
| Feeds tab | `?tab=feeds` | Meta Catalog overview, data sources: primary and supplementary feeds (CSV, TSV, RSS XML, ATOM XML, Google Sheets), replace and update schedules, fetch now, manual file upload, upload sessions with errors/warnings and an error report CSV |
| Diagnostics tab | `?tab=diagnostics` | Meta Catalog overview, diagnostics: item errors (Product Item API), publish failures, feed upload and batch errors with counters, filters by priority / impact / source, "Show items", and the list of all error types (Catalog All Errors) |
| Product editor | `?edit=:id` | FR-PROD-01: SKU (locked after first publish), Meta fields, variant fields (item_group_id, size, color, gender), inventory, custom attributes (part number, fitment), live quality check, Meta state, error and item diagnostics |
| Import wizard | `?import=1` | FR-CAT-03: drag-and-drop, file checks (type, 50 MB, UTF-8, header), column mapping, preview with quality, result and error report CSV |
| Send products | `commerce/send` | FR-MSG-01 to -04, -06: conversation picker with window countdown, channel-aware message types, eligible-only product picker, preview, pre-send checks |
| Product messages | `commerce/messages` | FR-MSG-05, FR-OPS-02: history, delivery status trail from Meta webhooks, retry for temporary errors |
| Checkout (Phase 2) | `commerce/checkout` | FR-CHK-01 to -06, FR-OPS-04: start checkout from a conversation, rule-based partner selection with fallback, partner webhook events processed once |
| Meta connection | `commerce/connection` | FR-INT-01 to -03, FR-OPS-03, -07: authorization and token, catalog per channel account, webhook health, API errors, audit log |

Roles: admins manage catalogs, publishing and the connection; managers can view everything and send products (FR-OPS-07).

## Rules implemented (BRD §7)

- **Quality** (`src/commerce/quality.ts`): blocking = what Meta Shops need (id/SKU, title, valid price, catalog currency,
  availability, condition, link, image URL, unique SKU). Warnings: no or short description and no brand/GTIN/MPN (Meta: Recommended,
  needed only for Advantage+ catalog ads), no GTIN/MPN, non-HTTPS image, no part number, out of stock, IDR decimals. The editor and
  import mark every other field optional. Score = Valid 100 %, Warning 80 %, Invalid 0 %, over active products.
- **Variants and stock** (`quality.ts`): rows with the same `item_group_id` are one product; a variant with no size, color or gender
  and two variants with the same size/color/gender warn. `inventory` = `quantity_to_sell_on_facebook`: not a whole number blocks,
  0 while "in stock" warns. **Update stock** sends inventory and availability with one items_batch request without a full sync
  (0 → out of stock, above 0 → back in stock); products not on Meta are updated in 3Dolphins only.
- **Feeds** (`feeds.ts`): a replace deletes items the feed owns that are missing from the file; an update changes only the rows in
  it, and only the columns the file has. A product id belongs to one feed: rows for an id another feed owns are skipped and reported.
  Supplementary feeds only change existing items. Unknown columns are ignored with a warning; a file without an id column is fatal.
  Prices like `7.43 USD` set the currency; prices that cannot be read (e.g. `1.2jt`) stay as written so the quality check blocks them.
  With "Publish changes" on, Valid/Warning items that changed go to Meta after each upload: 3Dolphins stays the quality gate.
  Schedules run in the browser while the console is open.
- **Diagnostics** (`diagnostics.ts`): Meta item errors are read at publish and sync, so a fix shows after the next sync. Feed
  problems come from each feed's latest upload only.
- **Messaging** (`src/commerce/rules.ts`): 24-hour window from the last inbound message; WhatsApp single (1) / multi-product (2–30) /
  catalog message; Messenger and Instagram product template (1–10); catalog must be linked to the sending account; token valid;
  products published and approved. A failed check blocks sending for every role and the service checks again on send.
- **Publishing**: SKU is the Meta retailer id and cannot change after first publish; transient errors retry automatically once,
  permanent ones need a fix; archiving a published product deletes it from Meta at the next sync; 3Dolphins' publish state and Meta's
  review state are stored apart.
- **Checkout**: first matching rule wins, an unavailable partner falls back to the next match; partner events are processed once per
  event id; 3Dolphins never holds payment data; a purchase counts only on a partner event.

## Decisions taken for the concept (to confirm)

| # | Decision in the concept | BRD reference |
|---|---|---|
| C-1 | **Warning products can be published.** FR-QUAL-02 says only Valid can be published; rule 7.2 says only Meta-mandatory issues block. The concept follows rule 7.2. | FR-QUAL-02 vs §7.2 |
| C-2 | Readiness score weights Warning at 80 %. | FR-QUAL-03 |
| C-3 | One active Meta catalog link per 3Dolphins catalog; WhatsApp uses one catalog per WABA. | Q-03, §7.1 |
| C-4 | "Catalog API" = pull from an existing Meta catalog (Phase 1). A tenant push API is not shown. | Q-11 |
| C-5 | Meta Business Extension is shown but disabled until 3Dolphins is approved; Catalog API is the fallback. | Q-10 |
| C-6 | XLSX is accepted by the upload step but asks for CSV in the concept (server-side parser later). | Q-14 |
| C-7 | Funnel stages: sent (3Dolphins) → delivered (Meta) → checkout started (3Dolphins) → completed (partner). "Read" and "viewed product" are left out until their source is confirmed. | Q-13 |
| C-8 | Partner rules: by channel or product category, ordered, with a default; the agent may override. | FR-CHK-02 |
| C-9 | Product messages are agent-initiated only; the WhatsApp template path outside 24 h is named but not built. | Q-01, FR-MSG-06 |

## What a real build needs (not in the concept)

- Service side: `/api/console/networks/:networkId/commerce/*` endpoints mirroring `src/commerce/store.ts` (each action there is one
  endpoint), Postgres tables for catalogs, products, sync runs, product messages, checkout sessions, partner events, audit.
- Meta: Facebook Login for Business with token encryption and expiry handling, `items_batch` for publish/sync/delete and stock,
  `product_feeds` + `uploads` (or 3Dolphins-side feed fetching as in the concept), item `errors` and catalog `diagnostics` reads, catalog read APIs,
  review-status read (to validate), WhatsApp interactive product messages, Messenger/Instagram product templates, webhook signature
  verification and idempotent processing (NFR Integration, Reliability).
- Background jobs for large imports (50 MB, streaming parser) and for sync, with backoff for rate limits (pg-boss is already in the service).
- Product images: the concept draws a placeholder tile; the real screens show the tenant's image URL.
- The engineering validations listed in BRD §9.1 (product id type for Messenger/Instagram, rate limits, token lifetime, review status API).

## Code map

```
src/commerce/
  types.ts        data shapes (mirror the future API)
  quality.ts      quality checks (incl. variants, inventory), readiness score, issue report
  feeds.ts        feed ingest (replace / update / supplementary, one feed per id), schedules
  diagnostics.ts  Meta error types, simulated item errors, catalog diagnostics with counters
  rules.ts        messaging window, item limits, pre-send checks, partner selection
  csv.ts          CSV / TSV / RSS / ATOM parse, column mapping (Meta field names), price normalisation, sample file
  seed.ts         demo tenant (automotive parts)
  store.ts        simulated service + Meta + partner (one function per endpoint)
  ui.tsx          badges, channel marks, source tags, score ring
  Overview.tsx  Catalogs.tsx  CatalogView.tsx  ProductEditor.tsx  ImportWizard.tsx  FeedsPanel.tsx  DiagnosticsPanel.tsx
  Send.tsx  Messages.tsx  Checkout.tsx  Connection.tsx
  commerce.css    styles (Sonar tokens only)
  commerce.test.ts  rules, quality, CSV and partner selection tests
```
