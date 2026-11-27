// WhatsApp Business API numbers (concept). A network can add a member whose number connects to the WhatsApp Business Platform only
// (Cloud API), next to Coexistence members (WhatsApp Business app + Cloud API). Meta does not support catalogs, orders or the business
// profile on Coexistence numbers ("Business tools … Not supported", Onboard WhatsApp Business app users), so commerce needs these.
// Everything here is simulated in the browser, per network, like the commerce concept: no backend call, no Meta call. The real build
// reuses the service's standard Embedded Signup intent (wa_cloud_standard): see docs/api-onboarding-concept.md.
import { useSyncExternalStore } from 'react';

export type ApiState = 'invited' | 'registering' | 'name_review' | 'connected' | 'name_declined' | 'failed' | 'removed';
export type Quality = 'GREEN' | 'YELLOW' | 'RED';
export type NumberSource = 'new' | 'from_app';
export interface ApiEvent { at: string; text: string }
export interface ApiMember {
  id: string; ownerName: string; ownerEmail: string; branch: string; phone: string; displayName: string; numberSource: NumberSource;
  state: ApiState; createdAt: string; connectedAt: string | null; failedReason: string | null;
  businessId: string | null; wabaId: string | null; phoneNumberId: string | null; businessVerified: boolean;
  quality: Quality; tier: string; pinSet: boolean; catalogId: string | null; history: ApiEvent[];
}
export interface ApiDb { version: number; allowed: { coexistence: boolean; api: boolean }; members: ApiMember[] }

export const API_STATE: Record<ApiState, string> = {
  invited: 'Invited', registering: 'Registering', name_review: 'Name in review', connected: 'Connected', name_declined: 'Name declined', failed: 'Setup failed', removed: 'Removed',
};
/** The badge class of the Coexistence board that reads the same. */
export const API_BADGE: Record<ApiState, string> = {
  invited: 'badge', registering: 'badge badge-syncing', name_review: 'badge badge-syncing', connected: 'badge badge-connected', name_declined: 'badge badge-at_risk',
  failed: 'badge badge-disconnected', removed: 'badge',
};
export const TIER_LABEL: Record<string, string> = { TIER_250: '250 customers a day', TIER_1K: '1,000 customers a day', TIER_10K: '10,000 customers a day', TIER_100K: '100,000 customers a day', TIER_UNLIMITED: 'Unlimited' };
export const QUALITY_LABEL: Record<Quality, string> = { GREEN: 'High', YELLOW: 'Medium', RED: 'Low' };

const VERSION = 1;
const key = (networkId: string) => `3d-apinum:v${VERSION}:${networkId}`;
const cache = new Map<string, ApiDb>();
const listeners = new Set<() => void>();
const now = () => new Date().toISOString();
const digits = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10))).join('');
const uid = () => `api_${Math.random().toString(36).slice(2, 10)}`;
const empty = (): ApiDb => ({ version: VERSION, allowed: { coexistence: true, api: true }, members: [] });

export function load(networkId: string): ApiDb {
  const hit = cache.get(networkId); if (hit) return hit;
  let db = empty();
  try { const raw = localStorage.getItem(key(networkId)); if (raw) { const v = JSON.parse(raw) as ApiDb; if (v.version === VERSION) db = v; } } catch { /* private mode: in memory only */ }
  cache.set(networkId, db); return db;
}
function save(networkId: string, db: ApiDb) {
  cache.set(networkId, db);
  try { localStorage.setItem(key(networkId), JSON.stringify(db)); } catch { /* in memory only */ }
  listeners.forEach((l) => l());
}
function mutate<T>(networkId: string, fn: (db: ApiDb) => T): T { const next = structuredClone(load(networkId)); const out = fn(next); save(networkId, next); return out; }
const note = (m: ApiMember, text: string) => { m.history.unshift({ at: now(), text }); };

export class ApiNumError extends Error { constructor(public code: string, message: string) { super(message); } }

export interface NewMember { ownerName: string; ownerEmail: string; branch: string; phone: string; displayName: string; numberSource: NumberSource }

/** The actions of one network (pure on the stored state, so they are unit-tested without React). */
export function actions(networkId: string, actor: string) {
  const find = (db: ApiDb, id: string) => { const m = db.members.find((x) => x.id === id); if (!m) throw new ApiNumError('not_found', 'This number is no longer here.'); return m; };
  return {
    setAllowed(kind: 'coexistence' | 'api', on: boolean) {
      mutate(networkId, (db) => {
        const next = { ...db.allowed, [kind]: on };
        if (!next.coexistence && !next.api) throw new ApiNumError('none_allowed', 'Keep at least one connection type.');
        db.allowed = next;
      });
    },
    add(input: NewMember): ApiMember {
      const name = input.ownerName.trim(); const email = input.ownerEmail.trim(); const display = input.displayName.trim();
      if (!name) throw new ApiNumError('owner_required', 'Enter the owner’s name.');
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiNumError('email_invalid', 'Enter a valid email address.');
      if (display.length < 3) throw new ApiNumError('display_name', 'Enter the display name customers will see (at least 3 characters).');
      return mutate(networkId, (db) => {
        const phone = input.phone.replace(/[^\d+]/g, '');
        if (phone && db.members.some((m) => m.state !== 'removed' && m.phone === phone)) throw new ApiNumError('duplicate', 'This number is already in the network.');
        const m: ApiMember = { id: uid(), ownerName: name, ownerEmail: email, branch: input.branch.trim(), phone, displayName: display, numberSource: input.numberSource,
          state: 'invited', createdAt: now(), connectedAt: null, failedReason: null, businessId: null, wabaId: null, phoneNumberId: null, businessVerified: false,
          quality: 'GREEN', tier: 'TIER_250', pinSet: false, catalogId: null, history: [] };
        note(m, `Added by ${actor}; invitation sent to ${email}.`);
        db.members.unshift(m); return m;
      });
    },
    /** The owner finished Meta's signup on the owner page (simulated): business portfolio, WhatsApp Business Account, number verified by code. */
    ownerSignedUp(id: string, phone: string) {
      mutate(networkId, (db) => {
        const m = find(db, id);
        if (m.state !== 'invited' && m.state !== 'failed') throw new ApiNumError('state', 'This number has already been set up.');
        m.phone = phone.replace(/[^\d+]/g, '') || m.phone || `+62 8${digits(10)}`;
        m.businessId = digits(16); m.wabaId = digits(15); m.phoneNumberId = digits(15); m.businessVerified = false; m.tier = 'TIER_250';
        m.state = 'registering'; m.failedReason = null;
        note(m, 'Owner finished Meta’s signup: WhatsApp Business Account created and the number verified by code.');
      });
    },
    /** Register the number with its two-step verification PIN (Cloud API register). */
    setPin(id: string, pin: string) {
      if (!/^\d{6}$/.test(pin)) throw new ApiNumError('pin', 'The PIN is 6 digits.');
      mutate(networkId, (db) => {
        const m = find(db, id);
        if (m.state !== 'registering') throw new ApiNumError('state', 'The number is not waiting for its PIN.');
        m.pinSet = true; m.state = 'name_review'; m.connectedAt = now();
        note(m, 'Number registered on the WhatsApp Business Platform with its two-step verification PIN. Display name sent to Meta for review.');
      });
    },
    /** Meta's review of the display name (webhook phone_number_name_update; simulated). */
    reviewName(id: string, approved: boolean) {
      mutate(networkId, (db) => {
        const m = find(db, id);
        if (!['name_review', 'name_declined'].includes(m.state)) throw new ApiNumError('state', 'No display name is in review.');
        m.state = approved ? 'connected' : 'name_declined';
        note(m, approved ? `Meta approved the display name “${m.displayName}”.` : `Meta declined the display name “${m.displayName}”. Messages can still be sent; change the name and ask again.`);
      });
    },
    renameDisplay(id: string, name: string) {
      if (name.trim().length < 3) throw new ApiNumError('display_name', 'Enter at least 3 characters.');
      mutate(networkId, (db) => { const m = find(db, id); m.displayName = name.trim(); m.state = 'name_review'; note(m, `Display name changed to “${m.displayName}” and sent for review.`); });
    },
    /** Meta's quality rating of the number (webhook phone_number_quality_update; simulated). */
    setQuality(id: string, q: Quality) { mutate(networkId, (db) => { const m = find(db, id); m.quality = q; note(m, `Quality rating changed to ${QUALITY_LABEL[q]}.`); }); },
    verifyBusiness(id: string) { mutate(networkId, (db) => { const m = find(db, id); m.businessVerified = true; m.tier = 'TIER_1K'; note(m, 'Business verified by Meta: messaging limit raised to 1,000 customers a day.'); }); },
    fail(id: string, reason: string) { mutate(networkId, (db) => { const m = find(db, id); m.state = 'failed'; m.failedReason = reason; note(m, `Setup failed: ${reason}`); }); },
    linkCatalog(id: string, catalogId: string | null) {
      mutate(networkId, (db) => {
        const m = find(db, id);
        if (!['name_review', 'connected', 'name_declined'].includes(m.state)) throw new ApiNumError('state', 'Connect the number before linking a catalog.');
        m.catalogId = catalogId; note(m, catalogId ? 'Catalog connected to the WhatsApp Business Account and shown in the chat.' : 'Catalog disconnected.');
      });
    },
    remove(id: string) { mutate(networkId, (db) => { const m = find(db, id); m.state = 'removed'; m.catalogId = null; note(m, `Removed by ${actor}.`); }); },
    reset() { save(networkId, empty()); },
  };
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** The network's API numbers and settings, re-rendered on every change. */
export function useApiNumbers(networkId: string, actor: string) {
  const db = useSyncExternalStore(subscribe, () => load(networkId));
  return { db, ...actions(networkId, actor) };
}

/** Test hook: forget the cached state of every network. */
export function __resetForTests() { cache.clear(); }
