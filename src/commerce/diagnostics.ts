// Catalog diagnostics (Meta Catalog overview, "Diagnostics"): what Meta reports after products are ingested, kept apart from
// 3Dolphins' own pre-publish quality check (quality.ts).
//  - ERROR_TYPES stands for the Catalog All Errors API: every error type, with priority and what it blocks, used as filter values.
//  - metaItemErrors() simulates the Product Item API `errors` field (non-fatal problems Meta finds on an ingested item).
//  - catalogDiagnostics() stands for the Product Catalog Diagnostics API: the catalog's problems with counters, from items, feed
//    upload sessions and items_batch sessions.
import type { BatchSession, FeedUpload, MetaItemError, Product, ProductFeed } from './types';

export type Priority = MetaItemError['priority'];
export type Impact = MetaItemError['impact'];
export interface ErrorType { type: string; title: string; priority: Priority; impact: Impact; where: 'item' | 'publish' | 'feed' | 'batch'; fix: string }

/** Catalog All Errors (concept subset). `where` says which diagnostic surface reports it. */
export const ERROR_TYPES: ErrorType[] = [
  { type: 'IMAGE_FETCH_FAILED', title: 'Image could not be downloaded', priority: 'high', impact: 'visibility', where: 'publish', fix: 'Use a public image URL that answers with the image, then publish again.' },
  { type: 'POLICY_VIOLATION', title: 'Item may break Meta commerce policy', priority: 'high', impact: 'visibility', where: 'publish', fix: 'Change the wording or image, then publish again to ask for a new review.' },
  { type: 'IMAGE_RESOLUTION_LOW', title: 'Image is smaller than 500 × 500 px', priority: 'medium', impact: 'visibility', where: 'item', fix: 'Upload a larger image (1024 × 1024 px or more works best).' },
  { type: 'LANDING_PAGE_REDIRECTS', title: 'Product link redirects to another page', priority: 'medium', impact: 'visibility', where: 'item', fix: 'Point the link at the product page itself, not a redirect or the home page.' },
  { type: 'TITLE_ALL_CAPS', title: 'Title is written in capital letters', priority: 'low', impact: 'visibility', where: 'item', fix: 'Write the title in normal sentence case.' },
  { type: 'MISSING_INVENTORY', title: 'No inventory count (quantity_to_sell_on_facebook)', priority: 'low', impact: 'checkout', where: 'item', fix: 'Send an inventory count with the feed, or update stock with a batch update.' },
  { type: 'MISSING_ID', title: 'Row has no id', priority: 'high', impact: 'visibility', where: 'feed', fix: 'Every row needs an id (the SKU). Rows without one are not ingested.' },
  { type: 'DUPLICATE_ID_IN_FILE', title: 'Id appears more than once in the file', priority: 'high', impact: 'visibility', where: 'feed', fix: 'Keep one row per id; only the first row was used.' },
  { type: 'ID_IN_OTHER_FEED', title: 'Id belongs to another feed', priority: 'high', impact: 'visibility', where: 'feed', fix: 'A product can only exist in one feed. Remove the row here or from the other feed.' },
  { type: 'SUPPLEMENTARY_UNKNOWN_ID', title: 'Supplementary row for an id that does not exist', priority: 'medium', impact: 'visibility', where: 'feed', fix: 'Supplementary feeds only update existing items. Add the item to a primary feed first.' },
  { type: 'INVALID_VALUE', title: 'A value could not be read', priority: 'medium', impact: 'visibility', where: 'feed', fix: 'Correct the value in the feed file; the rest of the row was ingested.' },
  { type: 'UNKNOWN_COLUMN', title: 'Column is not a Meta field', priority: 'low', impact: 'visibility', where: 'feed', fix: 'Rename the column to a Meta field name or remove it. It was ignored.' },
  { type: 'QUALITY_BLOCKED', title: 'Ingested, but blocked by the quality check', priority: 'medium', impact: 'visibility', where: 'feed', fix: 'Open the issue report and fix what blocks publishing.' },
  { type: 'PARSE_FAILED', title: 'File could not be read', priority: 'high', impact: 'visibility', where: 'feed', fix: 'Check the format setting and that the file is UTF-8 text with a header row.' },
  { type: 'ITEM_NOT_FOUND', title: 'Batch update for an item that is not on Meta', priority: 'medium', impact: 'checkout', where: 'batch', fix: 'Publish the item first; stock updates only reach items Meta has.' },
];
export const ERROR_BY_TYPE = new Map(ERROR_TYPES.map((e) => [e.type, e]));
export const PRIORITY_LABEL: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' };
export const IMPACT_LABEL: Record<Impact, string> = { visibility: 'Blocks visibility', checkout: 'Blocks checkout' };

const err = (type: string, message: string): MetaItemError => { const e = ERROR_BY_TYPE.get(type)!; return { type, priority: e.priority, impact: e.impact, message }; };

/** What Meta's regular validation reports for one item it has ingested (simulated from the product's content). */
export function metaItemErrors(p: Pick<Product, 'imageUrl' | 'link' | 'title' | 'inventory'>): MetaItemError[] {
  const out: MetaItemError[] = [];
  if (/[-_](thumb|small)\b/i.test(p.imageUrl)) out.push(err('IMAGE_RESOLUTION_LOW', 'Meta measured the image at 300 × 300 px.'));
  if (/\/old\//.test(p.link)) out.push(err('LANDING_PAGE_REDIRECTS', 'The link answers with HTTP 301 to the shop home page.'));
  if (p.title.length > 10 && p.title === p.title.toUpperCase() && /[A-Z]/.test(p.title)) out.push(err('TITLE_ALL_CAPS', 'Titles in capitals are shown less often.'));
  if (p.inventory === null) out.push(err('MISSING_INVENTORY', 'Meta checkout needs quantity_to_sell_on_facebook.'));
  return out;
}

export interface Diagnostic { key: string; type: string; title: string; priority: Priority; impact: Impact; source: 'item' | 'publish' | 'feed' | 'batch';
  count: number; detail: string; productIds: string[]; samples: string[]; at: string | null; fix: string }

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** The catalog's diagnostics with counters, highest priority first. Feed problems come from each feed's latest upload only. */
export function catalogDiagnostics(products: Product[], feeds: ProductFeed[], uploads: FeedUpload[], batches: BatchSession[], t = Date.now()): Diagnostic[] {
  const out = new Map<string, Diagnostic>();
  const add = (key: string, type: string, source: Diagnostic['source'], d: Partial<Diagnostic>) => {
    const ref = ERROR_BY_TYPE.get(type);
    const cur = out.get(key) || { key, type, title: ref?.title || type, priority: ref?.priority || 'medium', impact: ref?.impact || 'visibility', source, count: 0, detail: '', productIds: [], samples: [], at: null, fix: ref?.fix || '' };
    cur.count += d.count ?? 1; if (d.productIds) cur.productIds.push(...d.productIds); if (d.samples) cur.samples.push(...d.samples);
    if (d.detail) cur.detail = d.detail; if (d.at && (!cur.at || d.at > cur.at)) cur.at = d.at; out.set(key, cur);
  };
  for (const p of products) {
    if (p.archived) continue;
    if (p.publish === 'failed' && p.error) add(`publish:${p.error.code}`, ERROR_BY_TYPE.has(p.error.code.toUpperCase()) ? p.error.code.toUpperCase() : p.error.code, 'publish',
      { productIds: [p.id], samples: [p.sku], detail: p.error.message });
    if (p.firstPublishedAt && p.publish !== 'deleted') for (const e of p.metaErrors) add(`item:${e.type}`, e.type, 'item', { productIds: [p.id], samples: [p.sku], detail: e.message });
  }
  for (const f of feeds) {
    const last = uploads.filter((u) => u.feedId === f.id).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (!last) continue;
    for (const e of last.errors) add(`feed:${f.id}:${e.code}`, e.code, 'feed', { count: e.count, samples: e.samples, detail: `${f.name}: ${e.message}`, at: last.at });
  }
  for (const b of batches) if (t - Date.parse(b.at) < 7 * 86400_000) for (const e of b.errors) add('batch:ITEM_NOT_FOUND', 'ITEM_NOT_FOUND', 'batch', { samples: [e.retailerId], detail: e.message, at: b.at });
  return [...out.values()].map((d) => ({ ...d, samples: [...new Set(d.samples)] }))
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || Number(a.impact !== 'checkout') - Number(b.impact !== 'checkout') || b.count - a.count);
}
