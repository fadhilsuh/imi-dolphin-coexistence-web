// Product feeds (Meta Catalog overview, "Product Data Sources"): a feed is a file at a URL that 3Dolphins fetches on a schedule, or
// a file uploaded by hand. Two schedules per feed:
//  - replace: refresh the whole feed; items this feed owns that are missing from the file are deleted;
//  - update:  change only the items in the file.
// A product id can only exist in one feed at a time. Supplementary feeds only change fields of items another feed owns.
// Every run is an upload session with counts, errors and warnings (Feed API `uploads`).
import { guessMapping, isKnownColumn, parseFeed, rowToPatch, emptyDraft, type Draft } from './csv';
import { checkCatalog } from './quality';
import type { CommerceDb, FeedMode, FeedSchedule, FeedUpload, FeedUploadError, Product, ProductFeed } from './types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const two = (n: number) => String(n).padStart(2, '0');
export const scheduleLabel = (s: FeedSchedule) => s.interval === 'hourly' ? `Every hour at :${two(s.minute)}`
  : s.interval === 'daily' ? `Daily at ${two(s.hour)}:${two(s.minute)}` : `Weekly on ${DAYS[s.day]} at ${two(s.hour)}:${two(s.minute)}`;

/** The next run of a schedule strictly after `from` (local time). */
export function nextRun(s: FeedSchedule, from: number): number {
  const d = new Date(from); d.setSeconds(0, 0);
  if (s.interval === 'hourly') { d.setMinutes(s.minute); if (d.getTime() <= from) d.setHours(d.getHours() + 1); return d.getTime(); }
  d.setHours(s.hour, s.minute);
  if (s.interval === 'daily') { if (d.getTime() <= from) d.setDate(d.getDate() + 1); return d.getTime(); }
  d.setDate(d.getDate() + ((s.day - d.getDay() + 7) % 7)); if (d.getTime() <= from) d.setDate(d.getDate() + 7);
  return d.getTime();
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const FIELDS: (keyof Draft)[] = ['title', 'description', 'price', 'currency', 'availability', 'condition', 'link', 'imageUrl', 'brand', 'gtin', 'mpn', 'category', 'itemGroupId', 'size', 'color', 'gender', 'inventory'];

export interface RunInput { mode: FeedMode; trigger: FeedUpload['trigger']; content: string; fileName: string; by: string; at?: string }

/** Ingest one feed file into the catalog (mutates `db`). Returns the upload session and the ids that changed, for auto-publish. */
export function ingestFeed(db: CommerceDb, feed: ProductFeed, input: RunInput): { upload: FeedUpload; changed: string[]; removed: string[] } {
  const at = input.at || new Date().toISOString();
  const errors = new Map<string, FeedUploadError>();
  const flag = (code: string, severity: FeedUploadError['severity'], message: string, sample?: string) => {
    const e = errors.get(code) || { code, severity, message, count: 0, samples: [] }; e.count++; if (sample && e.samples.length < 5 && !e.samples.includes(sample)) e.samples.push(sample); errors.set(code, e);
  };
  const upload: FeedUpload = { id: uid('up'), feedId: feed.id, catalogId: feed.catalogId, at, mode: feed.kind === 'supplementary' ? 'update' : input.mode, trigger: input.trigger,
    fileName: input.fileName, rows: 0, created: 0, updated: 0, deleted: 0, skipped: 0, published: 0, errors: [], by: input.by };
  const done = (changed: string[], removed: string[] = []) => { upload.errors = [...errors.values()]; return { upload, changed, removed }; };

  let rows: string[][];
  try { rows = parseFeed(input.content, feed.format); } catch (e) { flag('PARSE_FAILED', 'fatal', e instanceof Error ? e.message : 'The file could not be read.'); return done([]); }
  const [header = [], ...body] = rows; upload.rows = body.length;
  const mapping = guessMapping(header);
  if (!mapping.includes('sku')) { flag('MISSING_ID', 'fatal', 'The file has no id column, so no row could be matched. Nothing changed.'); return done([]); }
  header.forEach((h, i) => { if (!mapping[i] && !isKnownColumn(h)) flag('UNKNOWN_COLUMN', 'warning', 'Columns that are not Meta fields were ignored.', h); });

  const catalog = db.catalogs.find((c) => c.id === feed.catalogId)!;
  const active = (sku: string) => db.products.find((p) => p.catalogId === feed.catalogId && !p.archived && p.sku.toLowerCase() === sku.toLowerCase());
  const seen = new Set<string>(); const changed: string[] = []; const removed: string[] = []; const now = at;

  for (const row of body) {
    const patch = rowToPatch(row, mapping); const sku = (patch.sku || '').trim(); delete patch.sku;
    if (!sku) { upload.skipped++; flag('MISSING_ID', 'error', 'Rows without an id were not ingested.'); continue; }
    if (seen.has(sku.toLowerCase())) { upload.skipped++; flag('DUPLICATE_ID_IN_FILE', 'error', 'Ids that appear more than once: only the first row was used.', sku); continue; }
    seen.add(sku.toLowerCase());
    if (patch.inventory !== undefined && patch.inventory !== null && Number.isNaN(patch.inventory)) { delete patch.inventory; flag('INVALID_VALUE', 'error', 'quantity_to_sell_on_facebook is not a whole number: the old count was kept.', sku); }
    if (patch.gender !== undefined && patch.gender && !['female', 'male', 'unisex'].includes(patch.gender)) { delete patch.gender; flag('INVALID_VALUE', 'error', 'gender is not female, male or unisex: the old value was kept.', sku); }
    const p = active(sku);
    if (feed.kind === 'supplementary') {
      if (!p) { upload.skipped++; flag('SUPPLEMENTARY_UNKNOWN_ID', 'error', 'Supplementary rows for ids no primary feed has were skipped.', sku); continue; }
      if (apply(p, patch, now)) { upload.updated++; changed.push(p.id); }
      continue;
    }
    if (p && p.feedId && p.feedId !== feed.id) { upload.skipped++; flag('ID_IN_OTHER_FEED', 'error', `Ids that belong to another feed were skipped (an id can only be in one feed).`, sku); continue; }
    if (p) { const claimed = !p.feedId; p.feedId = feed.id; if (apply(p, patch, now) || claimed) { upload.updated++; changed.push(p.id); } continue; }
    const d = { ...emptyDraft(catalog.currency), ...patch, sku };
    const np: Product = { ...d, id: uid('prd'), catalogId: feed.catalogId, archived: false, source: 'file', feedId: feed.id, metaErrors: [], publish: 'not_published', review: null, reviewReason: null,
      error: null, firstPublishedAt: null, updatedAt: now };
    db.products.push(np); upload.created++; changed.push(np.id);
  }

  if (upload.mode === 'replace') for (const p of db.products.filter((x) => x.feedId === feed.id && !x.archived && !seen.has(x.sku.toLowerCase()))) {
    p.archived = true; p.updatedAt = now; if (p.firstPublishedAt && p.publish !== 'deleted') { p.publish = 'delete_pending'; removed.push(p.id); } upload.deleted++;
  }

  const checked = checkCatalog(db.products.filter((p) => p.catalogId === feed.catalogId), catalog.currency);
  const blocked = checked.filter((x) => changed.includes(x.product.id) && x.quality === 'invalid');
  for (const x of blocked) flag('QUALITY_BLOCKED', 'warning', 'Ingested items with blocking quality issues: they are not published until fixed.', x.product.sku);
  return done(changed, removed);
}

/** Apply a row's fields to a product. True when something changed (a published product then needs a sync). */
function apply(p: Product, patch: Partial<Draft>, now: string): boolean {
  const before = JSON.stringify(p);
  for (const k of FIELDS) if (patch[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = patch[k];
  if (patch.attributes) for (const a of patch.attributes) { const cur = p.attributes.find((x) => x.key === a.key); if (cur) cur.value = a.value; else p.attributes.push({ ...a }); }
  if (before === JSON.stringify(p)) return false;
  p.updatedAt = now; if (p.publish === 'published') p.publish = 'out_of_sync';
  if (p.publish === 'failed' && !p.error?.transient) { p.publish = p.firstPublishedAt ? 'out_of_sync' : 'not_published'; p.error = null; }
  return true;
}
