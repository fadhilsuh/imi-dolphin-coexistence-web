// The commerce store. Catalog and product drafts are kept per network (tenant isolation, FR-OPS-07) in this browser's localStorage.
// What reaches Meta is real: publishing, sync, retry, stock updates and deletes go through the service's Catalog Batch API endpoint
// (POST …/commerce/meta-catalogs/:id/items-batch, lib/coex/commerce.js), and sync reads Meta's review status back. Messaging,
// checkout and feed schedules here are still the in-browser concept.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { api, ApiError } from '../api/client';
import { displayName, useMe } from '../auth/session';
import { checkCatalog, qualityOf, checkProduct, skuCountsOf } from './quality';
import { igLink, pickPartner, sendChecks } from './rules';
import type { Draft } from './csv';
import { ingestFeed, nextRun, type RunInput } from './feeds';
import type { Attribute, Catalog, Channel, CheckoutSession, CheckoutStatus, CommerceDb, Conversation, FeedMode, MessageKind, Product, ProductFeed, ProductMessage, Source } from './types';
import { CHANNEL_LABEL, SOURCE_LABEL } from './types';

const KEY = (networkId: string) => `3d-commerce:v1:${networkId}`;
const cache = new Map<string, CommerceDb>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const now = () => new Date().toISOString();
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
export const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms));

export class CommerceError extends Error { constructor(public code: string, message: string) { super(message); } }

/** Bump when the saved data's shape changes. Version 3: no sample data; only catalogs that came from Meta. */
export const DATA_VERSION = 3;
/** A real Meta catalog ID (15–16 digits). The old sample data and the simulated publish used 11-digit made-up ones. */
const REAL_META_ID = /^\d{13,}$/;
/** Nothing yet. The service's own Meta access is used (no simulated business, accounts or token). */
export function emptyDb(): CommerceDb {
  return {
    version: DATA_VERSION, catalogs: [], products: [], conversations: [], messages: [], partners: [], rules: [], sessions: [],
    syncRuns: [], audit: [], apiErrors: [], feeds: [], uploads: [], batches: [],
    connection: { status: 'connected', business: null, tokenExpiresAt: null, connectedAt: null, connectedBy: null, webhook: 'ok', mbeEligible: false,
      assets: { whatsapp: null, messenger: null, instagram: null }, instagram: null },
  };
}
/** Saved data from before version 3: keep the catalogs that came from Meta with their own products, feeds and logs; drop the rest. */
export function keepMetaOnly(old: Partial<CommerceDb>): CommerceDb {
  const catalogs = (old.catalogs || []).filter((c) => !!c.metaCatalogId && REAL_META_ID.test(c.metaCatalogId));
  const ids = new Set(catalogs.map((c) => c.id)); const own = <T extends { catalogId: string }>(xs: T[] | undefined) => (xs || []).filter((x) => ids.has(x.catalogId));
  return { ...emptyDb(), catalogs, products: own(old.products), syncRuns: own(old.syncRuns), feeds: own(old.feeds), uploads: own(old.uploads), batches: own(old.batches) };
}

function load(networkId: string): CommerceDb {
  const hit = cache.get(networkId); if (hit) return hit;
  let db: CommerceDb | null = null;
  try { const raw = localStorage.getItem(KEY(networkId)); if (raw) db = JSON.parse(raw); } catch { db = null; }
  if (!db) db = emptyDb();
  else if (db.version !== DATA_VERSION) { db = keepMetaOnly(db); try { localStorage.setItem(KEY(networkId), JSON.stringify(db)); } catch { /* memory only */ } }
  const t = Date.now(); for (const c of db.conversations) if (c.ageMs !== undefined) c.lastInboundAt = new Date(t - c.ageMs).toISOString();
  db = advance(db); cache.set(networkId, db); return db;
}
function save(networkId: string, db: CommerceDb) { cache.set(networkId, db); try { localStorage.setItem(KEY(networkId), JSON.stringify(db)); } catch { /* private window: memory only */ } emit(); }
function mutate<T>(networkId: string, fn: (db: CommerceDb) => T): T { const next = structuredClone(load(networkId)); const out = fn(next); save(networkId, advance(next)); return out; }

/** Apply simulated Meta delivery webhooks whose time has come (FR-MSG-05) and run feed schedules that are due. Returns the same
 *  object when nothing changed. */
function advance(db: CommerceDb, t = Date.now()): CommerceDb {
  const dueFeed = (f: ProductFeed) => (f.nextReplaceAt && Date.parse(f.nextReplaceAt) <= t) || (f.nextUpdateAt && Date.parse(f.nextUpdateAt) <= t);
  if (!db.messages.some((m) => m.plan?.some((p) => Date.parse(p.at) <= t)) && !db.feeds.some(dueFeed)) return db;
  const next = structuredClone(db);
  for (const f of next.feeds.filter(dueFeed)) {
    // A replace that is due covers the update due at the same time.
    const mode: FeedMode = f.nextReplaceAt && Date.parse(f.nextReplaceAt) <= t ? 'replace' : 'update';
    runFeedInto(next, f, { mode, trigger: 'schedule', content: f.content, fileName: f.url, by: 'Schedule' }); // changes wait for the next publish
    if (f.replace) f.nextReplaceAt = new Date(nextRun(f.replace, t)).toISOString();
    if (f.update) f.nextUpdateAt = new Date(nextRun(f.update, t)).toISOString();
  }
  for (const m of next.messages) {
    if (!m.plan) continue;
    const due = m.plan.filter((p) => Date.parse(p.at) <= t); m.plan = m.plan.filter((p) => Date.parse(p.at) > t);
    for (const p of due) {
      m.status = p.status; m.events.push({ at: p.at, status: p.status, source: 'meta', ...(p.error ? { note: `${p.error.code}: ${p.error.message}` } : {}) });
      if (p.error) { m.error = p.error; next.apiErrors.unshift({ id: uid('ae'), at: p.at, area: 'messaging', code: p.error.code, message: p.error.message, transient: p.error.transient }); }
    }
    if (!m.plan.length) delete m.plan;
  }
  return next;
}
setInterval(() => { for (const [id, db] of cache) { const n = advance(db); if (n !== db) save(id, n); } }, 1000);

const audit = (db: CommerceDb, actor: string, action: string, detail: string) => db.audit.unshift({ id: uid('au'), at: now(), actor, action, detail });

/** The commerce data of the current network and every action on it, bound to the signed-in person (audit actor). */
export function useCommerce(networkId: string) {
  const { me } = useMe(); const actor = displayName(me).split('@')[0];
  const db = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => load(networkId));
  const actions = useMemo(() => makeActions(networkId, actor), [networkId, actor]);
  return { db, ...actions, actor };
}

/** Re-render every `ms` so window countdowns and relative times stay current. */
export function useNow(ms = 30_000) {
  const sub = useCallback((l: () => void) => { const t = setInterval(l, ms); return () => clearInterval(t); }, [ms]);
  const snap = useCallback(() => Math.floor(Date.now() / ms), [ms]);
  useSyncExternalStore(sub, snap); return Date.now();
}
export function useScrollTop() { useEffect(() => { window.scrollTo(0, 0); }, []); }

type ProductInput = Omit<Product, 'id' | 'catalogId' | 'archived' | 'source' | 'feedId' | 'metaErrors' | 'publish' | 'review' | 'reviewReason' | 'error' | 'firstPublishedAt' | 'updatedAt'>;
export type FeedInput = Pick<ProductFeed, 'name' | 'kind' | 'format' | 'url' | 'replace' | 'update' | 'autoPublish'>;

/** What one product sends to the service's items-batch endpoint (the service builds Meta's items_batch data from it). */
const itemOf = (p: Product, c: Catalog) => ({ sku: p.sku, title: p.title, description: p.description, price: p.price, currency: p.currency || c.currency, availability: p.availability,
  condition: p.condition, link: p.link, imageUrl: p.imageUrl, brand: p.brand, gtin: p.gtin, mpn: p.mpn, category: p.category, itemGroupId: p.itemGroupId, size: p.size,
  color: p.color, gender: p.gender, inventory: p.inventory });
/** On Meta (or on its way): a stock change goes to Meta for these; the others change in 3Dolphins only. */
const onMeta = (p: Product) => !!p.firstPublishedAt && !['not_published', 'deleted', 'delete_pending'].includes(p.publish) && !(p.publish === 'failed' && !p.error?.transient);

/**
 * Apply the service's batch result to the products (by SKU in this catalog). ok → published (or deleted); failed → Meta's message;
 * not known yet → 'publishing', and the batch is kept so the next sync reads its result. Returns the counts.
 */
function applyBatch(db: CommerceDb, c: Catalog, r: BatchResult, actor: string) {
  const bySku = (sku: string, archived: boolean) => db.products.find((x) => x.catalogId === c.id && x.sku === sku && x.archived === archived);
  let ok = 0, failed = 0, deleted = 0, pending = 0, stock = 0; const failures: { sku: string; message: string }[] = []; const waiting: string[] = [];
  for (const x of r.results) {
    const p = bySku(x.sku, x.method === 'delete'); if (!p) continue;
    if (x.method === 'delete') {
      if (x.ok === true) { p.publish = 'deleted'; p.error = null; deleted++; }
      else if (x.ok === false) { p.error = { code: 'meta', message: x.message || 'Meta did not delete it.', transient: !!x.transient }; failed++; failures.push({ sku: p.sku, message: p.error.message }); }
      else { pending++; waiting.push(p.sku); }
      continue;
    }
    if (x.method === 'stock') {
      if (x.ok === true) stock++;
      else if (x.ok === false) { failed++; failures.push({ sku: p.sku, message: x.message || 'Meta did not take the stock change.' }); }
      else { pending++; waiting.push(p.sku); }
      continue;
    }
    if (x.ok === true) {
      const first = !p.firstPublishedAt; p.publish = 'published'; p.error = null; p.firstPublishedAt ||= now(); p.metaErrors = [];
      if (first || p.review === 'rejected') { p.review = 'pending'; p.reviewReason = null; } ok++;
    } else if (x.ok === false) {
      p.publish = 'failed'; p.error = { code: 'meta', message: x.message || 'Meta did not accept this item.', transient: !!x.transient }; failed++; failures.push({ sku: p.sku, message: p.error.message });
      db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'catalog', code: 'items_batch', message: `${p.sku}: ${p.error.message}`, transient: p.error.transient });
    } else { p.publish = 'publishing'; pending++; waiting.push(p.sku); }
  }
  // Checks the service ran that the console's quality gate let through (rare): the product says why.
  for (const b of r.blocked) { const p = bySku(b.sku, false); if (p && p.publish !== 'published') { p.publish = 'failed'; p.error = { code: 'blocked', message: b.reasons.join(' · '), transient: false }; } }
  if (r.handle) db.batches.unshift({ id: uid('bt'), catalogId: c.id, at: now(), handle: r.handle, fields: [], requests: r.results.length, ok: ok + deleted + stock,
    errors: failures.map((f) => ({ retailerId: f.sku, message: f.message })), by: actor, ...(waiting.length ? { pending: waiting } : {}) });
  c.lastSyncAt = now();
  return { ok, failed, deleted, pending, stock, failures, warnings: r.warnings.length };
}
const BUSY = (e: unknown) => e instanceof ApiError && (e.status === 503 || e.status === 0);
const sendFailure = (e: unknown) => new CommerceError(BUSY(e) ? 'meta_busy' : 'meta_error', e instanceof ApiError && e.message && e.code !== 'internal' && e.code !== 'network' ? e.message : 'Meta could not be reached. Try again in a moment.');

/** Run one feed upload (scheduled, fetched now, or a file) and, if the feed says so, publish what changed. */
function runFeedInto(db: CommerceDb, f: ProductFeed, input: RunInput) {
  const c = db.catalogs.find((x) => x.id === f.catalogId)!;
  const { upload, changed, removed } = ingestFeed(db, f, input);
  // Publishing goes to Meta through the service, so it happens after the upload (runFeed); a scheduled run leaves the changes for the
  // next publish or sync.
  db.uploads.unshift(upload); db.uploads = db.uploads.slice(0, 200);
  const errs = upload.errors.filter((e) => e.severity !== 'warning').reduce((n, e) => n + e.count, 0);
  db.syncRuns.unshift({ id: uid('sr'), catalogId: f.catalogId, at: upload.at, kind: 'feed', ok: upload.created + upload.updated + upload.deleted, failed: upload.skipped, retried: 0,
    detail: `${f.name} (${upload.mode}${upload.trigger === 'schedule' ? ', scheduled' : ''}): ${upload.created} added · ${upload.updated} updated · ${upload.deleted} deleted${upload.published ? ` · ${upload.published} sent to Meta` : ''}${errs ? ` · ${errs} errors` : ''}`, by: input.by });
  return { upload, c, changed, removed };
}

function makeActions(networkId: string, actor: string) {
  const m = <T,>(fn: (db: CommerceDb) => T) => mutate(networkId, fn);
  const catalogOf = (db: CommerceDb, id: string) => { const c = db.catalogs.find((x) => x.id === id); if (!c) throw new CommerceError('not_found', 'Catalog not found'); return c; };
  const metaIdOf = (c: Catalog) => { if (!c.metaCatalogId) throw new CommerceError('no_meta_catalog', 'This catalog has no Meta catalog yet. Create it again from New catalog.'); return c.metaCatalogId; };

  /**
   * Send products to Meta through the service (items_batch) and apply the result: `ids` (or every product waiting to go when null),
   * plus archived products waiting to be deleted. Invalid products are blocked here and never sent.
   */
  async function publishNow(catalogId: string, ids: string[] | null, kind: 'publish' | 'retry' | 'feed' = 'publish') {
    const db0 = load(networkId); const c0 = catalogOf(db0, catalogId); const metaId = metaIdOf(c0);
    if (db0.connection.status !== 'connected') throw new CommerceError('not_connected', 'Connect Meta before publishing.');
    const checked = checkCatalog(db0.products.filter((p) => p.catalogId === catalogId), c0.currency);
    const scope = checked.filter((x) => !x.product.archived && (ids ? ids.includes(x.product.id) : ['not_published', 'failed', 'out_of_sync', 'publishing'].includes(x.product.publish)));
    const blocked = scope.filter((x) => x.quality === 'invalid').map((x) => ({ sku: x.product.sku, reasons: x.issues.filter((i) => i.blocking).map((i) => i.text) }));
    const send = scope.filter((x) => x.quality !== 'invalid').map((x) => x.product);
    const gone = db0.products.filter((p) => p.catalogId === catalogId && p.publish === 'delete_pending' && (!ids || ids.includes(p.id)));
    const empty = { ok: 0, failed: 0, deleted: 0, pending: 0, stock: 0, failures: [] as { sku: string; message: string }[], warnings: 0 };
    let r: BatchResult | null = null;
    if (send.length || gone.length) {
      try { r = await sendItemsBatch(networkId, metaId, { items: send.map((p) => itemOf(p, c0)), deletes: gone.map((p) => p.sku) }); }
      catch (e) { throw sendFailure(e); }
    }
    return m((db) => {
      const c = catalogOf(db, catalogId);
      const n = r ? applyBatch(db, c, r, actor) : empty;
      const detail = `${n.ok} published${n.failed ? ` · ${n.failed} failed` : ''}${n.pending ? ` · ${n.pending} still processing on Meta` : ''}${blocked.length ? ` · ${blocked.length} blocked by quality` : ''}${n.deleted ? ` · ${n.deleted} deleted on Meta` : ''}${n.warnings ? ` · ${n.warnings} Meta warnings` : ''}`;
      if (kind !== 'feed') {
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind, ok: n.ok + n.deleted, failed: n.failed, retried: kind === 'retry' ? 1 : 0, detail, by: actor });
        audit(db, actor, kind === 'retry' ? 'Retried product' : 'Published products', `${c.name} · ${detail}`);
      }
      return { ...n, retried: 0, blocked };
    });
  }

  return {
    // ---- Catalogs (FR-CAT-01, -06) --------------------------------------------------------------------------------------------
    async createCatalog(input: { name: string; currency: string; source: Source; metaCatalogId?: string; metaCatalogName?: string; items?: MetaProduct[] }) {
      await wait(600);
      return m((db) => {
        if (db.catalogs.some((c) => c.status === 'active' && c.name.trim().toLowerCase() === input.name.trim().toLowerCase())) throw new CommerceError('name_taken', 'A catalog with this name already exists.');
        const c: Catalog = { id: uid('cat'), name: input.name.trim(), currency: input.currency, status: 'active', source: input.source, metaCatalogId: input.metaCatalogId || null,
          metaCatalogName: input.metaCatalogName || null, createdAt: now(), lastSyncAt: input.items ? now() : null };
        db.catalogs.push(c);
        if (input.items) pullInto(db, c, input.items, actor); // an empty Meta catalog still logs a pull
        audit(db, actor, 'Created catalog', `${c.name} · ${SOURCE_LABEL[c.source]}`);
        return c;
      });
    },
    /** The name in 3Dolphins only; the Meta catalog keeps its own name. */
    async renameCatalog(id: string, name: string) {
      const clean = name.trim();
      if (!clean) throw new CommerceError('name_required', 'Give the catalog a name.');
      if (clean.length > 80) throw new CommerceError('name_too_long', 'Use at most 80 characters.');
      await wait(300);
      m((db) => { const c = catalogOf(db, id); if (c.name === clean) return;
        if (db.catalogs.some((x) => x.id !== id && x.status === 'active' && x.name.trim().toLowerCase() === clean.toLowerCase())) throw new CommerceError('name_taken', 'A catalog with this name already exists.');
        audit(db, actor, 'Renamed catalog', `${c.name} → ${clean}`); c.name = clean; });
    },
    async archiveCatalog(id: string) {
      await wait(400);
      m((db) => { const c = catalogOf(db, id);
        for (const ch of Object.keys(db.connection.assets) as Channel[]) if (db.connection.assets[ch]?.catalogId === id) throw new CommerceError('linked', `Unlink it from ${CHANNEL_LABEL[ch]} first.`);
        c.status = 'archived'; audit(db, actor, 'Archived catalog', c.name); });
    },
    async changeSource(id: string, source: Source) { await wait(400); m((db) => { const c = catalogOf(db, id); audit(db, actor, 'Changed catalog source', `${c.name}: ${SOURCE_LABEL[c.source]} → ${SOURCE_LABEL[source]}`); c.source = source; }); },

    // ---- Products (FR-PROD-01 to -03) -----------------------------------------------------------------------------------------
    async saveProduct(catalogId: string, input: ProductInput, id?: string) {
      await wait(400);
      return m((db) => {
        const c = catalogOf(db, catalogId);
        const others = db.products.filter((p) => p.catalogId === catalogId && p.id !== id && !p.archived);
        if (others.some((p) => p.sku.trim().toLowerCase() === input.sku.trim().toLowerCase())) throw new CommerceError('sku_taken', 'Another product in this catalog already uses this SKU.');
        if (id) {
          const p = db.products.find((x) => x.id === id)!;
          if (p.firstPublishedAt && p.sku !== input.sku) throw new CommerceError('sku_locked', 'The SKU cannot change after the product was first published.');
          Object.assign(p, input, { updatedAt: now() });
          if (p.publish === 'published') p.publish = 'out_of_sync';
          if (p.publish === 'failed' && !p.error?.transient) { p.publish = p.firstPublishedAt ? 'out_of_sync' : 'not_published'; p.error = null; }
          audit(db, actor, 'Edited product', `${c.name} · ${p.sku}`); return p;
        }
        const p: Product = { ...input, id: uid('prd'), catalogId, archived: false, source: 'manual', feedId: null, metaErrors: [], publish: 'not_published', review: null, reviewReason: null, error: null, firstPublishedAt: null, updatedAt: now() };
        db.products.push(p); audit(db, actor, 'Added product', `${c.name} · ${p.sku}`); return p;
      });
    },
    async archiveProducts(ids: string[]) {
      await wait(400);
      m((db) => { for (const p of db.products.filter((x) => ids.includes(x.id))) { p.archived = true; p.updatedAt = now(); if (p.firstPublishedAt && p.publish !== 'deleted') p.publish = 'delete_pending'; }
        audit(db, actor, 'Archived products', `${ids.length} ${ids.length === 1 ? 'product' : 'products'}`); });
    },
    async restoreProduct(id: string) {
      await wait(300);
      m((db) => { const p = db.products.find((x) => x.id === id)!;
        if (db.products.some((x) => x.catalogId === p.catalogId && x.id !== id && !x.archived && x.sku.toLowerCase() === p.sku.toLowerCase())) throw new CommerceError('sku_taken', 'An active product already uses this SKU.');
        p.archived = false; p.publish = p.firstPublishedAt ? 'out_of_sync' : 'not_published'; p.updatedAt = now(); audit(db, actor, 'Restored product', p.sku); });
    },
    async bulkEdit(ids: string[], patch: { availability?: string; price?: string }) {
      await wait(500);
      m((db) => { for (const p of db.products.filter((x) => ids.includes(x.id))) { Object.assign(p, patch); p.updatedAt = now(); if (p.publish === 'published') p.publish = 'out_of_sync'; }
        audit(db, actor, 'Bulk edited products', `${ids.length} products · ${Object.entries(patch).map(([k, v]) => `${k} = ${v}`).join(', ')}`); });
    },
    /** CSV import (FR-CAT-03): upsert by SKU. Rows that would change the SKU of a published product cannot happen (SKU is the key). */
    async importDrafts(catalogId: string, drafts: Draft[], fileName: string) {
      await wait(900);
      return m((db) => {
        const c = catalogOf(db, catalogId); let created = 0, updated = 0;
        const seen = new Set<string>(); const skipped: { row: number; sku: string; reason: string }[] = [];
        drafts.forEach((d, i) => {
          const key = d.sku.trim().toLowerCase();
          if (!key) { skipped.push({ row: i + 2, sku: '', reason: 'SKU is missing' }); return; }
          if (seen.has(key)) { skipped.push({ row: i + 2, sku: d.sku, reason: 'SKU appears more than once in the file' }); return; }
          seen.add(key);
          const p = db.products.find((x) => x.catalogId === catalogId && !x.archived && x.sku.toLowerCase() === key);
          const fields = { ...d, currency: d.currency || c.currency };
          if (p) { Object.assign(p, fields, { updatedAt: now() }); if (p.publish === 'published') p.publish = 'out_of_sync'; updated++; }
          else { db.products.push({ ...fields, id: uid('prd'), catalogId, archived: false, source: 'file', feedId: null, metaErrors: [], publish: 'not_published', review: null, reviewReason: null, error: null, firstPublishedAt: null, updatedAt: now() }); created++; }
        });
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'import', ok: created + updated, failed: skipped.length, retried: 0, detail: `${fileName}: ${created} added · ${updated} updated · ${skipped.length} skipped`, by: actor });
        audit(db, actor, 'Imported file', `${c.name} · ${fileName} · ${drafts.length} rows`);
        return { created, updated, skipped };
      });
    },

    // ---- Publishing and sync (FR-PUB-01, -02, FR-SYNC-01, -02) ---------------------------------------------------------------
    /** Publish selected (or all eligible) products. Only Valid / Warning products go; the rest come back as blocked. */
    async publish(catalogId: string, ids: string[] | null) { return publishNow(catalogId, ids); },
    /**
     * Manual sync (FR-SYNC-01): read the result of batches Meta was still running, push changed products and delete archived ones, then
     * read Meta's review status (FR-SYNC-02).
     */
    async sync(catalogId: string) {
      const db0 = load(networkId); const c0 = catalogOf(db0, catalogId); const metaId = metaIdOf(c0);
      if (db0.connection.status !== 'connected') throw new CommerceError('not_connected', 'Re-authorize Meta before syncing.');
      // 1. Batches still running at the last publish: their result now.
      for (const b of db0.batches.filter((x) => x.catalogId === catalogId && x.pending?.length)) {
        let r: BatchResult; try { r = await readBatch(networkId, metaId, b.handle, b.pending!); } catch { continue; }
        m((db) => { const c = catalogOf(db, catalogId); const kept = db.batches.find((x) => x.id === b.id); if (kept) delete kept.pending;
          if (r.state !== 'processing') applyBatch(db, c, { ...r, handle: null, blocked: [], warnings: [] }, actor); });
      }
      // 2. Changes and deletes.
      const waiting = load(networkId).products.filter((p) => p.catalogId === catalogId && ['out_of_sync', 'publishing', 'delete_pending'].includes(p.publish));
      const sent = waiting.length ? await publishNow(catalogId, waiting.filter((p) => !p.archived).map((p) => p.id), 'feed') : null;
      // 3. Meta's review status of what is published.
      let items: MetaProduct[] = [];
      try { items = (await listMetaProducts(networkId, metaId)).rows; } catch (e) { throw metaFailure(e); }
      const review = new Map(items.map((x) => [x.sku, x.reviewStatus || null]));
      return m((db) => {
        const c = catalogOf(db, catalogId); let reviewed = 0;
        for (const p of db.products.filter((x) => x.catalogId === catalogId && x.publish === 'published' && review.has(x.sku))) {
          const s0 = review.get(p.sku); const next = s0 === 'approved' ? 'approved' : s0 === 'rejected' ? 'rejected' : s0 ? 'pending' : p.review;
          if (next !== p.review) { p.review = next; p.reviewReason = next === 'rejected' ? 'Rejected by Meta. See Commerce Manager for the reason.' : null; reviewed++; }
        }
        c.lastSyncAt = now();
        const updated = sent?.ok || 0; const deleted = sent?.deleted || 0;
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'sync', ok: updated + deleted, failed: sent?.failed || 0, retried: 0,
          detail: `${updated} updated · ${deleted} deleted on Meta${sent?.failed ? ` · ${sent.failed} failed` : ''}${sent?.pending ? ` · ${sent.pending} still processing` : ''} · ${reviewed} review results`, by: actor });
        audit(db, actor, 'Synced catalog', `${c.name} · ${updated} updated, ${deleted} deleted`);
        return { updated, deleted, reviewed };
      });
    },
    /** Retry a failed publish (FR-PUB-02): transient errors only; a permanent one must be fixed first (rule 7.2). */
    async retryProduct(id: string) {
      const p = load(networkId).products.find((x) => x.id === id);
      if (!p) throw new CommerceError('not_found', 'Product not found');
      if (p.error && !p.error.transient) throw new CommerceError('permanent', `Fix it first: ${p.error.message}`);
      const r = await publishNow(p.catalogId, [id], 'retry');
      return r.ok > 0;
    },
    /** Catalog API source (FR-CAT-05): pull items from the linked Meta catalog. */
    async pull(catalogId: string) {
      const metaId = catalogOf(load(networkId), catalogId).metaCatalogId;
      if (!metaId) throw new CommerceError('no_meta_catalog', 'This catalog is not linked to a Meta catalog.');
      let items: MetaProduct[];
      try { items = (await listMetaProducts(networkId, metaId)).rows; } catch (e) { throw metaFailure(e); }
      return m((db) => { const c = catalogOf(db, catalogId); const n = pullInto(db, c, items, actor); c.lastSyncAt = now(); return n; });
    },

    // ---- Product feeds (Meta Catalog overview: replace / update schedules, upload sessions) ----------------------------------
    async saveFeed(catalogId: string, input: FeedInput, id?: string) {
      await wait(400);
      return m((db) => {
        const c = catalogOf(db, catalogId);
        if (!input.name.trim()) throw new CommerceError('name', 'Give the feed a name.');
        if (!/^https?:\/\/\S+$/.test(input.url.trim())) throw new CommerceError('url', 'Enter the address 3Dolphins fetches the file from (https://…).');
        if (db.feeds.some((f) => f.catalogId === catalogId && f.id !== id && f.name.trim().toLowerCase() === input.name.trim().toLowerCase())) throw new CommerceError('name_taken', 'This catalog already has a feed with that name.');
        const replace = input.kind === 'supplementary' ? null : input.replace; const t = Date.now();
        const sched = { replace, update: input.update, nextReplaceAt: replace ? new Date(nextRun(replace, t)).toISOString() : null, nextUpdateAt: input.update ? new Date(nextRun(input.update, t)).toISOString() : null };
        if (id) { const f = db.feeds.find((x) => x.id === id)!; Object.assign(f, input, sched, { name: input.name.trim(), url: input.url.trim() }); audit(db, actor, 'Changed product feed', `${c.name} · ${f.name}`); return f; }
        const f: ProductFeed = { id: uid('feed'), catalogId, ...input, ...sched, name: input.name.trim(), url: input.url.trim(), content: sampleFeedFor(db, c, input.format, input.kind), createdAt: now() };
        db.feeds.push(f); audit(db, actor, 'Added product feed', `${c.name} · ${f.name} · ${f.kind}`); return f;
      });
    },
    async deleteFeed(id: string) {
      await wait(400);
      m((db) => { const f = db.feeds.find((x) => x.id === id)!;
        // Items stay in the catalog without a feed (Meta keeps them too until another feed or a manual delete removes them).
        for (const p of db.products.filter((x) => x.feedId === id)) p.feedId = null;
        db.feeds = db.feeds.filter((x) => x.id !== id); audit(db, actor, 'Deleted product feed', f.name); });
    },
    /** Fetch the feed now, or upload a file into it by hand (manual upload). */
    async runFeed(id: string, mode: FeedMode, file?: { name: string; text: string }) {
      await wait(300);
      const run = m((db) => {
        const f = db.feeds.find((x) => x.id === id); if (!f) throw new CommerceError('not_found', 'Feed not found');
        if (file) f.content = file.text;
        const run = runFeedInto(db, f, { mode, trigger: file ? 'file' : 'manual', content: f.content, fileName: file?.name || f.url, by: actor });
        audit(db, actor, file ? 'Uploaded feed file' : 'Fetched product feed', `${f.name} · ${run.upload.mode} · ${run.upload.created} added, ${run.upload.updated} updated, ${run.upload.deleted} deleted`);
        return { ...run, autoPublish: f.autoPublish, catalogId: f.catalogId };
      });
      // "Publish changes": what the upload changed goes to Meta now (the service is the quality gate's second check).
      if (run.autoPublish && (run.changed.length || run.removed.length) && load(networkId).connection.status === 'connected') {
        try { const r = await publishNow(run.catalogId, [...run.changed, ...run.removed], 'feed');
          m((db) => { const u = db.uploads.find((x) => x.id === run.upload.id); if (u) u.published = r.ok + r.deleted; run.upload.published = r.ok + r.deleted; }); }
        catch { /* the changes stay waiting; the next publish or sync sends them */ }
      }
      return run.upload;
    },
    /** Near-real-time stock update with items_batch (Batch API): only inventory and availability change, so no full sync is needed.
     *  Products not on Meta are updated in 3Dolphins only. */
    async updateInventory(catalogId: string, items: { id: string; inventory: number }[]) {
      const db0 = load(networkId); const c0 = catalogOf(db0, catalogId);
      if (db0.connection.status !== 'connected') throw new CommerceError('not_connected', 'Re-authorize Meta before sending stock updates.');
      if (items.some((i) => !Number.isInteger(i.inventory) || i.inventory < 0)) throw new CommerceError('invalid', 'Stock must be a whole number of 0 or more.');
      // In 3Dolphins first: stock 0 → out of stock, above 0 → back in stock.
      const changed = m((db) => {
        const out: Product[] = [];
        for (const i of items) {
          const p = db.products.find((x) => x.id === i.id && x.catalogId === catalogId); if (!p) continue;
          p.inventory = i.inventory; p.updatedAt = now();
          if (i.inventory === 0 && p.availability === 'in stock') p.availability = 'out of stock';
          else if (i.inventory > 0 && p.availability === 'out of stock') p.availability = 'in stock';
          out.push(structuredClone(p));
        }
        return out;
      });
      const toMeta = changed.filter(onMeta); const local = changed.length - toMeta.length;
      let r: BatchResult | null = null;
      if (toMeta.length) {
        const metaId = metaIdOf(c0);
        try { r = await sendItemsBatch(networkId, metaId, { stock: toMeta.map((p) => ({ sku: p.sku, inventory: p.inventory, availability: p.availability })) }); }
        catch (e) { throw sendFailure(e); }
      }
      return m((db) => {
        const c = catalogOf(db, catalogId);
        const n = r ? applyBatch(db, c, r, actor) : { stock: 0, failures: [] as { sku: string; message: string }[], pending: 0 };
        const errors = n.failures.map((f) => ({ retailerId: f.sku, message: f.message }));
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'batch', ok: n.stock, failed: errors.length, retried: 0,
          detail: `Stock update: ${n.stock} sent to Meta with items_batch${n.pending ? ` · ${n.pending} still processing` : ''}${local ? ` · ${local} kept in 3Dolphins only (not on Meta)` : ''}${errors.length ? ` · ${errors.length} refused by Meta` : ''}`, by: actor });
        audit(db, actor, 'Updated stock', `${c.name} · ${items.length} ${items.length === 1 ? 'product' : 'products'}`);
        return { sent: n.stock, local, errors };
      });
    },

    // ---- Meta connection (FR-INT-01 to -03) -----------------------------------------------------------------------------------
    async connect(business: { id: string; name: string }) {
      await wait(900);
      m((db) => { db.connection = { ...db.connection, status: 'connected', business, tokenExpiresAt: new Date(Date.now() + 60 * 86400000).toISOString(), connectedAt: now(), connectedBy: actor, webhook: 'ok' };
        audit(db, actor, db.connection.business ? 'Re-authorized Meta' : 'Connected Meta', `Business portfolio ${business.name}`); });
    },
    async disconnect() {
      await wait(500);
      m((db) => { audit(db, actor, 'Disconnected Meta', db.connection.business?.name || ''); db.connection = { ...db.connection, status: 'not_connected', tokenExpiresAt: null }; });
    },
    async linkCatalog(channel: Channel, catalogId: string | null) {
      await wait(500);
      m((db) => { const a = db.connection.assets[channel]; if (!a) throw new CommerceError('no_asset', 'Add the account first.');
        const c = catalogId ? catalogOf(db, catalogId) : null; a.catalogId = catalogId;
        audit(db, actor, catalogId ? 'Linked catalog to channel' : 'Unlinked catalog from channel', `${CHANNEL_LABEL[channel]} ${a.handle}${c ? ` → ${c.name}` : ''}`); });
    },
    async addAsset(channel: Channel) {
      await wait(500);
      m((db) => { const defaults = { whatsapp: { name: 'Prima Otomotif', handle: '+62 21 5000 1234' }, messenger: { name: 'Prima Otomotif (Page)', handle: 'facebook.com/primaotomotif' }, instagram: { name: 'prima.otomotif', handle: '@prima.otomotif' } };
        db.connection.assets[channel] = { id: String(1e9 + Math.floor(Math.random() * 1e9)), ...defaults[channel], catalogId: null }; audit(db, actor, 'Added channel account', CHANNEL_LABEL[channel]); });
    },
    async removeAsset(channel: Channel) { await wait(400); m((db) => { db.connection.assets[channel] = null; if (channel === 'instagram') db.connection.instagram = null; audit(db, actor, 'Removed channel account', CHANNEL_LABEL[channel]); }); },

    // ---- Instagram (Settings) --------------------------------------------------------------------------------------------------
    /** Stands for Instagram Login (instagram_business_basic, instagram_business_manage_messages) plus the messages webhook
     *  subscription. The concept connects a sample professional account. */
    async connectInstagram() {
      await wait(1100);
      m((db) => { const keep = db.connection.assets.instagram?.catalogId ?? null;
        db.connection.assets.instagram = { id: String(17841400000000000 + Math.floor(Math.random() * 1e9)), name: 'prima.otomotif', handle: '@prima.otomotif', catalogId: keep };
        db.connection.instagram = { accountType: 'business', followers: 18400, dms: true, products: true, connectedAt: now(), connectedBy: actor };
        audit(db, actor, 'Connected Instagram', '@prima.otomotif'); });
    },
    async disconnectInstagram() {
      await wait(500);
      m((db) => { const h = db.connection.assets.instagram?.handle || ''; db.connection.assets.instagram = null; db.connection.instagram = null; audit(db, actor, 'Disconnected Instagram', h); });
    },
    async setInstagram(patch: { dms?: boolean; products?: boolean }) {
      await wait(300);
      m((db) => { const l = igLink(db.connection); if (!l) throw new CommerceError('no_asset', 'Connect an Instagram account first.');
        db.connection.instagram = { ...l, ...patch };
        if (patch.dms !== undefined) audit(db, actor, patch.dms ? 'Turned on Instagram DMs' : 'Turned off Instagram DMs', db.connection.assets.instagram!.handle);
        if (patch.products !== undefined) audit(db, actor, patch.products ? 'Turned on Instagram product messages' : 'Turned off Instagram product messages', db.connection.assets.instagram!.handle); });
    },
    /** Concept switches: show what token expiry and a failing webhook do. */
    demo: {
      expireToken: () => m((db) => { db.connection.status = 'token_expired'; db.connection.tokenExpiresAt = new Date(Date.now() - 60_000).toISOString();
        db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'auth', code: '190', message: 'Error validating access token: the session has expired.', transient: false }); }),
      tokenSoon: () => m((db) => { db.connection.tokenExpiresAt = new Date(Date.now() + 2 * 86400000).toISOString(); }),
      webhook: (ok: boolean) => m((db) => { db.connection.webhook = ok ? 'ok' : 'failing'; }),
      mbe: (on: boolean) => m((db) => { db.connection.mbeEligible = on; }),
      reset: () => { try { localStorage.removeItem(KEY(networkId)); } catch { /* ignore */ } cache.delete(networkId); emit(); },
    },

    // ---- Product messaging (FR-MSG-01 to -05) ---------------------------------------------------------------------------------
    /** Make an inbox conversation (e.g. a Coexistence chat) known to commerce, so products can be shared into it (FR-MSG-06). */
    upsertConversation(c: Omit<Conversation, 'outcome' | 'ageMs'>) {
      const cur = load(networkId).conversations.find((x) => x.id === c.id);
      if (cur && cur.lastInboundAt === c.lastInboundAt && cur.contact === c.contact && cur.handle === c.handle) return;
      m((db) => { const x = db.conversations.find((y) => y.id === c.id); if (x) Object.assign(x, c); else db.conversations.push({ ...c, outcome: 'ok' }); });
    },
    async send(input: { conversationId: string; kind: MessageKind; productIds: string[]; header: string; body: string }) {
      await wait(700);
      return m((db) => {
        const c = db.conversations.find((x) => x.id === input.conversationId) || null;
        const asset = c ? db.connection.assets[c.channel] : null;
        const catalog = asset?.catalogId ? db.catalogs.find((x) => x.id === asset.catalogId) || null : null;
        const products = input.productIds.map((id) => db.products.find((p) => p.id === id)!).filter(Boolean);
        const failed = sendChecks({ conn: db.connection, conversation: c, kind: input.kind, products, catalog, header: input.header, body: input.body }).filter((x) => !x.ok);
        if (failed.length) throw new CommerceError('check_failed', failed[0].text); // the server checks again: no role can force a send
        const t = Date.now(); const iso = (ms: number) => new Date(t + ms).toISOString();
        const outcome = c!.outcome || 'ok';
        const plan: ProductMessage['plan'] = outcome === 'undeliverable' ? [{ at: iso(1500), status: 'failed', error: { code: '131026', message: 'Message undeliverable: the number could not receive it.', transient: false } }]
          : outcome === 'transient_once' ? [{ at: iso(1500), status: 'failed', error: { code: '130429', message: 'Rate limit hit: too many messages sent from this number.', transient: true } }]
            : [{ at: iso(1200), status: 'sent' }, { at: iso(3500), status: 'delivered' }, { at: iso(9000), status: 'read' }];
        if (outcome === 'transient_once') c!.outcome = 'ok';
        const msg: ProductMessage = { id: uid('pm'), conversationId: c!.id, channel: c!.channel, kind: input.kind, productIds: input.productIds, catalogId: catalog!.id, header: input.header.trim(), body: input.body.trim(),
          status: 'submitted', error: null, createdAt: iso(0), sentBy: actor, attempts: 1, events: [{ at: iso(0), status: 'submitted', source: '3dolphins' }], plan };
        db.messages.unshift(msg);
        audit(db, actor, 'Sent product message', `${CHANNEL_LABEL[c!.channel]} · ${c!.contact} · ${products.length || 'catalog'} ${products.length === 1 ? 'product' : 'products'}`);
        return msg;
      });
    },
    async retryMessage(id: string) {
      await wait(600);
      m((db) => {
        const msg = db.messages.find((x) => x.id === id)!;
        if (!msg.error?.transient) throw new CommerceError('permanent', 'Only temporary failures can be retried.');
        const c = db.conversations.find((x) => x.id === msg.conversationId)!;
        if (Date.now() - Date.parse(c.lastInboundAt) >= 24 * 3600_000) throw new CommerceError('window', 'The 24-hour window has closed since the first attempt.');
        const t = Date.now(); const iso = (ms: number) => new Date(t + ms).toISOString();
        msg.attempts++; msg.error = null; msg.status = 'submitted'; msg.events.push({ at: iso(0), status: 'retry', source: '3dolphins', note: `Attempt ${msg.attempts}` });
        msg.plan = [{ at: iso(1200), status: 'sent' }, { at: iso(3500), status: 'delivered' }, { at: iso(9000), status: 'read' }];
        audit(db, actor, 'Retried product message', `${c.contact} · attempt ${msg.attempts}`);
      });
    },

    // ---- Partner checkout router (FR-CHK-01 to -06) ---------------------------------------------------------------------------
    async startCheckout(input: { conversationId: string; messageId: string | null; items: { productId: string; qty: number }[]; partnerId?: string }) {
      await wait(800);
      return m((db) => {
        const c = db.conversations.find((x) => x.id === input.conversationId)!;
        const lines = input.items.filter((i) => i.qty > 0).map((i) => { const p = db.products.find((x) => x.id === i.productId)!; return { productId: p.id, title: p.title, qty: i.qty, price: Number(p.price), category: p.category, currency: p.currency }; });
        if (!lines.length) throw new CommerceError('empty', 'Add at least one product.');
        let partner = input.partnerId ? db.partners.find((p) => p.id === input.partnerId) || null : null; let note = input.partnerId ? 'Chosen by the agent' : '';
        let fellBack: string | null = null;
        if (partner && (!partner.available || !partner.channels.includes(c.channel))) throw new CommerceError('partner_unavailable', `${partner.name} cannot take ${CHANNEL_LABEL[c.channel]} checkouts right now.`);
        if (!partner) { const r = pickPartner(db.rules, db.partners, c.channel, lines.map((l) => l.category)); partner = r.partner; note = r.rule ? `Rule: ${r.rule.when.kind === 'default' ? 'everything else' : `${r.rule.when.kind} is ${r.rule.when.value}`}` : ''; fellBack = r.fellBack?.name || null; }
        if (!partner) throw new CommerceError('no_partner', 'No checkout partner is available for this conversation.');
        const id = `chk_${Math.floor(1000 + Math.random() * 9000)}`; const t = now();
        const s: CheckoutSession = { id, conversationId: c.id, messageId: input.messageId, partnerId: partner.id, channel: c.channel, items: lines.map(({ productId, title, qty, price }) => ({ productId, title, qty, price })),
          total: lines.reduce((n, l) => n + l.qty * l.price, 0), currency: lines[0].currency, status: 'sent', link: partner.mode === 'link' ? `https://checkout.${partner.id.slice(3)}.example/s/${id}` : '',
          createdAt: t, updatedAt: t, seenEventIds: [], events: [
            { id: uid('ev'), at: t, type: 'created', source: '3dolphins', note: `${partner.name} · ${note}` },
            ...(fellBack ? [{ id: uid('ev'), at: t, type: 'fallback' as const, source: '3dolphins' as const, note: `${fellBack} unavailable: fell back to ${partner.name}` }] : []),
            { id: uid('ev'), at: t, type: 'sent', source: '3dolphins', note: partner.mode === 'link' ? 'Checkout link sent in the conversation' : 'Session handed to the partner by API' }] };
        db.sessions.unshift(s);
        audit(db, actor, 'Started checkout', `${c.contact} · ${partner.name} · ${lines.length} ${lines.length === 1 ? 'item' : 'items'}`);
        return s;
      });
    },
    /** A partner webhook event (FR-CHK-05): processed once per event id; a replay is logged and ignored. */
    async partnerEvent(sessionId: string, type: Exclude<CheckoutStatus, 'created' | 'sent'>, eventId = uid('evt')) {
      await wait(400);
      return m((db) => {
        const s = db.sessions.find((x) => x.id === sessionId)!;
        if (s.seenEventIds.includes(eventId)) { s.events.push({ id: uid('ev'), at: now(), type: 'duplicate_ignored', source: 'partner', note: `Event ${eventId} already processed` }); return { duplicate: true, eventId }; }
        s.seenEventIds.push(eventId);
        if (s.status === 'completed') { s.events.push({ id: eventId, at: now(), type: 'duplicate_ignored', source: 'partner', note: `${type} after completed: ignored` }); return { duplicate: true, eventId }; }
        s.status = type; s.updatedAt = now(); s.events.push({ id: eventId, at: now(), type, source: 'partner', note: 'Signature verified' });
        return { duplicate: false, eventId };
      });
    },
    async setPartner(id: string, patch: { available?: boolean }) { await wait(300); m((db) => { const p = db.partners.find((x) => x.id === id)!; Object.assign(p, patch); audit(db, actor, 'Changed checkout partner', `${p.name}: ${p.available ? 'available' : 'unavailable'}`); }); },
    async setRule(id: string, partnerId: string) { await wait(300); m((db) => { db.rules.find((r) => r.id === id)!.partnerId = partnerId; audit(db, actor, 'Changed partner rule', id); }); },
    async moveRule(id: string, dir: -1 | 1) { m((db) => { const i = db.rules.findIndex((r) => r.id === id); const j = i + dir; if (j < 0 || j >= db.rules.length || db.rules[j].when.kind === 'default' || db.rules[i].when.kind === 'default') return; [db.rules[i], db.rules[j]] = [db.rules[j], db.rules[i]]; }); },
  };
}

/** A catalog the business can reach on Meta, and one of its items: GET /api/console/networks/:id/commerce/meta-catalogs[/:id/products]
 *  (lib/coex/commerce.js on the service, real Meta reads). */
/** `sharedBy`: the owner's name when another business shared the catalog with this one as a partner; null when owned. */
/** `hosted`: made in 3Dolphins' business for this network (the number's business could not make one). Meta does not connect such a
 *  catalog to the number's WhatsApp account, so the number's catalog picker does not offer it. */
export interface MetaCatalog { id: string; name: string; vertical: string | null; productCount: number; sharedBy?: string | null; hosted?: boolean }
export interface MetaProduct { sku: string; title: string; description: string; price: string; currency: string | null; availability: string; condition: string; brand: string; category: string; link: string; imageUrl: string; reviewStatus?: string | null }
const metaBase = (networkId: string) => `/api/console/networks/${networkId}/commerce/meta-catalogs`;
/** `source`: 'mbe' when the network connected its own business (Commerce → Meta business), 'partner' for 3Dolphins' shared one. */
export const listMetaCatalogs = (networkId: string) => api<{ source?: 'mbe' | 'client' | 'partner'; business: { id: string; name: string | null }; rows: MetaCatalog[] }>('GET', metaBase(networkId));
/** "New catalog": create the e-commerce catalog on Meta first (admins), so the console's catalog has its Meta catalog from the start. */
/** With `code` (an admin of the number's business signed in with Facebook) the catalog is created as that person; `access`: whether
 *  Meta then let 3Dolphins manage it. */
export const createMetaCatalog = (networkId: string, name: string, code?: string) =>
  api<MetaCatalog & { access?: boolean }>('POST', metaBase(networkId), code ? { name, code } : { name });
export const listMetaProducts = (networkId: string, catalogId: string) => api<{ catalog: MetaCatalog; rows: MetaProduct[] }>('GET', `${metaBase(networkId)}/${encodeURIComponent(catalogId)}/products`);
/** The service's answer for an items_batch upload (lib/coex/commerce.js publishItems / batchResult). `ok`: true, false (with Meta's
 *  message) or null (Meta still running the batch). */
export interface BatchResult {
  state: 'finished' | 'processing' | 'error'; handle: string | null;
  results: { sku: string; method: 'update' | 'stock' | 'delete'; ok: boolean | null; message?: string; transient?: boolean }[];
  blocked: { sku: string; reasons: string[] }[]; warnings: { sku: string; message: string }[]; sent?: string[];
}
type BatchBody = { items?: ReturnType<typeof itemOf>[]; stock?: { sku: string; inventory: number | null; availability: string }[]; deletes?: string[] };
export const sendItemsBatch = (networkId: string, metaCatalogId: string, body: BatchBody) => api<BatchResult>('POST', `${metaBase(networkId)}/${encodeURIComponent(metaCatalogId)}/items-batch`, body);
export const readBatch = (networkId: string, metaCatalogId: string, handle: string, skus: string[]) =>
  api<BatchResult>('GET', `${metaBase(networkId)}/${encodeURIComponent(metaCatalogId)}/batches/${encodeURIComponent(handle)}?skus=${encodeURIComponent(skus.join(','))}`);
/** A failed Meta read as a CommerceError the dialogs can show. */
export const metaFailure = (e: unknown) => new CommerceError('meta_error', e instanceof ApiError && e.message && e.code !== 'internal' ? e.message : 'Meta could not be reached. Try again in a moment.');

/** Catalog API pull: items of the linked Meta catalog that 3Dolphins does not have yet come in as published and approved. */
function pullInto(db: CommerceDb, c: Catalog, items: MetaProduct[], actor: string) {
  const have = new Set(db.products.filter((p) => p.catalogId === c.id).map((p) => p.sku));
  const fresh = items.filter((x) => !have.has(x.sku));
  for (const x of fresh) {
    const attributes: Attribute[] = [];
    db.products.push({ id: uid('prd'), catalogId: c.id, sku: x.sku, title: x.title, description: x.description || `${x.title}. Pulled from the Meta catalog “${c.metaCatalogName}”.`, price: x.price, currency: c.currency,
      availability: x.availability === 'out of stock' ? 'out of stock' : 'in stock', condition: x.condition === 'used' || x.condition === 'refurbished' ? x.condition : 'new', link: x.link, imageUrl: x.imageUrl, brand: x.brand, gtin: '', mpn: '',
      category: x.category, attributes, archived: false, source: 'catalog_api', itemGroupId: '', size: '', color: '', gender: '', inventory: null, feedId: null, metaErrors: [], publish: 'published', review: 'approved', reviewReason: null, error: null, firstPublishedAt: now(), updatedAt: now() });
  }
  db.syncRuns.unshift({ id: uid('sr'), catalogId: c.id, at: now(), kind: 'pull', ok: fresh.length, failed: 0, retried: 0, detail: fresh.length ? `${fresh.length} products pulled from Meta catalog “${c.metaCatalogName}”` : 'Nothing new on Meta', by: actor });
  return fresh.length;
}

/** What a newly added feed's URL returns in the concept: the catalog's own products in that format, plus one new item. */
function sampleFeedFor(db: CommerceDb, c: Catalog, format: ProductFeed['format'], kind: ProductFeed['kind']): string {
  const ps = db.products.filter((p) => p.catalogId === c.id && !p.archived && !p.feedId).slice(0, 4);
  if (kind === 'supplementary') {
    const own = db.products.filter((p) => p.catalogId === c.id && !p.archived && p.feedId).slice(0, 4);
    const rows = [['id', 'quantity_to_sell_on_facebook'], ...own.map((p, i) => [p.sku, String(10 + i * 7)])];
    return rows.map((r) => r.join(format === 'tsv' ? '\t' : ',')).join('\n');
  }
  const extra = { sku: `${c.name.slice(0, 3).toUpperCase()}-NEW-01`, title: 'Microfibre cleaning cloth set (3 pcs)', description: 'Lint-free microfibre cloths for paint, glass and interior. Washable, 40 × 40 cm.',
    price: '45000', availability: 'in stock', condition: 'new', link: 'https://shop.prima.example/p/cloth-3', imageUrl: 'https://cdn.prima.example/img/cloth-3.jpg', brand: 'Prima', mpn: 'MC-3', inventory: 60 };
  const list = [...ps.map((p) => ({ ...p, price: p.price, inventory: p.inventory ?? '' })), extra];
  const cols = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand', 'mpn', 'quantity_to_sell_on_facebook'];
  const val = (p: (typeof list)[number]) => [p.sku, p.title, p.description, p.availability, p.condition, `${p.price} ${c.currency}`, p.link, p.imageUrl, p.brand, p.mpn, String(p.inventory ?? '')];
  if (format === 'rss_xml' || format === 'atom_xml') {
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const item = (p: (typeof list)[number]) => { const v = val(p); return `<${format === 'rss_xml' ? 'item' : 'entry'}>${cols.map((k, i) => `<g:${k}>${esc(v[i])}</g:${k}>`).join('')}</${format === 'rss_xml' ? 'item' : 'entry'}>`; };
    return format === 'rss_xml' ? `<?xml version="1.0"?><rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel><title>${esc(c.name)}</title>${list.map(item).join('')}</channel></rss>`
      : `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:g="http://base.google.com/ns/1.0"><title>${esc(c.name)}</title>${list.map(item).join('')}</feed>`;
  }
  const sep = format === 'tsv' ? '\t' : ',';
  const cell = (v: string) => sep === ',' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return [cols, ...list.map(val)].map((r) => r.map(cell).join(sep)).join('\n');
}

// Re-exported so screens import quality from one place.
export { checkCatalog, checkProduct, qualityOf, skuCountsOf };
