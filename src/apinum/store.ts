// WhatsApp Business API channels (concept, docs/api-onboarding-concept.md). Members are always Business app numbers (Coexistence,
// added on the Board); a Business API number belongs to the network and is connected once by an admin in Settings. Meta does not
// support catalogs on Coexistence numbers, so commerce uses these channels.
// Everything here is simulated in the browser, per network: no backend call, no Meta call. The real build reuses the service's
// standard Embedded Signup intent (wa_cloud_standard).
import { useSyncExternalStore } from 'react';

export type ChannelState = 'registering' | 'name_review' | 'connected' | 'name_declined' | 'restricted' | 'disconnected';
export type Quality = 'GREEN' | 'YELLOW' | 'RED';
export interface ApiEvent { at: string; text: string }
export interface ApiChannel {
  id: string; name: string; branch: string; phone: string; displayName: string; state: ChannelState; isDefault: boolean;
  connectedAt: string; connectedBy: string; businessId: string; wabaId: string; phoneNumberId: string; businessVerified: boolean;
  quality: Quality; tier: string; catalogId: string | null; history: ApiEvent[];
}
export type MsgSource = 'customer' | 'agent' | 'automation' | 'console';
export type Tick = 'sent' | 'delivered' | 'read' | 'failed';
export interface ApiMessage { id: string; at: string; source: MsgSource; who: string | null; text: string; kind: 'text' | 'template' | 'product' | 'event'; tick: Tick | null }
export interface ApiConversation {
  id: string; channelId: string; customerLast4: string; customerName: string; messages: ApiMessage[];
  holder: 'none' | 'agent'; holderName: string | null; holdUntil: string | null; lastCustomerAt: string; waitingSince: string | null;
}
export interface ApiDb { version: number; channels: ApiChannel[]; conversations: ApiConversation[] }

export const CHANNEL_STATE: Record<ChannelState, string> = {
  registering: 'Registering', name_review: 'Name in review', connected: 'Connected', name_declined: 'Name declined', restricted: 'Restricted', disconnected: 'Disconnected',
};
export const CHANNEL_BADGE: Record<ChannelState, string> = {
  registering: 'badge badge-syncing', name_review: 'badge badge-syncing', connected: 'badge badge-connected', name_declined: 'badge badge-at_risk',
  restricted: 'badge badge-disconnected', disconnected: 'badge',
};
export const TIER_LABEL: Record<string, string> = { TIER_250: '250 customers a day', TIER_1K: '1,000 customers a day', TIER_10K: '10,000 customers a day', TIER_UNLIMITED: 'Unlimited' };
export const QUALITY_LABEL: Record<Quality, string> = { GREEN: 'High', YELLOW: 'Medium', RED: 'Low' };
export const TEMPLATES = ['Follow-up: are you still interested?', 'Your order is ready to pick up', 'We have new stock this week'];
/** Can this channel send and receive (registered on the platform)? */
export const usable = (c: ApiChannel) => ['name_review', 'connected', 'name_declined'].includes(c.state);

const VERSION = 2;
const HOLD_MINUTES = 60; // concept stand-in for the network's hold time (Settings, Automation)
const WINDOW_MS = 24 * 3600000;
const key = (networkId: string) => `3d-apinum:v${VERSION}:${networkId}`;
const cache = new Map<string, ApiDb>();
const listeners = new Set<() => void>();
const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const digits = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10))).join('');
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const empty = (): ApiDb => ({ version: VERSION, channels: [], conversations: [] });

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
const note = (c: ApiChannel, text: string) => { c.history.unshift({ at: now(), text }); };
const msg = (m: Omit<ApiMessage, 'id'>): ApiMessage => ({ id: uid('m'), ...m });

export class ApiNumError extends Error { constructor(public code: string, message: string) { super(message); } }

// ---- Reply state (doc: Conversations). One function decides who can reply now and how; the list, the header and the reply box
// all show its answer. The real build computes it from the service's send rule (lib/coex/sendrule.js).
export type Composer = 'free' | 'template' | 'readonly' | 'takeover';
export interface ReplyState { key: string; label: string; composer: Composer; reason: string | null; tone: 'open' | 'mine' | 'held' | 'closed' | 'blocked' }
export interface ReplyInput {
  kind: 'business_app' | 'business_api'; holder: 'none' | 'owner' | 'agent'; holderName: string | null; holdUntil: string | null; me: string;
  lastCustomerAt: string | null; numberOk: boolean; repliesOn: boolean; takeovers: boolean; at?: number;
}
const clockOf = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const hoursLeft = (ms: number) => (ms >= 3600000 ? `${Math.floor(ms / 3600000)} h left` : `${Math.max(1, Math.floor(ms / 60000))} min left`);
export function replyState(i: ReplyInput): ReplyState {
  const t = i.at ?? Date.now();
  if (!i.repliesOn) return { key: 'off', label: 'Replies off', composer: 'readonly', reason: 'Replies from the console are off for this network.', tone: 'blocked' };
  if (!i.numberOk) return { key: 'number', label: 'Number restricted', composer: 'readonly', reason: 'The number cannot send right now. Check it in Settings.', tone: 'blocked' };
  const held = i.holder !== 'none' && i.holdUntil && Date.parse(i.holdUntil) > t ? i.holder : 'none';
  const until = held !== 'none' ? clockOf(i.holdUntil!) : '';
  const windowLeft = i.lastCustomerAt ? Date.parse(i.lastCustomerAt) + WINDOW_MS - t : -1;
  if (held === 'owner' && i.kind === 'business_app') return i.takeovers
    ? { key: 'owner', label: `Owner on phone · until ${until}`, composer: 'takeover', reason: 'The owner is replying from the phone. You can take over.', tone: 'held' }
    : { key: 'owner', label: `Owner on phone · until ${until}`, composer: 'readonly', reason: 'The owner is replying from the phone, and takeovers are off.', tone: 'held' };
  if (held === 'agent' && i.holderName && i.holderName !== i.me) return { key: 'other', label: `${i.holderName} · until ${until}`, composer: 'readonly', reason: `${i.holderName} is replying.`, tone: 'held' };
  if (windowLeft <= 0) return { key: 'template', label: 'Template only', composer: 'template', reason: 'The customer wrote more than 24 hours ago: only a template can be sent.', tone: 'closed' };
  if (held === 'agent') return { key: 'mine', label: `You · until ${until}`, composer: 'free', reason: null, tone: 'mine' };
  return { key: 'open', label: `Open · ${hoursLeft(windowLeft)}`, composer: 'free', reason: null, tone: 'open' };
}

export interface ConnectInput { name: string; branch: string; phone: string; displayName: string }

/** The actions of one network (pure on the stored state, so they are unit-tested without React). */
export function actions(networkId: string, actor: string) {
  const ch = (db: ApiDb, id: string) => { const c = db.channels.find((x) => x.id === id); if (!c) throw new ApiNumError('not_found', 'This channel is no longer here.'); return c; };
  const cv = (db: ApiDb, id: string) => { const c = db.conversations.find((x) => x.id === id); if (!c) throw new ApiNumError('not_found', 'This conversation is no longer here.'); return c; };
  const sendable = (db: ApiDb, c: ApiConversation) => { const chan = ch(db, c.channelId); if (!usable(chan)) throw new ApiNumError('number', 'The number cannot send right now.'); return chan; };
  const holdFor = (c: ApiConversation, who: string) => { c.holder = 'agent'; c.holderName = who; c.holdUntil = new Date(Date.now() + HOLD_MINUTES * 60000).toISOString(); };
  return {
    /** The admin finished Meta's signup in Settings (simulated): business portfolio, WhatsApp Business Account, number verified by code. */
    connect(input: ConnectInput): ApiChannel {
      const name = input.name.trim(); const display = input.displayName.trim(); const phone = input.phone.replace(/[^\d+]/g, '');
      if (!name) throw new ApiNumError('name', 'Name the channel, for example “Shop line”.');
      if (display.length < 3) throw new ApiNumError('display_name', 'Enter the display name customers will see (at least 3 characters).');
      if (phone.replace(/\D/g, '').length < 8) throw new ApiNumError('phone', 'Enter the number to connect.');
      return mutate(networkId, (db) => {
        if (db.channels.some((c) => c.state !== 'disconnected' && c.phone === phone)) throw new ApiNumError('duplicate', 'This number is already connected.');
        const c: ApiChannel = { id: uid('ch'), name, branch: input.branch.trim(), phone, displayName: display, state: 'registering', isDefault: !db.channels.some((x) => x.state !== 'disconnected'),
          connectedAt: now(), connectedBy: actor, businessId: digits(16), wabaId: digits(15), phoneNumberId: digits(15), businessVerified: false,
          quality: 'GREEN', tier: 'TIER_250', catalogId: null, history: [] };
        note(c, `${actor} finished Meta’s signup: WhatsApp Business Account created and the number verified by code.`);
        db.channels.push(c); return c;
      });
    },
    /** 3Dolphins registers the number with a PIN it generates and keeps encrypted (decision 4). Seeds example chats for the concept. */
    registered(id: string) {
      mutate(networkId, (db) => {
        const c = ch(db, id); if (c.state !== 'registering') throw new ApiNumError('state', 'The number is already registered.');
        c.state = 'name_review'; note(c, 'Registered on the WhatsApp Business Platform with a PIN 3Dolphins generated and keeps encrypted. Display name sent to Meta for review.');
        const seed = (last4: string, name: string, minutes: number, text: string, extra: Partial<ApiConversation> = {}): ApiConversation => ({
          id: uid('cv'), channelId: c.id, customerLast4: last4, customerName: name, holder: 'none', holderName: null, holdUntil: null,
          lastCustomerAt: ago(minutes * 60000), waitingSince: ago(minutes * 60000),
          messages: [msg({ at: ago(minutes * 60000), source: 'customer', who: name, text, kind: 'text', tick: null })], ...extra });
        db.conversations.push(
          seed(digits(4), 'Andi', 12, 'Is size M still in stock?'),
          seed(digits(4), 'Sari', 40, 'Can I pick it up today?', { holder: 'agent', holderName: 'Budi', holdUntil: new Date(Date.now() + 35 * 60000).toISOString(), waitingSince: null,
            messages: [msg({ at: ago(40 * 60000), source: 'customer', who: 'Sari', text: 'Can I pick it up today?', kind: 'text', tick: null }),
              msg({ at: ago(25 * 60000), source: 'agent', who: 'Budi', text: 'Yes, until 8 pm. Which branch?', kind: 'text', tick: 'read' })] }),
          seed(digits(4), 'Dewi', 30 * 60, 'Do you deliver to Bekasi?', { waitingSince: ago(30 * 3600000) }),
        );
      });
    },
    reviewName(id: string, approved: boolean) {
      mutate(networkId, (db) => {
        const c = ch(db, id); if (!['name_review', 'name_declined'].includes(c.state)) throw new ApiNumError('state', 'No display name is in review.');
        c.state = approved ? 'connected' : 'name_declined';
        note(c, approved ? `Meta approved the display name “${c.displayName}”.` : `Meta declined the display name “${c.displayName}”. Messages still go out; customers see the number.`);
      });
    },
    renameDisplay(id: string, name: string) {
      if (name.trim().length < 3) throw new ApiNumError('display_name', 'Enter at least 3 characters.');
      mutate(networkId, (db) => { const c = ch(db, id); c.displayName = name.trim(); if (c.state !== 'registering') c.state = 'name_review'; note(c, `Display name changed to “${c.displayName}” and sent for review.`); });
    },
    setQuality(id: string, q: Quality) { mutate(networkId, (db) => { const c = ch(db, id); c.quality = q; note(c, `Quality rating changed to ${QUALITY_LABEL[q]}.`); }); },
    verifyBusiness(id: string) { mutate(networkId, (db) => { const c = ch(db, id); c.businessVerified = true; c.tier = 'TIER_1K'; note(c, 'Business verified by Meta: messaging limit raised to 1,000 customers a day.'); }); },
    restrict(id: string, on: boolean) {
      mutate(networkId, (db) => { const c = ch(db, id); if (on) { c.state = 'restricted'; note(c, 'Meta restricted the number: it cannot send until Meta lifts it.'); } else { c.state = 'connected'; note(c, 'Meta lifted the restriction.'); } });
    },
    setDefault(id: string) { mutate(networkId, (db) => { db.channels.forEach((c) => { c.isDefault = c.id === id; }); note(ch(db, id), 'Made the default channel for commerce.'); }); },
    setBranch(id: string, branch: string) { mutate(networkId, (db) => { const c = ch(db, id); c.branch = branch.trim(); note(c, branch.trim() ? `Tagged to branch ${branch.trim()}.` : 'Branch tag removed.'); }); },
    linkCatalog(id: string, catalogId: string | null) {
      mutate(networkId, (db) => {
        const c = ch(db, id); if (!usable(c)) throw new ApiNumError('state', 'Register the number before connecting a catalog.');
        c.catalogId = catalogId; note(c, catalogId ? 'Catalog connected to the WhatsApp Business Account and shown in the chat.' : 'Catalog disconnected.');
      });
    },
    disconnect(id: string) {
      mutate(networkId, (db) => {
        const c = ch(db, id); c.state = 'disconnected'; c.catalogId = null; note(c, `Disconnected by ${actor}. The number stays in the business’s Meta account until deleted there.`);
        if (c.isDefault) { c.isDefault = false; const next = db.channels.find((x) => x.state !== 'disconnected'); if (next) next.isDefault = true; }
      });
    },

    // ---- Conversations on a channel (simulated)
    reply(convId: string, text: string, me: string) {
      if (!text.trim()) throw new ApiNumError('empty', 'Write a reply first.');
      mutate(networkId, (db) => {
        const c = cv(db, convId); sendable(db, c);
        const s = replyState({ kind: 'business_api', holder: c.holder, holderName: c.holderName, holdUntil: c.holdUntil, me, lastCustomerAt: c.lastCustomerAt, numberOk: true, repliesOn: true, takeovers: true });
        if (s.composer !== 'free') throw new ApiNumError(s.key, s.reason || 'Not sent.');
        c.messages.push(msg({ at: now(), source: 'console', who: me, text: text.trim(), kind: 'text', tick: 'delivered' }));
        holdFor(c, me); c.waitingSince = null;
      });
    },
    sendTemplate(convId: string, name: string, me: string) {
      mutate(networkId, (db) => {
        const c = cv(db, convId); sendable(db, c);
        if (!TEMPLATES.includes(name)) throw new ApiNumError('template', 'Choose a template.');
        c.messages.push(msg({ at: now(), source: 'console', who: me, text: name, kind: 'template', tick: 'delivered' }));
        holdFor(c, me); c.waitingSince = null;
      });
    },
    sendProduct(convId: string, product: string, me: string) {
      mutate(networkId, (db) => {
        const c = cv(db, convId); const chan = sendable(db, c);
        if (!chan.catalogId) throw new ApiNumError('catalog', 'Connect a catalog to this channel first.');
        c.messages.push(msg({ at: now(), source: 'console', who: me, text: product, kind: 'product', tick: 'delivered' }));
        holdFor(c, me); c.waitingSince = null;
      });
    },
    release(convId: string, me: string) {
      mutate(networkId, (db) => { const c = cv(db, convId); if (c.holder === 'none') throw new ApiNumError('not_held', 'This conversation is no longer held.');
        c.messages.push(msg({ at: now(), source: 'console', who: me, text: `${me} released the conversation`, kind: 'event', tick: null })); c.holder = 'none'; c.holderName = null; c.holdUntil = null; });
    },
    // Simulate buttons: what customers, other agents and time do
    customerWrites(convId: string, text: string) {
      mutate(networkId, (db) => { const c = cv(db, convId); c.messages.push(msg({ at: now(), source: 'customer', who: c.customerName, text, kind: 'text', tick: null })); c.lastCustomerAt = now(); c.waitingSince ||= now(); });
    },
    otherAgentReplies(convId: string, name: string) {
      mutate(networkId, (db) => { const c = cv(db, convId); c.messages.push(msg({ at: now(), source: 'agent', who: name, text: 'I’ll take this one.', kind: 'text', tick: 'delivered' })); holdFor(c, name); c.waitingSince = null; });
    },
    windowCloses(convId: string) {
      mutate(networkId, (db) => { const c = cv(db, convId); c.lastCustomerAt = ago(WINDOW_MS + 60000); c.holder = 'none'; c.holderName = null; c.holdUntil = null; });
    },
    reset() { save(networkId, empty()); },
  };
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** The network's Business API channels and their conversations, re-rendered on every change. */
export function useApiChannels(networkId: string, actor: string) {
  const db = useSyncExternalStore(subscribe, () => load(networkId));
  return { db, ...actions(networkId, actor) };
}

/** Test hook: forget the cached state of every network. */
export function __resetForTests() { cache.clear(); }
