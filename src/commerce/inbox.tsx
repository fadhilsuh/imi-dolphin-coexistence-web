// Commerce inside the Coexistence conversation view (FR-MSG-06: share products directly from the agent inbox). The Coexistence chat is
// registered with commerce as a WhatsApp conversation; its service window comes from the thread itself, so the same pre-send checks
// apply. Product messages sent here show in the thread, in Product messages and on the Commerce overview.
import { useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { clock } from '../lib/time';
import { useCommerce } from './store';
import { ProductComposer } from './Send';
import type { Conversation, ProductMessage } from './types';
import { KIND_LABEL } from './types';
import { CheckoutBadge, DeliveryBadge, money, plural, Thumb } from './ui';

const H24 = 24 * 3600_000;
export interface CoexChat { id: string; customerName: string | null; customerLast4: string; window: { open: boolean; endsAt: string | null } }

/** The commerce side of one Coexistence conversation: registers it and returns its product messages and checkouts. */
export function useChatCommerce(networkId: string, chat: CoexChat | null) {
  const cm = useCommerce(networkId);
  const conv: Conversation | null = useMemo(() => !chat ? null : ({
    id: `coex_${chat.id}`, channel: 'whatsapp', contact: chat.customerName || `Customer …${chat.customerLast4}`, handle: `…${chat.customerLast4}`,
    // The window ends 24 h after the customer's last message, so that message was at endsAt − 24 h. Closed with no end: long ago.
    lastInboundAt: chat.window.endsAt ? new Date(Date.parse(chat.window.endsAt) - H24).toISOString() : new Date(Date.now() - 2 * H24).toISOString(),
    lastText: '',
  }), [chat]);
  const { upsertConversation } = cm;
  useEffect(() => { if (conv) upsertConversation(conv); }, [conv, upsertConversation]);
  const messages = conv ? cm.db.messages.filter((m) => m.conversationId === conv.id) : [];
  const sessions = conv ? cm.db.sessions.filter((s) => s.conversationId === conv.id) : [];
  return { conv, messages, sessions, db: cm.db };
}

/** "Share products" from the conversation: the same composer as Commerce → Send products, without the conversation picker. */
export function ShareProducts({ conv, ownerHolds, onClose, onSent }: { conv: Conversation; ownerHolds: string | null; onClose: () => void; onSent: (m: ProductMessage) => void }) {
  return <Dialog title={`Share products with ${conv.contact}`} wide onClose={onClose}>
    {ownerHolds && <div className="alert alert-warning"><Icon name="phone" /><span>{ownerHolds} is handling this chat from the phone. Sharing products takes over, the same as a reply.</span></div>}
    <div className="share-grid"><ProductComposer conv={conv} showHeader={false} onSent={onSent} /></div>
  </Dialog>;
}

/** A product message in the thread: sent from the platform, with product rows and Meta's delivery status. */
export function ProductBubble({ networkId, m }: { networkId: string; m: ProductMessage }) {
  const { db } = useCommerce(networkId);
  const products = m.productIds.flatMap((id) => db.products.filter((p) => p.id === id));
  const catalog = db.catalogs.find((c) => c.id === m.catalogId);
  return <li className="chat-msg chat-platform chat-product is-first"><span className="chat-label">{KIND_LABEL[m.kind]} · {m.sentBy}</span>
    <div className="chat-bubble">
      {m.header && <p className="chat-strong">{m.header}</p>}
      {m.body && <p>{m.body}</p>}
      <ul className="chat-products">{products.slice(0, 4).map((p) => <li key={p.id}><Thumb title={p.title} category={p.category} size={36} />
        <span><b>{p.title}</b><span>{money(p.price, p.currency)}</span></span></li>)}
        {m.kind === 'catalog' && !products.length && <li><span className="thumb tone-3" style={{ width: 36, height: 36 }}><Icon name="grid" size={16} /></span><span><b>{catalog?.name}</b><span>Whole catalog</span></span></li>}
        {products.length > 4 && <li className="chat-more">+{products.length - 4} more</li>}</ul>
      <span className="chat-meta"><DeliveryBadge s={m.status} />{m.error && <span>{m.error.code}</span>}<time className="chat-time" dateTime={m.createdAt}>{clock(m.createdAt)}</time></span>
    </div></li>;
}

/** Details column: what was shared in this chat and any checkouts started from it. */
export function ProductsSideBlock({ networkId, conv, messages, sessions, onShare }: { networkId: string; conv: Conversation | null; messages: ProductMessage[]; sessions: ReturnType<typeof useChatCommerce>['sessions']; onShare: (() => void) | null }) {
  const shared = new Set(messages.flatMap((m) => m.productIds)).size;
  const delivered = messages.some((m) => m.status === 'delivered' || m.status === 'read');
  return <section><h2>Products</h2>
    <p className={messages.length ? '' : 'muted'}>{messages.length ? `${plural(shared, 'product')} shared in ${plural(messages.length, 'message')}` : 'Nothing shared yet.'}</p>
    {sessions.length > 0 && <ul className="chat-list">{sessions.slice(0, 3).map((s) => <li key={s.id}><span className="mono">{s.id}</span><CheckoutBadge s={s.status} /></li>)}</ul>}
    <div className="chat-actions">{onShare && <button type="button" className="btn btn-secondary btn-sm" onClick={onShare}><Icon name="tag" size={14} />Share products</button>}
      {conv && delivered && <Link className="btn btn-secondary btn-sm" to={`/n/${networkId}/commerce/checkout?new=1&c=${conv.id}`}><Icon name="cart" size={14} />Start checkout</Link>}</div>
  </section>;
}
