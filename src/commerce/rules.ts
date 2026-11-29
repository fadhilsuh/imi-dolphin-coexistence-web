// Meta platform rules for product messages (BRD §7.1, §9) and the pre-send check (FR-MSG-01, -03). A failed check blocks sending and
// no role can force it (rule 7.2). Partner selection for checkout (FR-CHK-02, -06).
import type { Catalog, Channel, Connection, Conversation, InstagramLink, MessageKind, Partner, PartnerRule, Product } from './types';
import { CHANNEL_LABEL } from './types';

export const HOUR = 3600_000;
export const WINDOW_HOURS = 24;
/** Messenger / Instagram Human Agent tag: manual replies up to 7 days (not product messages, which are promotional). */
export const HUMAN_AGENT_HOURS = 24 * 7;

/** Which message kinds a channel offers and how many products each takes (min, max). */
export const KINDS: Record<Channel, { kind: MessageKind; min: number; max: number; label: string; hint: string }[]> = {
  whatsapp: [
    { kind: 'single', min: 1, max: 1, label: 'Single product', hint: 'One product with its image, price and a View button.' },
    { kind: 'multi', min: 2, max: 30, label: 'Multi-product', hint: 'Up to 30 products in one list with a header.' },
    { kind: 'catalog', min: 0, max: 1, label: 'Catalog', hint: 'Opens the whole catalog. Pick one product as the thumbnail (optional).' },
  ],
  messenger: [{ kind: 'template', min: 1, max: 10, label: 'Product template', hint: 'A carousel of up to 10 products from the Page’s catalog.' }],
  instagram: [{ kind: 'template', min: 1, max: 10, label: 'Product template', hint: 'One product or a carousel of up to 10.' }],
};
export const limitFor = (channel: Channel, kind: MessageKind) => KINDS[channel].find((k) => k.kind === kind) || KINDS[channel][0];

export interface WindowState { open: boolean; hoursLeft: number; hoursSince: number; humanAgent: boolean }
/** The customer service window of a conversation, from its last inbound message (Assumption §10: needs that timestamp from the inbox). */
export function windowOf(c: Pick<Conversation, 'channel' | 'lastInboundAt'>, now = Date.now()): WindowState {
  const since = (now - Date.parse(c.lastInboundAt)) / HOUR;
  return { open: since < WINDOW_HOURS, hoursLeft: Math.max(0, WINDOW_HOURS - since), hoursSince: since,
    humanAgent: c.channel !== 'whatsapp' && since >= WINDOW_HOURS && since < HUMAN_AGENT_HOURS };
}
export const windowText = (w: WindowState) => {
  if (w.open) return w.hoursLeft < 1 ? `Open · ${Math.max(1, Math.round(w.hoursLeft * 60))} min left` : `Open · ${Math.floor(w.hoursLeft)} h left`;
  const ago = w.hoursSince - WINDOW_HOURS;
  return `Closed ${ago < 24 ? `${Math.max(1, Math.floor(ago))} h` : `${Math.floor(ago / 24)} d`} ago`;
};

/** Why a product cannot go into a message on this channel, or null when it can (FR-MSG-01: shown disabled with the reason). */
export function productBlock(p: Product, channel: Channel, conn: Connection): string | null {
  if (p.archived) return 'Archived';
  if (p.publish === 'not_published' || p.publish === 'publishing') return 'Not published to Meta';
  if (p.publish === 'failed') return 'Publishing failed';
  if (p.publish === 'delete_pending' || p.publish === 'deleted') return 'Being removed from Meta';
  if (p.review === 'rejected') return 'Rejected by Meta review';
  if (p.review === 'pending') return 'Waiting for Meta review';
  const asset = conn.assets[channel];
  if (!asset || asset.catalogId !== p.catalogId) return `Its catalog is not linked to ${CHANNEL_LABEL[channel]}`;
  return null;
}

export interface Check { id: 'token' | 'channel' | 'catalog' | 'window' | 'items' | 'eligible' | 'text'; ok: boolean; text: string }
/** Every pre-send check, in the order the person reads them. Sending needs all of them to pass. */
/** The Instagram account's settings; data saved before Settings had an Instagram section gets both uses on. Null when none is connected. */
export function igLink(conn: Connection): InstagramLink | null {
  if (!conn.assets.instagram) return null;
  return conn.instagram ?? { accountType: 'business', followers: 0, dms: true, products: true, connectedAt: conn.connectedAt || new Date(0).toISOString(), connectedBy: conn.connectedBy || '' };
}

export function sendChecks(args: { conn: Connection; conversation: Conversation | null; kind: MessageKind; products: Product[]; catalog: Catalog | null;
  header: string; body: string; now?: number }): Check[] {
  const { conn, conversation: c, kind, products, catalog, header, body } = args;
  const out: Check[] = [];
  const tokenOk = conn.status === 'connected' && !!conn.tokenExpiresAt && Date.parse(conn.tokenExpiresAt) > (args.now ?? Date.now());
  out.push({ id: 'token', ok: tokenOk, text: tokenOk ? 'Meta connection is valid' : 'Meta connection has expired. An admin must re-authorize it.' });
  if (!c) { out.push({ id: 'channel', ok: false, text: 'Choose a conversation' }); return out; }
  const asset = conn.assets[c.channel];
  const igOff = c.channel === 'instagram' && !!asset && igLink(conn)?.products === false;
  out.push({ id: 'channel', ok: !!asset && !igOff, text: igOff ? 'Product messages from Instagram are turned off in Settings'
    : asset ? `${CHANNEL_LABEL[c.channel]} account is linked (${asset.name})` : `No ${CHANNEL_LABEL[c.channel]} account is linked` });
  const linked = !!asset && !!catalog && asset.catalogId === catalog.id;
  out.push({ id: 'catalog', ok: linked, text: linked ? `Catalog “${catalog!.name}” is linked to this ${c.channel === 'whatsapp' ? 'WhatsApp Business Account' : 'account'}`
    : catalog ? `Catalog “${catalog.name}” is not linked to this ${CHANNEL_LABEL[c.channel]} account` : 'Choose a catalog' });
  const w = windowOf(c, args.now);
  out.push({ id: 'window', ok: w.open, text: w.open ? `Inside the 24-hour window (${windowText(w).replace('Open · ', '')})`
    : c.channel === 'whatsapp' ? 'Outside the 24-hour window: only an approved template can be sent (Phase 2)'
      : `Outside the 24-hour window: product messages are promotional${w.humanAgent ? ' (the Human Agent tag covers manual replies only)' : ''}` });
  const lim = limitFor(c.channel, kind);
  const n = products.length;
  const itemsOk = n >= lim.min && n <= lim.max;
  out.push({ id: 'items', ok: itemsOk, text: itemsOk ? `${n} of up to ${lim.max} ${lim.max === 1 ? 'product' : 'products'}`
    : n > lim.max ? `${n} products: ${lim.label} takes at most ${lim.max}` : `Pick at least ${lim.min} ${lim.min === 1 ? 'product' : 'products'}` });
  const blocked = products.filter((p) => productBlock(p, c.channel, conn));
  out.push({ id: 'eligible', ok: blocked.length === 0, text: blocked.length ? `${blocked.length} picked ${blocked.length === 1 ? 'product is' : 'products are'} no longer eligible` : 'Every product is published and approved' });
  const needHeader = kind === 'multi'; const needBody = kind === 'multi' || kind === 'catalog';
  const textOk = (!needHeader || !!header.trim()) && (!needBody || !!body.trim()) && header.length <= 60 && body.length <= 1024;
  out.push({ id: 'text', ok: textOk, text: textOk ? 'Message text is complete'
    : header.length > 60 ? 'Header is longer than 60 characters' : body.length > 1024 ? 'Body is longer than 1,024 characters'
      : needHeader && !header.trim() ? 'Multi-product messages need a header' : 'Add the message body' });
  return out;
}

/** Pick the checkout partner (FR-CHK-02): first matching rule whose partner is available, then the default; unavailable → fallback (FR-CHK-06). */
export function pickPartner(rules: PartnerRule[], partners: Partner[], channel: Channel, categories: string[]):
  { partner: Partner | null; rule: PartnerRule | null; fellBack: Partner | null } {
  const byId = new Map(partners.map((p) => [p.id, p]));
  const matches = rules.filter((r) => r.when.kind === 'default' || (r.when.kind === 'channel' && r.when.value === channel)
    || (r.when.kind === 'category' && categories.includes(r.when.value)));
  const ordered = [...matches.filter((r) => r.when.kind !== 'default'), ...matches.filter((r) => r.when.kind === 'default')];
  const first = ordered[0] || null;
  for (const r of ordered) {
    const p = byId.get(r.partnerId);
    if (p && p.available && p.channels.includes(channel)) return { partner: p, rule: r, fellBack: r === first ? null : byId.get(first!.partnerId) || null };
  }
  return { partner: null, rule: null, fellBack: null };
}

export const ruleText = (r: PartnerRule) => (r.when.kind === 'default' ? 'Everything else' : r.when.kind === 'channel' ? `Channel is ${CHANNEL_LABEL[r.when.value]}` : `Category is ${r.when.value}`);
