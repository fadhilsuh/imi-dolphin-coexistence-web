// Product message history and delivery status (FR-MSG-05, FR-OPS-02): every send with its Meta webhook trail; retry for temporary failures.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { StatCard } from '../components/ui/stat-card-clean';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { clock } from '../lib/time';
import { useNet, useTitle, useToast } from '../coex/common';
import { CommerceError, useCommerce, useNow } from './store';
import type { Channel, DeliveryStatus, ProductMessage } from './types';
import { CHANNEL_LABEL, DELIVERY_LABEL, KIND_LABEL } from './types';
import { ago, ChannelMark, ConceptNote, DeliveryBadge, plural, SourceTag } from './ui';

export function Messages() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Product messages · 3Dolphins`);
  const cm = useCommerce(networkId); const { db } = cm; useNow(5000);
  const [q, setQ] = useSearchParams(); const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n, { replace: true }); };
  const [open, setOpen] = useState<string | null>(null); const { toast, node } = useToast();
  const ch = q.get('channel') || ''; const st = q.get('status') || '';
  const rows = [...db.messages].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).filter((m) => (!ch || m.channel === ch) && (!st || (st === 'pending' ? ['submitted', 'sent'].includes(m.status) : st === 'delivered' ? ['delivered', 'read'].includes(m.status) : m.status === st)));
  const count = (f: (m: ProductMessage) => boolean) => db.messages.filter(f).length;
  const conv = (id: string) => db.conversations.find((c) => c.id === id);
  const retry = async (id: string) => { try { await cm.retryMessage(id); toast('Sent again. Waiting for Meta.'); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Could not retry.'); } };
  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Product messages</h1><ConceptNote /></div><p className="muted">Every product message, with the delivery status Meta reports back.</p></div>
      <Link className="btn btn-primary" to={`/n/${networkId}/commerce/send`}><Icon name="send" />Send products</Link></header>
    <div className="kpis kpis-4">
      <StatCard label="Submitted" icon={<Icon name="send" />} value={db.messages.length} footer={<SourceTag s="3dolphins" />} onClick={() => set('status', '')} selected={st ? st === '' : undefined} />
      <StatCard label="Delivered or read" icon={<Icon name="check" />} value={count((m) => ['delivered', 'read'].includes(m.status))} footer={<SourceTag s="meta" />} onClick={() => set('status', 'delivered')} selected={st ? st === 'delivered' : undefined} />
      <StatCard label="Pending" icon={<Icon name="clock" />} value={count((m) => ['submitted', 'sent'].includes(m.status))} footer={<SourceTag s="meta" />} onClick={() => set('status', 'pending')} selected={st ? st === 'pending' : undefined} />
      <StatCard label="Failed" icon={<Icon name="alert" />} value={count((m) => m.status === 'failed')} footer={<SourceTag s="meta" />} onClick={() => set('status', 'failed')} selected={st ? st === 'failed' : undefined} />
    </div>
    <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar"><span className="filter-icon"><Icon name="filter" /></span>
        <Select variant="filter" label="Channel" value={ch} onChange={(v) => set('channel', v)} options={[{ value: '', label: 'All' }, ...(['whatsapp', 'messenger', 'instagram'] as Channel[]).map((c) => ({ value: c, label: CHANNEL_LABEL[c], meta: count((m) => m.channel === c) }))]} />
        <Select variant="filter" label="Status" value={st} onChange={(v) => set('status', v)} options={[{ value: '', label: 'Any' }, { value: 'pending', label: 'Pending' }, { value: 'delivered', label: 'Delivered or read' }, { value: 'failed', label: 'Failed' }]} />
        {q.toString() && <button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button>}
        <span className="filter-count">{plural(rows.length, 'message')}</span></div>
      {rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="chat" size={20} /></span><strong>No product messages{q.toString() ? ' match' : ' yet'}.</strong></div> :
        <div className="table-wrap"><table className="table table-flat"><thead><tr><th>When</th><th>Customer</th><th>Channel</th><th>Message</th><th>Status</th><th>Sent by</th><th /></tr></thead>
          <tbody>{rows.map((m) => { const c = conv(m.conversationId); return <tr key={m.id} className={`row-click${m.status === 'failed' ? ' row-attention' : ''}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setOpen(m.id); }}>
            <td className="nowrap">{ago(m.createdAt)}<span className="sub">{clock(m.createdAt)} WIB</span></td>
            <td className="nowrap"><b>{c?.contact}</b><span className="sub">{c?.handle}</span></td>
            <td><ChannelMark channel={m.channel} /></td>
            <td>{KIND_LABEL[m.kind]}<span className="sub">{m.kind === 'catalog' ? 'Whole catalog' : plural(m.productIds.length, 'product')}{m.attempts > 1 ? ` · attempt ${m.attempts}` : ''}</span></td>
            <td><DeliveryBadge s={m.status} />{m.error && <span className="sub danger-text">{m.error.code}: {m.error.message}</span>}</td>
            <td>{m.sentBy}</td>
            <td className="row-actions">{m.status === 'failed' && m.error?.transient && <button className="btn btn-secondary btn-sm" onClick={() => retry(m.id)}><Icon name="refresh" />Retry</button>}
              {(m.status === 'delivered' || m.status === 'read') && m.productIds.length > 0 && <Link className="btn btn-secondary btn-sm" to={`/n/${networkId}/commerce/checkout?new=1&c=${m.conversationId}&m=${m.id}`}><Icon name="cart" />Checkout</Link>}</td>
          </tr>; })}</tbody></table></div>}
      <p className="note panel-note"><Icon name="alert" />Only temporary errors (rate limits, timeouts) can be retried. Permanent ones, like an undeliverable number, cannot.</p>
    </section>
    {open && <MessageDetail m={db.messages.find((x) => x.id === open)!} onClose={() => setOpen(null)} onRetry={retry} />}
    {node}
  </section>;
}

function MessageDetail({ m, onClose, onRetry }: { m: ProductMessage; onClose: () => void; onRetry: (id: string) => void }) {
  const { networkId } = useNet(); const { db } = useCommerce(networkId);
  const c = db.conversations.find((x) => x.id === m.conversationId);
  const label = (s: DeliveryStatus | 'retry') => (s === 'retry' ? 'Retried' : DELIVERY_LABEL[s]);
  return <Dialog title={`${KIND_LABEL[m.kind]} to ${c?.contact}`} onClose={onClose}>
    <div className="row"><ChannelMark channel={m.channel} /><DeliveryBadge s={m.status} /><span className="muted">by {m.sentBy}</span></div>
    {(m.header || m.body) && <div className="quote">{m.header && <b className="block">{m.header}</b>}{m.body}</div>}
    {m.productIds.length > 0 && <ul className="mini-list">{m.productIds.map((id) => { const p = db.products.find((x) => x.id === id); return <li key={id}><span className="mono">{p?.sku}</span>{p?.title}</li>; })}</ul>}
    <p className="h3">Status trail</p>
    <ul className="timeline">{m.events.map((e, i) => <li key={i}><span className="tl-dot" /><span><b>{label(e.status)}</b> · {clock(e.at)} WIB <SourceTag s={e.source} />{e.note && <span className="sub">{e.note}</span>}</span></li>)}
      {m.plan?.length ? <li><span className="tl-dot pending" /><span className="muted">Waiting for Meta…</span></li> : null}</ul>
    <div className="row-end">{m.status === 'failed' && m.error?.transient && <button className="btn btn-secondary" onClick={() => { onRetry(m.id); onClose(); }}><Icon name="refresh" />Retry</button>}<button className="btn btn-primary" onClick={onClose}>Close</button></div>
  </Dialog>;
}
