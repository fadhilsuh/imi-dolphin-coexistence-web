// Orders customers send from a catalog in WhatsApp (an inbound `order` message), and the product a customer asks about ("Message
// business" on a product). Service: GET /api/console/networks/:id/commerce/orders, POST …/orders/:id/status (lib/coex/orders.js); in a
// thread they ride on the message (lib/coex/views.js). Product names come from this browser's catalogs when the SKU is known there.
import { useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from '../coex/common';
import { useCommerce } from './store';
import { money, plural } from './ui';

export type OrderStatus = 'received' | 'confirmed' | 'cancelled';
export interface OrderItem { sku: string; quantity: number; unitPrice: number | null; currency: string | null }
export interface ThreadOrder { id: string | null; status: OrderStatus | null; catalogId: string | null; note: string | null; items: OrderItem[]; total: number | null; currency: string | null; itemCount: number }
export interface Order { id: string; receivedAt: string; status: OrderStatus; statusBy: string | null; statusAt: string | null; catalogId: string | null; items: OrderItem[]; itemCount: number;
  total: number | null; currency: string | null; conversation: { id: string; customerLast4: string }; number: { id: string; name: string; kind: string } }

export const ORDER_STATUS: Record<OrderStatus, string> = { received: 'New', confirmed: 'Confirmed', cancelled: 'Cancelled' };
const BADGE: Record<OrderStatus, string> = { received: 'badge badge-syncing', confirmed: 'badge badge-connected', cancelled: 'badge' };
export const OrderBadge = ({ s }: { s: OrderStatus }) => <span className={BADGE[s]}>{ORDER_STATUS[s]}</span>;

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
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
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
    {order.id && order.status !== 'cancelled' && <div className="order-actions">
      {order.status === 'received' && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => set('confirmed')}>Confirm</button>}
      <button className="btn btn-secondary btn-sm btn-danger" disabled={busy} onClick={() => set('cancelled')}>Cancel order</button>
      <Link className="owner-link" to={`/n/${networkId}/commerce/orders`}>All orders</Link></div>}
    {error && <p className="field-error" role="alert">{error}</p>}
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
  const name = useProductName(); const { toast, node } = useToast();
  const set = async (o: Order, s: OrderStatus) => {
    try { await api('POST', `/api/console/networks/${networkId}/commerce/orders/${o.id}/status`, { status: s }); toast(s === 'confirmed' ? 'Order confirmed.' : 'Order cancelled.'); reload(); }
    catch (e) { toast((e as ApiError).message || 'Not changed. Try again.'); }
  };
  const total = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;
  return <section className="page">
    <header className="page-header"><div><h1 className="h1">Orders</h1>
      <p className="muted">Carts customers send from your catalog in WhatsApp. Open the conversation to reply; confirm or cancel the order here or there.</p></div></header>
    {failed ? <LoadError view="the orders" retry={reload} /> : !data ? <Loading /> : <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
        <Select variant="filter" label="Status" aria-label="Status" value={status} onChange={(v) => setStatus(v as '' | OrderStatus)}
          options={[{ value: '', label: 'All orders', meta: total }, ...(['received', 'confirmed', 'cancelled'] as OrderStatus[]).map((s) => ({ value: s, label: ORDER_STATUS[s], meta: data.counts[s] }))]} />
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
            <td><OrderBadge s={o.status} />{o.statusBy && <span className="sub">{o.statusBy}</span>}</td>
            <td className="row-end">{o.status === 'received' && <button className="btn btn-secondary btn-sm" onClick={() => set(o, 'confirmed')}>Confirm</button>}
              {o.status !== 'cancelled' && <button className="btn btn-secondary btn-sm btn-danger" onClick={() => set(o, 'cancelled')}>Cancel</button>}</td>
          </tr>)}</tbody></table></div>}
    </section>}
    {node}
  </section>;
}
