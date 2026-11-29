// The reply state (connection-types doc, "Conversations"): one rule that says who can reply to a conversation now, and how. The list,
// the conversation header and the reply box all show its answer. Used by the Business API conversations (next step) and, once the
// list answer carries the window's end, by members' conversations. The real answer comes from the service's send rule
// (lib/coex/sendrule.js); this is its console-side mirror.
const WINDOW_MS = 24 * 3600000;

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

