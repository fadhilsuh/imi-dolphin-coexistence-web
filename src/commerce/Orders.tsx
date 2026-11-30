// Orders customers send from a catalog in WhatsApp (an inbound `order` message), and the product a customer asks about ("Message
// business" on a product). Service: GET /api/console/networks/:id/commerce/orders, POST …/orders/:id/status (lib/coex/orders.js); in a
// thread they ride on the message (lib/coex/views.js). Product names come from this browser's catalogs when the SKU is known there.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from '../coex/common';
import { useCommerce } from './store';
import { money, plural } from './ui';

export type OrderStatus = 'received' | 'confirmed' | 'paid' | 'cancelled';
export type CheckoutStatus = 'sent' | 'paid' | 'failed' | 'expired' | 'cancelled';
export interface Checkout { id: string; orderId: string; status: CheckoutStatus; partner: { id: string; name: string }; link: string; amount: number | null; currency: string | null; createdBy: string; createdAt: string; updatedAt: string }
export interface Partner { id: string; name: string; checkoutUrlTemplate: string; state: 'active' | 'disabled'; isDefault: boolean; createdBy: string; createdAt: string; eventsUrl: string }
export interface OrderItem { sku: string; quantity: number; unitPrice: number | null; currency: string | null }
export interface ThreadOrder { id: string | null; status: OrderStatus | null; catalogId: string | null; note: string | null; items: OrderItem[]; total: number | null; currency: string | null; itemCount: number; checkout?: Checkout | null }
export interface Order { id: string; receivedAt: string; status: OrderStatus; statusBy: string | null; statusAt: string | null; catalogId: string | null; items: OrderItem[]; itemCount: number;
  total: number | null; currency: string | null; conversation: { id: string; customerLast4: string }; number: { id: string; name: string; kind: string }; checkout: Checkout | null }

export const ORDER_STATUS: Record<OrderStatus, string> = { received: 'New', confirmed: 'Confirmed', paid: 'Paid', cancelled: 'Cancelled' };
const BADGE: Record<OrderStatus, string> = { received: 'badge badge-syncing', confirmed: 'badge badge-syncing', paid: 'badge badge-connected', cancelled: 'badge' };
export const OrderBadge = ({ s }: { s: OrderStatus }) => <span className={BADGE[s]}>{ORDER_STATUS[s]}</span>;
const CHECKOUT_TEXT: Record<CheckoutStatus, string> = { sent: 'Checkout link sent', paid: 'Paid', failed: 'Payment failed', expired: 'Checkout expired', cancelled: 'Checkout cancelled' };
/** One line on where the checkout stands, as the partner last reported it. */
export const CheckoutLine = ({ c }: { c: Checkout }) => <span className={`checkout-line checkout-${c.status}`}><Icon name={c.status === 'paid' ? 'check' : c.status === 'sent' ? 'link' : 'alert'} size={12} />
  {CHECKOUT_TEXT[c.status]} · {c.partner.name}</span>;
/** A new link can go out for a new or confirmed order whose last checkout did not end in a payment or is not still open. */
const canSendCheckout = (status: OrderStatus | null, c: Checkout | null | undefined) => !!status && ['received', 'confirmed'].includes(status) && (!c || ['failed', 'expired', 'cancelled'].includes(c.status));
/** The send rule's refusals, in words (lib/coex/views.js consoleSend). */
const SEND_ERROR: Record<string, string> = {
  no_access: 'Open the conversation first: the link is sent as a message in it.', window_closed: 'The 24-hour window is closed, so WhatsApp allows only a template now.',
  takeover_needed: 'The owner is handling this chat. Take over in the conversation first.', takeovers_off: 'The owner is handling this chat, and takeovers are off.',
  replies_off: 'Console replies are turned off for this network.', not_connected: 'The number is not connected.',
};
const sendError = (e: unknown) => { const x = e as ApiError; return SEND_ERROR[x.code] || (x.code === 'meta_refused' && (x.body as { reason?: string }).reason) || x.message || 'Not sent. Try again.'; };

/** The product's name from this network's catalogs here (by Meta catalog and SKU), or null. */
export function useProductName() {
  const { networkId } = useNet(); const { db } = useCommerce(networkId);
  return (catalogId: string | null, sku: string) => {
    const cats = new Set(db.catalogs.filter((c) => !catalogId || c.metaCatalogId === catalogId).map((c) => c.id));
    return db.products.find((p) => cats.has(p.catalogId) && p.sku === sku)?.title || null;
  };
}

/** In a thread: the cart a customer sent, with its note and status. */
export function OrderCard({ order, onChanged }: { order: ThreadOrder; onChanged?: () => void }) {
  const { networkId } = useNet(); const name = useProductName();
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [sending, setSending] = useState(false);
  const set = async (status: OrderStatus) => {
    if (!order.id) return; setBusy(true); setError(null);
    try { await api('POST', `/api/console/networks/${networkId}/commerce/orders/${order.id}/status`, { status }); onChanged?.(); }
    catch (e) { setError((e as ApiError).message || 'Not changed. Try again.'); } finally { setBusy(false); }
  };
  return <div className="order-card">
    <div className="order-head"><span className="row"><Icon name="cart" size={14} /><b>Order · {plural(order.itemCount, 'item')}</b></span>{order.status && <OrderBadge s={order.status} />}</div>
    <ul className="order-lines">{order.items.map((x) => <li key={x.sku}>
      <span className="order-name">{name(order.catalogId, x.sku) || <span className="mono">{x.sku}</span>}<span className="sub">{x.quantity} × {x.unitPrice === null ? 'no price' : money(x.unitPrice, x.currency || 'IDR')}</span></span>
      <span className="order-amount">{x.unitPrice === null ? '' : money(x.quantity * x.unitPrice, x.currency || 'IDR')}</span></li>)}</ul>
    <div className="order-total"><span>Total</span><b>{order.total === null ? 'Not one currency' : money(order.total, order.currency || 'IDR')}</b></div>
    {order.note && <p className="order-note">“{order.note}”</p>}
    {order.checkout && <CheckoutLine c={order.checkout} />}
    {order.id && order.status !== 'cancelled' && order.status !== 'paid' && <div className="order-actions">
      {canSendCheckout(order.status, order.checkout) && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => setSending(true)}><Icon name="link" size={14} />Send checkout link</button>}
      {order.status === 'received' && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => set('confirmed')}>Confirm</button>}
      <button className="btn btn-secondary btn-sm btn-danger" disabled={busy} onClick={() => set('cancelled')}>Cancel order</button>
      <Link className="owner-link" to={`/n/${networkId}/commerce/orders`}>All orders</Link></div>}
    {error && <p className="field-error" role="alert">{error}</p>}
    {sending && order.id && <SendCheckoutDialog orderId={order.id} total={order.total === null ? null : money(order.total, order.currency || 'IDR')} onClose={() => setSending(false)} onSent={() => { setSending(false); onChanged?.(); }} />}
  </div>;
}

/** In a thread: the product a customer asked about. */
export function ReferredProduct({ p }: { p: { catalogId: string | null; sku: string } }) {
  const name = useProductName();
  return <p className="chat-referred"><Icon name="tag" size={12} />About {name(p.catalogId, p.sku) || <span className="mono">{p.sku}</span>}</p>;
}

export function Orders() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Orders · 3Dolphins`);
  const [status, setStatus] = useState<'' | OrderStatus>('');
  const { data, failed, reload } = useLoad<{ rows: Order[]; counts: Record<OrderStatus, number> }>(`/api/console/networks/${networkId}/commerce/orders${status ? `?status=${status}` : ''}`);
  const name = useProductName(); const { toast, node } = useToast(); const [partners, setPartners] = useState(false);
  const set = async (o: Order, s: OrderStatus) => {
    try { await api('POST', `/api/console/networks/${networkId}/commerce/orders/${o.id}/status`, { status: s }); toast(s === 'confirmed' ? 'Order confirmed.' : 'Order cancelled.'); reload(); }
    catch (e) { toast((e as ApiError).message || 'Not changed. Try again.'); }
  };
  const total = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;
  return <section className="page">
    <header className="page-header"><div><h1 className="h1">Orders</h1>
      <p className="muted">Carts customers send from your catalog in WhatsApp. Open the conversation to reply and send the checkout link; the partner reports the payment.</p></div>
      <div className="row"><button className="btn btn-secondary" onClick={() => setPartners(true)}><Icon name="plug" />Checkout partners</button></div></header>
    {failed ? <LoadError view="the orders" retry={reload} /> : !data ? <Loading /> : <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
        <Select variant="filter" label="Status" aria-label="Status" value={status} onChange={(v) => setStatus(v as '' | OrderStatus)}
          options={[{ value: '', label: 'All orders', meta: total }, ...(['received', 'confirmed', 'paid', 'cancelled'] as OrderStatus[]).map((s) => ({ value: s, label: ORDER_STATUS[s], meta: data.counts[s] }))]} />
      </div>
      {data.rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="cart" size={20} /></span><strong>{status ? 'No orders here.' : 'No orders yet.'}</strong>
        <p>When a customer sends a cart from your catalog on a Business API number, it shows here.</p></div>
        : <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Received</th><th>Customer</th><th>Items</th><th className="num">Total</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{data.rows.map((o) => <tr key={o.id}>
            <td className="nowrap">{timeText(o.receivedAt)}</td>
            <td className="nowrap"><Link className="owner-link" to={`/n/${networkId}/conversations/${o.conversation.id}`}>Customer …{o.conversation.customerLast4}</Link><span className="sub">{o.number.name}</span></td>
            <td>{o.items.slice(0, 3).map((x) => <span key={x.sku} className="block">{x.quantity} × {name(o.catalogId, x.sku) || <span className="mono">{x.sku}</span>}</span>)}
              {o.items.length > 3 && <span className="sub">and {plural(o.items.length - 3, 'more line')}</span>}</td>
            <td className="num nowrap">{o.total === null ? '—' : money(o.total, o.currency || 'IDR')}</td>
            <td><OrderBadge s={o.status} />{o.checkout ? <span className="block"><CheckoutLine c={o.checkout} /></span> : o.statusBy && <span className="sub">{o.statusBy}</span>}</td>
            <td className="row-end">{o.status === 'received' && <button className="btn btn-secondary btn-sm" onClick={() => set(o, 'confirmed')}>Confirm</button>}
              {!['cancelled', 'paid'].includes(o.status) && <button className="btn btn-secondary btn-sm btn-danger" onClick={() => set(o, 'cancelled')}>Cancel</button>}</td>
          </tr>)}</tbody></table></div>}
    </section>}
    {partners && <PartnersDialog onClose={() => setPartners(false)} />}
    {node}
  </section>;
}

/** Send the checkout link: the partner (the default first) and the message; the service adds the Pay button with the link. */
function SendCheckoutDialog({ orderId, total, onClose, onSent }: { orderId: string; total: string | null; onClose: () => void; onSent: () => void }) {
  const { networkId } = useNet();
  const { data, failed, reload } = useLoad<{ rows: Partner[] }>(`/api/console/networks/${networkId}/commerce/checkout-partners`);
  const active = (data?.rows || []).filter((p) => p.state === 'active');
  const [partnerId, setPartnerId] = useState(''); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!partnerId && active.length) setPartnerId((active.find((p) => p.isDefault) || active[0]).id); }, [active, partnerId]);
  const send = async () => {
    setBusy(true); setError(null);
    try { await api('POST', `/api/console/networks/${networkId}/commerce/orders/${orderId}/checkout`, { partnerId, text: text.trim() || undefined, requestKey: `chk-${orderId}-${Date.now()}` }); onSent(); }
    catch (e) { setError(sendError(e)); setBusy(false); }
  };
  return <Dialog title="Send checkout link" onClose={onClose}><div className="stack">
    {failed ? <LoadError view="the partners" retry={reload} /> : !data ? <Loading /> : !active.length
      ? <div className="alert alert-info" role="status"><strong>No checkout partner yet.</strong><span>An admin adds one in Commerce → Orders → Checkout partners.</span></div> : <>
      <p className="muted">The customer gets a message with a Pay button that opens the partner's checkout{total ? ` for ${total}` : ''}. 3Dolphins never sees the payment.</p>
      {active.length > 1 && <div className="field"><span id="ck-p">Partner</span><Select aria-labelledby="ck-p" value={partnerId} onChange={setPartnerId} options={active.map((p) => ({ value: p.id, label: `${p.name}${p.isDefault ? ' (default)' : ''}` }))} /></div>}
      <div className="field"><label htmlFor="ck-text">Message <span className="muted">(optional)</span></label>
        <textarea id="ck-text" rows={3} maxLength={1024} value={text} onChange={(e) => setText(e.target.value)} placeholder="Here is the checkout for your order. Tap Pay now to finish." /></div></>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={send} disabled={busy || !partnerId} aria-busy={busy || undefined}>{busy ? 'Sending…' : 'Send link'}</button></div>
  </div></Dialog>;
}

/** Checkout partners: any shop or gateway that opens a checkout from a URL and reports the result back, signed. Admins manage them. */
function PartnersDialog({ onClose }: { onClose: () => void }) {
  const { networkId, role } = useNet(); const admin = role === 'admin';
  const base = `/api/console/networks/${networkId}/commerce/checkout-partners`;
  const { data, failed, reload } = useLoad<{ rows: Partner[]; placeholders: string[] }>(base);
  const [adding, setAdding] = useState(false); const [f, setF] = useState({ name: '', checkoutUrlTemplate: '' });
  const [shown, setShown] = useState<{ partner: Partner; secret: string } | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setError(null); try { await fn(); reload(); } catch (e) { setError((e as ApiError).message || 'Not saved. Try again.'); } finally { setBusy(false); } };
  const add = (e: React.FormEvent) => { e.preventDefault(); act(async () => { setShown(await api<{ partner: Partner; secret: string }>('POST', base, f)); setAdding(false); setF({ name: '', checkoutUrlTemplate: '' }); }); };
  return <Dialog title="Checkout partners" wide onClose={onClose}><div className="stack">
    <p className="muted">A partner is any shop or payment page that opens a checkout from a link. 3Dolphins fills in the link per order, and the partner reports paid, failed, expired or cancelled back, signed with its secret.</p>
    {shown && <div className="alert alert-info secret-box" role="status"><strong>Give these to {shown.partner.name}. The secret is shown only now.</strong>
      <span>Report address: <code>{shown.partner.eventsUrl}</code></span><span>Signing secret: <code>{shown.secret}</code></span>
      <span className="muted">Each report is a JSON POST {'{ eventId, checkoutId, type, partnerRef?, amount?, currency? }'} with the header X-3Dolphins-Signature: sha256=HMAC-SHA256(body, secret).</span>
      <button className="btn btn-secondary btn-sm" onClick={() => setShown(null)}>I have saved it</button></div>}
    {failed ? <LoadError view="the partners" retry={reload} /> : !data ? <Loading /> : data.rows.length === 0 && !adding ? <p className="muted">No partner yet.</p>
      : <ul className="fig-list">{data.rows.map((p) => <li key={p.id} className="fig-row">
        <span className="fig-icon"><Icon name="plug" /></span>
        <span className="fig-label"><span className="row"><b>{p.name}</b>{p.isDefault && <span className="role-chip">Default</span>}{p.state === 'disabled' && <span className="badge">Disabled</span>}</span>
          <span className="sub mono">{p.checkoutUrlTemplate}</span></span>
        {admin && <span className="row">
          {p.state === 'active' && !p.isDefault && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(() => api('PATCH', `${base}/${p.id}`, { isDefault: true }))}>Make default</button>}
          <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => setShown(await api<{ partner: Partner; secret: string }>('POST', `${base}/${p.id}/secret`)))}>New secret</button>
          <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(() => api('PATCH', `${base}/${p.id}`, { state: p.state === 'active' ? 'disabled' : 'active' }))}>{p.state === 'active' ? 'Disable' : 'Enable'}</button></span>}
      </li>)}</ul>}
    {admin && (adding ? <form className="stack" onSubmit={add}>
      <div className="field"><label htmlFor="cp-name">Partner name</label><input id="cp-name" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Prima web shop" required /></div>
      <div className="field"><label htmlFor="cp-url">Checkout address</label><input id="cp-url" value={f.checkoutUrlTemplate} onChange={(e) => setF({ ...f, checkoutUrlTemplate: e.target.value })} placeholder="https://shop.example/checkout?ref={checkoutId}&items={items}" required />
        <span className="hint">Must start with https:// and contain {'{checkoutId}'}. Also available: {(data?.placeholders || []).filter((x) => x !== 'checkoutId').map((x) => `{${x}}`).join(', ')}.</span></div>
      <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>Add partner</button></div>
    </form> : <div className="row"><button className="btn btn-secondary" onClick={() => { setAdding(true); setShown(null); }}><Icon name="plus" />Add partner</button></div>)}
    {!admin && <p className="hint">Admins add and change partners.</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div></Dialog>;
}
