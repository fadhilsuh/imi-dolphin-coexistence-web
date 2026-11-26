// Partner Checkout Router, Phase 2 (FR-CHK-01 to -06, FR-OPS-04): checkout sessions started from a conversation, partner selection rules
// with a fallback, partner webhook events processed once each. 3Dolphins routes and tracks; it never handles payment data (rule 7.2).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { StatCard } from '../components/ui/stat-card-clean';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { clock } from '../lib/time';
import { useNet, useTitle, useToast } from '../coex/common';
import { pickPartner, productBlock, ruleText } from './rules';
import { CommerceError, useCommerce, useNow } from './store';
import type { CheckoutSession, CheckoutStatus } from './types';
import { CHANNEL_LABEL, CHECKOUT_LABEL } from './types';
import { ago, ChannelMark, CheckoutBadge, ConceptNote, money, plural, SourceTag, Thumb } from './ui';

export function Checkout() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Checkout · 3Dolphins`);
  const cm = useCommerce(networkId); const { db } = cm; useNow();
  const [q, setQ] = useSearchParams(); const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n, { replace: true }); };
  const tab = q.get('tab') || 'sessions'; const st = q.get('status') || ''; const [open, setOpen] = useState<string | null>(null);
  const { toast, node } = useToast();
  const n = (s: CheckoutStatus | CheckoutStatus[]) => db.sessions.filter((x) => (Array.isArray(s) ? s : [s]).includes(x.status)).length;
  const partner = (id: string) => db.partners.find((p) => p.id === id);
  const rows = db.sessions.filter((s) => !st || s.status === st);
  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Checkout</h1><span className="phase-chip">Phase 2</span><ConceptNote /></div>
      <p className="muted">Move a customer from a product conversation to a partner's checkout and follow the outcome. 3Dolphins never sees card or payment data.</p></div>
      <button className="btn btn-primary" onClick={() => set('new', '1')}><Icon name="cart" />Start checkout</button></header>
    <div className="kpis kpis-4">
      <StatCard label="Sessions" icon={<Icon name="cart" />} value={db.sessions.length} footer={<SourceTag s="3dolphins" />} />
      <StatCard label="Completed" icon={<Icon name="check" />} value={n('completed')} footer={<SourceTag s="partner" />} onClick={() => set('status', st === 'completed' ? '' : 'completed')} selected={st ? st === 'completed' : undefined} />
      <StatCard label="Waiting for the customer" icon={<Icon name="clock" />} value={n(['created', 'sent'])} footer={<SourceTag s="3dolphins" />} onClick={() => set('status', st === 'sent' ? '' : 'sent')} selected={st ? st === 'sent' : undefined} />
      <StatCard label="Abandoned or failed" icon={<Icon name="alert" />} value={n(['abandoned', 'failed'])} footer={<SourceTag s="partner" />} onClick={() => set('status', st === 'failed' ? '' : 'failed')} selected={st ? st === 'failed' : undefined} />
    </div>
    <div className="tabs" role="tablist">{[['sessions', 'Sessions'], ['partners', 'Partners and rules']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => set('tab', k === 'sessions' ? '' : k)}>{l}</button>)}</div>
    {tab === 'sessions' ? <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar"><span className="filter-icon"><Icon name="filter" /></span>
        <Select variant="filter" label="Status" value={st} onChange={(v) => set('status', v)} options={[{ value: '', label: 'Any' }, ...(Object.keys(CHECKOUT_LABEL) as CheckoutStatus[]).map((k) => ({ value: k, label: CHECKOUT_LABEL[k], meta: n(k) }))]} />
        <span className="filter-count">{plural(rows.length, 'session')}</span></div>
      <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Session</th><th>Customer</th><th>Partner</th><th className="num">Total</th><th>Status</th><th>Updated</th></tr></thead>
        <tbody>{rows.map((s) => { const c = db.conversations.find((x) => x.id === s.conversationId); return <tr key={s.id} className="row-click" onClick={() => setOpen(s.id)}>
          <td><span className="mono">{s.id}</span><span className="sub">{plural(s.items.reduce((a, i) => a + i.qty, 0), 'item')}</span></td>
          <td><span className="row"><ChannelMark channel={s.channel} label={false} /><b>{c?.contact}</b></span></td>
          <td>{partner(s.partnerId)?.name}<span className="sub">{partner(s.partnerId)?.mode === 'api' ? 'API handover' : 'Link'}</span></td>
          <td className="num nowrap">{money(s.total, s.currency)}</td><td><CheckoutBadge s={s.status} /></td><td className="nowrap">{ago(s.updatedAt)}</td></tr>; })}
          {!rows.length && <tr><td colSpan={6} className="empty">No sessions.</td></tr>}</tbody></table></div>
      <p className="note panel-note"><Icon name="alert" />A purchase counts only when the partner confirms it. Abandoned means the partner reported the link expired unused.</p>
    </section> : <Partners admin={role === 'admin'} toast={toast} />}
    {open && <SessionDetail s={db.sessions.find((x) => x.id === open)!} onClose={() => setOpen(null)} toast={toast} />}
    {q.get('new') && <StartCheckout conversationId={q.get('c') || ''} messageId={q.get('m') || null} onClose={() => { const x = new URLSearchParams(q); ['new', 'c', 'm'].forEach((k) => x.delete(k)); setQ(x, { replace: true }); }}
      onDone={(s) => { const x = new URLSearchParams(q); ['new', 'c', 'm'].forEach((k) => x.delete(k)); setQ(x, { replace: true }); setOpen(s.id); toast(`Checkout ${s.id} created and sent.`); }} />}
    {node}
  </section>;
}

function Partners({ admin, toast }: { admin: boolean; toast: (s: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId); const { db } = cm;
  return <div className="two-col">
    <section className="panel"><div className="panel-head"><h2 className="h2">Checkout partners</h2></div>
      <ul className="fig-list">{db.partners.map((p) => <li key={p.id} className="fig-row">
        <span className={`fig-icon ${p.available ? 'fig-ok' : 'fig-bad'}`}><Icon name={p.mode === 'api' ? 'plug' : 'link'} /></span>
        <span className="fig-label"><b>{p.name}</b><span className="sub">{p.mode === 'api' ? 'API handover' : 'Checkout link'} · {p.channels.map((c) => CHANNEL_LABEL[c]).join(', ')}</span><span className="sub">{p.note}</span></span>
        <label className="switch"><span className="sub">{p.available ? 'Available' : 'Unavailable'}</span><span className="toggle"><input type="checkbox" disabled={!admin} checked={p.available} aria-label={`${p.name} available`}
          onChange={async (e) => { await cm.setPartner(p.id, { available: e.target.checked }); toast(`${p.name} is ${e.target.checked ? 'available' : 'unavailable'}.`); }} /><span /></span></label>
      </li>)}</ul>
      <p className="hint">Turn a partner off to see the fallback: sessions go to the next matching rule.</p></section>
    <section className="panel"><div className="panel-head"><h2 className="h2">Selection rules</h2><span className="muted">First match wins</span></div>
      <ol className="rules">{db.rules.map((r, i) => <li key={r.id}><span className="rule-n">{i + 1}</span><span className="rule-when">{ruleText(r)}</span><Icon name="back" />
        <Select aria-label={`Partner for ${ruleText(r)}`} disabled={!admin} value={r.partnerId} onChange={(v) => cm.setRule(r.id, v)} options={db.partners.map((p) => ({ value: p.id, label: p.name, meta: p.available ? undefined : 'off' }))} />
        {admin && r.when.kind !== 'default' && <span className="rule-move"><button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => cm.moveRule(r.id, -1)}>↑</button>
          <button className="icon-btn" aria-label="Move down" disabled={db.rules[i + 1]?.when.kind === 'default'} onClick={() => cm.moveRule(r.id, 1)}>↓</button></span>}</li>)}</ol>
      <p className="hint">The agent can also pick a partner by hand when starting a checkout.</p></section>
  </div>;
}

function StartCheckout({ conversationId, messageId, onClose, onDone }: { conversationId: string; messageId: string | null; onClose: () => void; onDone: (s: CheckoutSession) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId); const { db } = cm;
  const [cid, setCid] = useState(conversationId || db.conversations[0].id); const c = db.conversations.find((x) => x.id === cid)!;
  const msg = messageId ? db.messages.find((m) => m.id === messageId) : db.messages.find((m) => m.conversationId === cid && m.productIds.length);
  const asset = db.connection.assets[c.channel]; const eligible = db.products.filter((p) => asset?.catalogId === p.catalogId && !productBlock(p, c.channel, db.connection));
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries((msg?.productIds || []).map((id) => [id, 1])));
  const [add, setAdd] = useState(''); const [manual, setManual] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => ({ p: db.products.find((x) => x.id === id)!, n })).filter((l) => l.p);
  const auto = pickPartner(db.rules, db.partners, c.channel, lines.map((l) => l.p.category));
  const total = lines.reduce((a, l) => a + l.n * Number(l.p.price), 0);
  const go = async () => { setBusy(true); setError(null); try { onDone(await cm.startCheckout({ conversationId: cid, messageId: msg?.id || null, items: lines.map((l) => ({ productId: l.p.id, qty: l.n })), partnerId: manual || undefined })); }
    catch (e) { setError(e instanceof CommerceError ? e.message : 'Could not start the checkout.'); setBusy(false); } };
  return <Dialog title="Start checkout" wide onClose={onClose}>
    <div className="field"><label htmlFor="sc-c">Conversation</label><Select id="sc-c" value={cid} onChange={(v) => { setCid(v); setQty({}); }} options={db.conversations.map((x) => ({ value: x.id, label: `${x.contact} · ${CHANNEL_LABEL[x.channel]}` }))} /></div>
    <div className="stack-s"><span className="label">Items {msg && <span className="muted">from the product message sent {ago(msg.createdAt).toLowerCase()}</span>}</span>
      {lines.map(({ p, n }) => <div key={p.id} className="line"><Thumb title={p.title} category={p.category} size={32} /><span className="pick-main"><b>{p.title}</b><span className="sub">{money(p.price, p.currency)}</span></span>
        <input type="number" min={0} max={99} aria-label={`Quantity of ${p.title}`} className="qty" value={n} onChange={(e) => setQty({ ...qty, [p.id]: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })} />
        <span className="num nowrap">{money(n * Number(p.price), p.currency)}</span></div>)}
      <div className="row"><Select aria-label="Add a product" value={add} placeholder="Add a product…" onChange={(v) => { setAdd(''); if (v) setQty({ ...qty, [v]: (qty[v] || 0) + 1 }); }} options={eligible.map((p) => ({ value: p.id, label: `${p.sku} · ${p.title}` }))} /></div>
      <p className="row-between total"><span>Total</span><b>{money(total)}</b></p></div>
    <div className="field"><label htmlFor="sc-p">Partner</label><Select id="sc-p" value={manual} onChange={setManual} options={[{ value: '', label: auto.partner ? `Automatic: ${auto.partner.name}` : 'Automatic: none available' },
      ...db.partners.filter((p) => p.channels.includes(c.channel)).map((p) => ({ value: p.id, label: p.name, meta: p.available ? undefined : 'unavailable' }))]} />
      {!manual && auto.rule && <span className="hint">Matched rule “{ruleText(auto.rule)}”{auto.fellBack ? `; ${auto.fellBack.name} is unavailable, so it falls back.` : '.'}</span>}</div>
    <p className="hint">The customer receives a {db.partners.find((p) => p.id === (manual || auto.partner?.id))?.mode === 'api' ? 'session handed to the partner by API' : 'checkout link in this conversation'}. Payment happens on the partner's side.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!lines.length || busy || (!manual && !auto.partner)} aria-busy={busy || undefined} onClick={go}>Create and send</button></div>
  </Dialog>;
}

function SessionDetail({ s, onClose, toast }: { s: CheckoutSession; onClose: () => void; toast: (t: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId);
  const c = cm.db.conversations.find((x) => x.id === s.conversationId); const p = cm.db.partners.find((x) => x.id === s.partnerId);
  const last = [...s.events].reverse().find((e) => e.source === 'partner' && e.type !== 'duplicate_ignored');
  const fire = async (type: 'completed' | 'abandoned' | 'failed') => { const r = await cm.partnerEvent(s.id, type); toast(r.duplicate ? 'Event ignored: already processed.' : `Partner event “${type}” processed.`); };
  const label = (t: string) => (t === 'duplicate_ignored' ? 'Duplicate ignored' : t === 'fallback' ? 'Fallback partner' : CHECKOUT_LABEL[t as CheckoutStatus]);
  return <Dialog title={`Checkout ${s.id}`} wide onClose={onClose}>
    <div className="row"><CheckoutBadge s={s.status} /><ChannelMark channel={s.channel} /><span className="muted">{c?.contact} · {p?.name}</span></div>
    <ul className="mini-list">{s.items.map((i) => <li key={i.productId}><span>{i.qty} ×</span>{i.title}<span className="num">{money(i.qty * i.price, s.currency)}</span></li>)}
      <li className="total"><span /><b>Total</b><b className="num">{money(s.total, s.currency)}</b></li></ul>
    {s.link && <p className="sub">Link sent: <span className="mono">{s.link}</span></p>}
    <p className="h3">Events</p>
    <ul className="timeline">{s.events.map((e) => <li key={e.id}><span className={`tl-dot${e.type === 'duplicate_ignored' ? ' pending' : ''}`} /><span><b>{label(e.type)}</b> · {clock(e.at)} WIB · {ago(e.at).toLowerCase()} <SourceTag s={e.source === 'partner' ? 'partner' : '3dolphins'} />{e.note && <span className="sub">{e.note}</span>}</span></li>)}</ul>
    <div className="dev-box"><p className="row"><Icon name="flask" /><b>Simulate the partner's webhook</b></p>
      <div className="row"><button className="btn btn-secondary btn-sm" onClick={() => fire('completed')}>Completed</button><button className="btn btn-secondary btn-sm" onClick={() => fire('abandoned')}>Abandoned</button>
        <button className="btn btn-secondary btn-sm" onClick={() => fire('failed')}>Failed</button>
        <button className="btn btn-secondary btn-sm" disabled={!last} onClick={async () => { const r = await cm.partnerEvent(s.id, last!.type as 'completed', last!.id); toast(r.duplicate ? 'Replay ignored: each event is processed once.' : 'Processed.'); }}>Replay last event</button></div>
      <span className="hint">The real endpoint checks the partner's signature, then processes each event id once.</span></div>
    <div className="row-end"><button className="btn btn-primary" onClick={onClose}>Close</button></div>
  </Dialog>;
}
