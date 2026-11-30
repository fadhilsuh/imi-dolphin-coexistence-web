// The simulated commerce service. Every function here stands for one endpoint of the future
// /api/console/networks/:networkId/commerce/* API and behaves the way the BRD says Meta and the partner behave: publish results and
// errors, review status, delivery webhooks, partner events. State is kept per network (tenant isolation, FR-OPS-07) in this browser's
// localStorage so the concept survives a reload; nothing leaves the browser.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { api, ApiError } from '../api/client';
import { displayName, useMe } from '../auth/session';
import { checkCatalog, qualityOf, checkProduct, skuCountsOf } from './quality';
import { igLink, pickPartner, sendChecks } from './rules';
import type { Draft } from './csv';
import { metaItemErrors } from './diagnostics';
import { ingestFeed, nextRun, type RunInput } from './feeds';
import type { Attribute, BatchSession, Catalog, Channel, CheckoutSession, CheckoutStatus, CommerceDb, Conversation, FeedMode, MessageKind, Product, ProductFeed, ProductMessage, Source } from './types';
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
    runFeedInto(next, f, { mode, trigger: 'schedule', content: f.content, fileName: f.url, by: 'Schedule' });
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

/** Simulated Meta items_batch result for one product (BRD §9.1). */
function metaWrite(p: Product, attempt: number): { ok: true } | { ok: false; code: string; message: string; transient: boolean } {
  if (p.imageUrl.includes('/missing/')) return { ok: false, code: 'image_fetch_failed', message: 'Meta could not download the image (HTTP 404).', transient: false };
  if (/replica|kw super/i.test(p.title)) return { ok: false, code: 'policy_violation', message: 'Item may violate Meta commerce policy (counterfeit wording).', transient: false };
  if (attempt === 1 && Number(p.price) >= 2_000_000) return { ok: false, code: '4', message: 'Application request limit reached.', transient: true };
  return { ok: true };
}

/** Publish selected (or all pending) products of a catalog (FR-PUB-01). Only Valid / Warning products go; the rest come back as blocked. */
function publishInto(db: CommerceDb, c: Catalog, ids: string[] | null, actor: string, quiet = false) {
  if (!c.metaCatalogId) { c.metaCatalogId = String(6157e10 + Math.floor(Math.random() * 1e9)); c.metaCatalogName = `${c.name} (3Dolphins)`; }
  const checked = checkCatalog(db.products.filter((p) => p.catalogId === c.id), c.currency);
  const scope = checked.filter((x) => !x.product.archived && (ids ? ids.includes(x.product.id) : ['not_published', 'failed', 'out_of_sync'].includes(x.product.publish)));
  let ok = 0, failed = 0, retried = 0; const blocked: { sku: string; reasons: string[] }[] = []; const failures: { sku: string; message: string }[] = [];
  for (const x of scope) {
    const p = db.products.find((q) => q.id === x.product.id)!;
    if (x.quality === 'invalid') { blocked.push({ sku: p.sku, reasons: x.issues.filter((i) => i.blocking).map((i) => i.text) }); continue; }
    let r = metaWrite(p, 1);
    if (!r.ok && r.transient) { retried++; db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'catalog', code: r.code, message: `${p.sku}: ${r.message} Retried automatically.`, transient: true }); r = metaWrite(p, 2); }
    if (r.ok) { const first = !p.firstPublishedAt; p.publish = 'published'; p.error = null; p.firstPublishedAt ||= now(); p.metaErrors = metaItemErrors(p); if (first || p.review === 'rejected') { p.review = 'pending'; p.reviewReason = null; } ok++; }
    else { p.publish = 'failed'; p.error = { code: r.code, message: r.message, transient: r.transient }; failed++; failures.push({ sku: p.sku, message: r.message });
      db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'catalog', code: r.code, message: `${p.sku}: ${r.message}`, transient: r.transient }); }
  }
  // Items archived since the last sync are deleted from Meta in the same batch.
  let deleted = 0; for (const p of db.products.filter((x) => x.catalogId === c.id && x.publish === 'delete_pending' && ids?.includes(x.id))) { p.publish = 'deleted'; deleted++; }
  c.lastSyncAt = now();
  if (!quiet) {
    db.syncRuns.unshift({ id: uid('sr'), catalogId: c.id, at: now(), kind: 'publish', ok, failed, retried, detail: `${ok} published${failed ? ` · ${failed} failed` : ''}${retried ? ` · ${retried} retried automatically` : ''}${blocked.length ? ` · ${blocked.length} blocked by quality` : ''}${deleted ? ` · ${deleted} deleted on Meta` : ''}`, by: actor });
    audit(db, actor, 'Published products', `${c.name} · ${ok} published, ${failed} failed, ${blocked.length} blocked`);
  }
  return { ok, failed, retried, blocked, failures, deleted };
}

/** Run one feed upload (scheduled, fetched now, or a file) and, if the feed says so, publish what changed. */
function runFeedInto(db: CommerceDb, f: ProductFeed, input: RunInput) {
  const c = db.catalogs.find((x) => x.id === f.catalogId)!;
  const { upload, changed, removed } = ingestFeed(db, f, input);
  if (f.autoPublish && db.connection.status === 'connected' && (changed.length || removed.length)) {
    const r = publishInto(db, c, [...changed, ...removed], input.by, true); upload.published = r.ok + r.deleted;
  }
  db.uploads.unshift(upload); db.uploads = db.uploads.slice(0, 200);
  const errs = upload.errors.filter((e) => e.severity !== 'warning').reduce((n, e) => n + e.count, 0);
  db.syncRuns.unshift({ id: uid('sr'), catalogId: f.catalogId, at: upload.at, kind: 'feed', ok: upload.created + upload.updated + upload.deleted, failed: upload.skipped, retried: 0,
    detail: `${f.name} (${upload.mode}${upload.trigger === 'schedule' ? ', scheduled' : ''}): ${upload.created} added · ${upload.updated} updated · ${upload.deleted} deleted${upload.published ? ` · ${upload.published} sent to Meta` : ''}${errs ? ` · ${errs} errors` : ''}`, by: input.by });
  return upload;
}

function makeActions(networkId: string, actor: string) {
  const m = <T,>(fn: (db: CommerceDb) => T) => mutate(networkId, fn);
  const catalogOf = (db: CommerceDb, id: string) => { const c = db.catalogs.find((x) => x.id === id); if (!c) throw new CommerceError('not_found', 'Catalog not found'); return c; };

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
    async publish(catalogId: string, ids: string[] | null) {
      await wait(1200);
      return m((db) => {
        const c = catalogOf(db, catalogId);
        if (db.connection.status !== 'connected') throw new CommerceError('not_connected', 'Connect Meta before publishing.');
        return publishInto(db, c, ids, actor);
      });
    },
    /** Manual sync (FR-SYNC-01): push changed products, delete archived ones, then read Meta's review status (FR-SYNC-02). */
    async sync(catalogId: string) {
      await wait(1100);
      return m((db) => {
        const c = catalogOf(db, catalogId);
        if (db.connection.status !== 'connected') throw new CommerceError('not_connected', 'Re-authorize Meta before syncing.');
        let updated = 0, deleted = 0, reviewed = 0;
        for (const p of db.products.filter((x) => x.catalogId === catalogId)) {
          if (p.publish === 'out_of_sync') { const r = metaWrite(p, 2); if (r.ok) { p.publish = 'published'; updated++; } else { p.publish = 'failed'; p.error = { code: r.code, message: r.message, transient: r.transient }; } }
          if (p.publish === 'delete_pending') { p.publish = 'deleted'; deleted++; }
          if (p.review === 'pending' && p.publish === 'published') { p.review = 'approved'; reviewed++; }
          if (p.publish === 'published') p.metaErrors = metaItemErrors(p); // Meta's regular item validation (Product Item API errors)
        }
        c.lastSyncAt = now();
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'sync', ok: updated + deleted, failed: 0, retried: 0, detail: `${updated} updated · ${deleted} deleted on Meta · ${reviewed} review results`, by: actor });
        audit(db, actor, 'Synced catalog', `${c.name} · ${updated} updated, ${deleted} deleted`);
        return { updated, deleted, reviewed };
      });
    },
    /** Retry a failed publish (FR-PUB-02): transient errors only; a permanent one must be fixed first (rule 7.2). */
    async retryProduct(id: string) {
      await wait(700);
      return m((db) => {
        const p = db.products.find((x) => x.id === id)!;
        if (p.error && !p.error.transient) throw new CommerceError('permanent', `Fix it first: ${p.error.message}`);
        const r = metaWrite(p, 2);
        if (r.ok) { p.publish = 'published'; p.error = null; p.firstPublishedAt ||= now(); p.review ||= 'pending'; p.metaErrors = metaItemErrors(p); }
        db.syncRuns.unshift({ id: uid('sr'), catalogId: p.catalogId, at: now(), kind: 'retry', ok: r.ok ? 1 : 0, failed: r.ok ? 0 : 1, retried: 1, detail: `${p.sku} retried`, by: actor });
        return r.ok;
      });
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
      await wait(1000);
      return m((db) => {
        const f = db.feeds.find((x) => x.id === id); if (!f) throw new CommerceError('not_found', 'Feed not found');
        if (file) f.content = file.text;
        const u = runFeedInto(db, f, { mode, trigger: file ? 'file' : 'manual', content: f.content, fileName: file?.name || f.url, by: actor });
        audit(db, actor, file ? 'Uploaded feed file' : 'Fetched product feed', `${f.name} · ${u.mode} · ${u.created} added, ${u.updated} updated, ${u.deleted} deleted`);
        return u;
      });
    },
    /** Near-real-time stock update with items_batch (Batch API): only inventory and availability change, so no full sync is needed.
     *  Products not on Meta are updated in 3Dolphins only. */
    async updateInventory(catalogId: string, items: { id: string; inventory: number }[]) {
      await wait(700);
      return m((db) => {
        const c = catalogOf(db, catalogId);
        if (db.connection.status !== 'connected') throw new CommerceError('not_connected', 'Re-authorize Meta before sending stock updates.');
        if (items.some((i) => !Number.isInteger(i.inventory) || i.inventory < 0)) throw new CommerceError('invalid', 'Stock must be a whole number of 0 or more.');
        const batch: BatchSession = { id: uid('bt'), catalogId, at: now(), handle: `AWr${Math.random().toString(36).slice(2, 12)}`, fields: ['quantity_to_sell_on_facebook', 'availability'], requests: 0, ok: 0, errors: [], by: actor };
        let local = 0;
        for (const i of items) {
          const p = db.products.find((x) => x.id === i.id && x.catalogId === catalogId); if (!p) continue;
          p.inventory = i.inventory; p.updatedAt = now();
          if (i.inventory === 0 && p.availability === 'in stock') p.availability = 'out of stock';
          else if (i.inventory > 0 && p.availability === 'out of stock') p.availability = 'in stock';
          if (!p.firstPublishedAt || p.publish === 'not_published') { local++; continue; }
          batch.requests++;
          if (p.publish === 'deleted' || p.publish === 'delete_pending' || (p.publish === 'failed' && !p.error?.transient)) batch.errors.push({ retailerId: p.sku, message: 'Item not found in the Meta catalog.' });
          else { batch.ok++; if (p.publish === 'published') p.metaErrors = metaItemErrors(p); }
        }
        if (batch.requests) db.batches.unshift(batch);
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'batch', ok: batch.ok, failed: batch.errors.length, retried: 0,
          detail: `Stock update: ${batch.ok} sent to Meta with items_batch${local ? ` · ${local} kept in 3Dolphins only (not on Meta)` : ''}${batch.errors.length ? ` · ${batch.errors.length} not found on Meta` : ''}`, by: actor });
        audit(db, actor, 'Updated stock', `${c.name} · ${items.length} ${items.length === 1 ? 'product' : 'products'}`);
        return { sent: batch.ok, local, errors: batch.errors };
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
export interface MetaCatalog { id: string; name: string; vertical: string | null; productCount: number; sharedBy?: string | null }
export interface MetaProduct { sku: string; title: string; description: string; price: string; currency: string | null; availability: string; condition: string; brand: string; category: string; link: string; imageUrl: string }
const metaBase = (networkId: string) => `/api/console/networks/${networkId}/commerce/meta-catalogs`;
/** `source`: 'mbe' when the network connected its own business (Commerce → Meta business), 'partner' for 3Dolphins' shared one. */
export const listMetaCatalogs = (networkId: string) => api<{ source?: 'mbe' | 'partner'; business: { id: string; name: string | null }; rows: MetaCatalog[] }>('GET', metaBase(networkId));
/** "New catalog": create the e-commerce catalog on Meta first (admins), so the console's catalog has its Meta catalog from the start. */
export const createMetaCatalog = (networkId: string, name: string) => api<MetaCatalog>('POST', metaBase(networkId), { name });
export const listMetaProducts = (networkId: string, catalogId: string) => api<{ catalog: MetaCatalog; rows: MetaProduct[] }>('GET', `${metaBase(networkId)}/${encodeURIComponent(catalogId)}/products`);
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
