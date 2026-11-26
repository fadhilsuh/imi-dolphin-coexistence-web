// The simulated commerce service. Every function here stands for one endpoint of the future
// /api/console/networks/:networkId/commerce/* API and behaves the way the BRD says Meta and the partner behave: publish results and
// errors, review status, delivery webhooks, partner events. State is kept per network (tenant isolation, FR-OPS-07) in this browser's
// localStorage so the concept survives a reload; nothing leaves the browser.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { displayName, useMe } from '../auth/session';
import { checkCatalog, qualityOf, checkProduct, skuCountsOf } from './quality';
import { pickPartner, sendChecks } from './rules';
import type { Draft } from './csv';
import { seed } from './seed';
import type { Attribute, Catalog, Channel, CheckoutSession, CheckoutStatus, CommerceDb, Conversation, MessageKind, Product, ProductMessage, Source } from './types';
import { CHANNEL_LABEL, SOURCE_LABEL } from './types';

const KEY = (networkId: string) => `3d-commerce:v1:${networkId}`;
const cache = new Map<string, CommerceDb>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const now = () => new Date().toISOString();
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
export const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms));

export class CommerceError extends Error { constructor(public code: string, message: string) { super(message); } }

function load(networkId: string): CommerceDb {
  const hit = cache.get(networkId); if (hit) return hit;
  let db: CommerceDb | null = null;
  try { const raw = localStorage.getItem(KEY(networkId)); if (raw) db = JSON.parse(raw); } catch { db = null; }
  if (!db || db.version !== 1) db = seed();
  const t = Date.now(); for (const c of db.conversations) if (c.ageMs !== undefined) c.lastInboundAt = new Date(t - c.ageMs).toISOString();
  db = advance(db); cache.set(networkId, db); return db;
}
function save(networkId: string, db: CommerceDb) { cache.set(networkId, db); try { localStorage.setItem(KEY(networkId), JSON.stringify(db)); } catch { /* private window: memory only */ } emit(); }
function mutate<T>(networkId: string, fn: (db: CommerceDb) => T): T { const next = structuredClone(load(networkId)); const out = fn(next); save(networkId, advance(next)); return out; }

/** Apply simulated Meta delivery webhooks whose time has come (FR-MSG-05). Returns the same object when nothing changed. */
function advance(db: CommerceDb, t = Date.now()): CommerceDb {
  if (!db.messages.some((m) => m.plan?.some((p) => Date.parse(p.at) <= t))) return db;
  const next = structuredClone(db);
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

type ProductInput = Omit<Product, 'id' | 'catalogId' | 'archived' | 'source' | 'publish' | 'review' | 'reviewReason' | 'error' | 'firstPublishedAt' | 'updatedAt'>;

function makeActions(networkId: string, actor: string) {
  const m = <T,>(fn: (db: CommerceDb) => T) => mutate(networkId, fn);
  const catalogOf = (db: CommerceDb, id: string) => { const c = db.catalogs.find((x) => x.id === id); if (!c) throw new CommerceError('not_found', 'Catalog not found'); return c; };

  /** Simulated Meta items_batch result for one product (BRD §9.1). */
  const metaWrite = (p: Product, attempt: number): { ok: true } | { ok: false; code: string; message: string; transient: boolean } => {
    if (p.imageUrl.includes('/missing/')) return { ok: false, code: 'image_fetch_failed', message: 'Meta could not download the image (HTTP 404).', transient: false };
    if (/replica|kw super/i.test(p.title)) return { ok: false, code: 'policy_violation', message: 'Item may violate Meta commerce policy (counterfeit wording).', transient: false };
    if (attempt === 1 && Number(p.price) >= 2_000_000) return { ok: false, code: '4', message: 'Application request limit reached.', transient: true };
    return { ok: true };
  };

  return {
    // ---- Catalogs (FR-CAT-01, -06) --------------------------------------------------------------------------------------------
    async createCatalog(input: { name: string; currency: string; source: Source; metaCatalogId?: string; metaCatalogName?: string; pull?: number }) {
      await wait(600);
      return m((db) => {
        if (db.catalogs.some((c) => c.status === 'active' && c.name.trim().toLowerCase() === input.name.trim().toLowerCase())) throw new CommerceError('name_taken', 'A catalog with this name already exists.');
        const c: Catalog = { id: uid('cat'), name: input.name.trim(), currency: input.currency, status: 'active', source: input.source, metaCatalogId: input.metaCatalogId || null,
          metaCatalogName: input.metaCatalogName || null, createdAt: now(), lastSyncAt: input.pull ? now() : null };
        db.catalogs.push(c);
        if (input.pull) pullInto(db, c, input.pull, actor);
        audit(db, actor, 'Created catalog', `${c.name} · ${SOURCE_LABEL[c.source]}`);
        return c;
      });
    },
    async renameCatalog(id: string, name: string) { await wait(300); m((db) => { const c = catalogOf(db, id); audit(db, actor, 'Renamed catalog', `${c.name} → ${name}`); c.name = name.trim(); }); },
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
        const p: Product = { ...input, id: uid('prd'), catalogId, archived: false, source: 'manual', publish: 'not_published', review: null, reviewReason: null, error: null, firstPublishedAt: null, updatedAt: now() };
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
          else { db.products.push({ ...fields, id: uid('prd'), catalogId, archived: false, source: 'file', publish: 'not_published', review: null, reviewReason: null, error: null, firstPublishedAt: null, updatedAt: now() }); created++; }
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
        if (!c.metaCatalogId) { c.metaCatalogId = String(6157e10 + Math.floor(Math.random() * 1e9)); c.metaCatalogName = `${c.name} (3Dolphins)`; }
        const checked = checkCatalog(db.products.filter((p) => p.catalogId === catalogId), c.currency);
        const scope = checked.filter((x) => !x.product.archived && (ids ? ids.includes(x.product.id) : ['not_published', 'failed', 'out_of_sync'].includes(x.product.publish)));
        let ok = 0, failed = 0, retried = 0; const blocked: { sku: string; reasons: string[] }[] = []; const failures: { sku: string; message: string }[] = [];
        for (const x of scope) {
          const p = db.products.find((q) => q.id === x.product.id)!;
          if (x.quality === 'invalid') { blocked.push({ sku: p.sku, reasons: x.issues.filter((i) => i.blocking).map((i) => i.text) }); continue; }
          let r = metaWrite(p, 1);
          if (!r.ok && r.transient) { retried++; db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'catalog', code: r.code, message: `${p.sku}: ${r.message} Retried automatically.`, transient: true }); r = metaWrite(p, 2); }
          if (r.ok) { const first = !p.firstPublishedAt; p.publish = 'published'; p.error = null; p.firstPublishedAt ||= now(); if (first || p.review === 'rejected') { p.review = 'pending'; p.reviewReason = null; } ok++; }
          else { p.publish = 'failed'; p.error = { code: r.code, message: r.message, transient: r.transient }; failed++; failures.push({ sku: p.sku, message: r.message });
            db.apiErrors.unshift({ id: uid('ae'), at: now(), area: 'catalog', code: r.code, message: `${p.sku}: ${r.message}`, transient: r.transient }); }
        }
        c.lastSyncAt = now();
        db.syncRuns.unshift({ id: uid('sr'), catalogId, at: now(), kind: 'publish', ok, failed, retried, detail: `${ok} published${failed ? ` · ${failed} failed` : ''}${retried ? ` · ${retried} retried automatically` : ''}${blocked.length ? ` · ${blocked.length} blocked by quality` : ''}`, by: actor });
        audit(db, actor, 'Published products', `${c.name} · ${ok} published, ${failed} failed, ${blocked.length} blocked`);
        return { ok, failed, retried, blocked, failures };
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
        if (r.ok) { p.publish = 'published'; p.error = null; p.firstPublishedAt ||= now(); p.review ||= 'pending'; }
        db.syncRuns.unshift({ id: uid('sr'), catalogId: p.catalogId, at: now(), kind: 'retry', ok: r.ok ? 1 : 0, failed: r.ok ? 0 : 1, retried: 1, detail: `${p.sku} retried`, by: actor });
        return r.ok;
      });
    },
    /** Catalog API source (FR-CAT-05): pull items from the linked Meta catalog. */
    async pull(catalogId: string) {
      await wait(1000);
      return m((db) => { const c = catalogOf(db, catalogId); const n = pullInto(db, c, 2, actor); c.lastSyncAt = now(); return n; });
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
    async removeAsset(channel: Channel) { await wait(400); m((db) => { db.connection.assets[channel] = null; audit(db, actor, 'Removed channel account', CHANNEL_LABEL[channel]); }); },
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

/** Simulated Catalog API pull: Meta items that 3Dolphins does not have yet come in as published and approved. */
function pullInto(db: CommerceDb, c: Catalog, n: number, actor: string) {
  const pool: [string, string, string, string, Attribute[]][] = [
    ['ACC-SUNSHADE-L', 'Windshield sun shade, large', '139000', 'Carall', [{ key: 'part_number', value: 'SS-L' }]],
    ['ACC-TIRE-INFL', 'Portable tyre inflator 12 V', '459000', 'Xiaomi', [{ key: 'part_number', value: 'MJCQB05QW' }]],
    ['ACC-SEAT-ORG', 'Back seat organiser with tablet holder', '119000', 'Prima', [{ key: 'part_number', value: 'ORG-01' }]],
    ['ACC-JUMP-STR', 'Jump starter power bank 1000 A', '899000', 'Baseus', [{ key: 'part_number', value: 'CGNL020101' }]],
    ['ACC-CAM-REV', 'Reverse camera with night vision', '329000', 'Prima', [{ key: 'part_number', value: 'RC-NV' }]],
    ['ACC-COVER-M', 'Car body cover, size M', '279000', 'Prima', [{ key: 'part_number', value: 'BC-M' }]],
  ];
  const have = new Set(db.products.filter((p) => p.catalogId === c.id).map((p) => p.sku));
  const fresh = pool.filter(([sku]) => !have.has(sku)).slice(0, n);
  for (const [sku, title, price, brand, attributes] of fresh) {
    db.products.push({ id: uid('prd'), catalogId: c.id, sku, title, description: `${title}. Pulled from the Meta catalog “${c.metaCatalogName}”.`, price, currency: c.currency,
      availability: 'in stock', condition: 'new', link: `https://shop.prima.example/p/${sku.toLowerCase()}`, imageUrl: `https://cdn.prima.example/img/${sku.toLowerCase()}.jpg`, brand, gtin: '', mpn: attributes[0].value,
      category: 'Accessories', attributes, archived: false, source: 'catalog_api', publish: 'published', review: 'approved', reviewReason: null, error: null, firstPublishedAt: now(), updatedAt: now() });
  }
  db.syncRuns.unshift({ id: uid('sr'), catalogId: c.id, at: now(), kind: 'pull', ok: fresh.length, failed: 0, retried: 0, detail: fresh.length ? `${fresh.length} products pulled from Meta catalog “${c.metaCatalogName}”` : 'Nothing new on Meta', by: actor });
  return fresh.length;
}

// Re-exported so screens import quality from one place.
export { checkCatalog, checkProduct, qualityOf, skuCountsOf };
