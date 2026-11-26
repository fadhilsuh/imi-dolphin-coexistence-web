// Commerce overview: the "Conversion Operations" monitoring screen (FR-OPS-01 to -06, -08). Every figure names its source: Meta,
// 3Dolphins or the partner (rule 7.2). The funnel shows only stages with a confirmed event source (Q-13).
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { StatCard } from '../components/ui/stat-card-clean';
import { TrendChart } from '../components/ui/trend-chart-clean';
import { Icon, type IconName } from '../components/icons';
import { useNet, useTitle, useToast } from '../coex/common';
import { addDays, wibToday } from '../lib/time';
import { checkCatalog, readiness } from './quality';
import { CommerceError, useCommerce, useNow } from './store';
import type { Channel } from './types';
import { CHANNEL_LABEL } from './types';
import { ago, ChannelMark, CheckoutBadge, ConceptNote, money, plural, PublishBadge, Score, SourceTag } from './ui';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WIB = 7 * 3600_000;
const dayOf = (iso: string) => new Date(Date.parse(iso) + WIB).toISOString().slice(0, 10);

export function Overview() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Commerce · 3Dolphins`);
  const cm = useCommerce(networkId); const { db } = cm; useNow(10_000); const nav = useNavigate();
  const { toast, node } = useToast();
  const base = `/n/${networkId}/commerce`;
  const cats = useMemo(() => db.catalogs.filter((c) => c.status === 'active').map((c) => {
    const ps = db.products.filter((p) => p.catalogId === c.id); const r = readiness(checkCatalog(ps, c.currency)); const act = ps.filter((p) => !p.archived);
    return { c, r, published: act.filter((p) => p.publish === 'published').length, failed: act.filter((p) => p.publish === 'failed').length, pending: act.filter((p) => ['not_published', 'out_of_sync'].includes(p.publish) || p.review === 'pending').length };
  }), [db]);
  const total = cats.reduce((a, x) => a + x.r.total, 0);
  const score = total ? Math.round(cats.reduce((a, x) => a + x.r.score * x.r.total, 0) / total) : 0;
  const published = cats.reduce((a, x) => a + x.published, 0);
  const m = db.messages; const delivered = m.filter((x) => ['delivered', 'read'].includes(x.status)).length;
  const sessions = db.sessions; const completed = sessions.filter((s) => s.status === 'completed');
  const revenue = completed.reduce((a, s) => a + s.total, 0);
  const failedProducts = db.products.filter((p) => !p.archived && p.publish === 'failed');
  const failedMsgs = m.filter((x) => x.status === 'failed'); const failedSessions = sessions.filter((s) => s.status === 'failed');
  const exceptions = failedProducts.length + failedMsgs.length + failedSessions.length;
  const conn = db.connection; const tokenDays = conn.tokenExpiresAt ? Math.ceil((Date.parse(conn.tokenExpiresAt) - Date.now()) / 86400000) : 0;
  const today = wibToday(); const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const perDay = (f: (iso: string) => boolean) => days.map((d) => m.filter((x) => dayOf(x.createdAt) === d && f(x.status)).length);
  const funnel = [
    { label: 'Product messages sent', n: m.length, src: '3dolphins' as const },
    { label: 'Delivered to the customer', n: delivered, src: 'meta' as const },
    { label: 'Checkout started', n: sessions.length, src: '3dolphins' as const },
    { label: 'Purchase completed', n: completed.length, src: 'partner' as const },
  ];
  const retry = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Could not retry.'); } };
  const health: { icon: IconName; label: string; ok: boolean; text: string; to?: string }[] = [
    { icon: 'plug', label: 'Meta connection', ok: conn.status === 'connected', text: conn.status === 'connected' ? conn.business?.name || '' : conn.status === 'token_expired' ? 'Token expired' : 'Not connected', to: `${base}/connection` },
    { icon: 'lock', label: 'Access token', ok: conn.status === 'connected' && tokenDays > 14, text: conn.status === 'connected' ? `Expires in ${tokenDays} ${tokenDays === 1 ? 'day' : 'days'}` : 'Re-authorize', to: `${base}/connection` },
    { icon: 'inbox', label: 'Webhooks', ok: conn.webhook === 'ok', text: conn.webhook === 'ok' ? 'Receiving' : 'Failing: delivery status may be late' },
    ...(['whatsapp', 'messenger', 'instagram'] as Channel[]).map((ch) => { const a = conn.assets[ch]; const c = db.catalogs.find((x) => x.id === a?.catalogId);
      return { icon: (ch === 'whatsapp' ? 'wa' : ch === 'messenger' ? 'msgr' : 'ig') as IconName, label: CHANNEL_LABEL[ch], ok: !!a && !!c, text: !a ? 'No account linked' : c ? `Uses ${c.name}` : 'No catalog linked', to: `${base}/connection` }; }),
    { icon: 'alert', label: 'API errors, last 24 h', ok: !db.apiErrors.some((e) => !e.transient && Date.now() - Date.parse(e.at) < 86400000), text: plural(db.apiErrors.filter((e) => Date.now() - Date.parse(e.at) < 86400000).length, 'error') },
  ];

  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Commerce</h1><ConceptNote /></div>
      <p className="muted">Catalog quality, publishing, product messages and checkouts across WhatsApp, Messenger and Instagram.</p></div>
      <div className="row"><Link className="btn btn-secondary" to={`${base}/catalogs`}><Icon name="box" />Catalogs</Link><Link className="btn btn-primary" to={`${base}/send`}><Icon name="send" />Send products</Link></div></header>

    {conn.status !== 'connected' ? <div className="alert alert-danger"><Icon name="alert" /><strong>{conn.status === 'token_expired' ? 'Meta access has expired.' : 'Meta is not connected.'}</strong><span>Publishing and sending are paused.</span><Link to={`${base}/connection`}>{role === 'admin' ? 'Re-authorize' : 'See the connection'}</Link></div>
      : tokenDays <= 14 && <div className="alert alert-warning"><Icon name="clock" /><strong>Meta access expires in {tokenDays} {tokenDays === 1 ? 'day' : 'days'}.</strong><Link to={`${base}/connection`}>Re-authorize</Link></div>}
    {conn.webhook !== 'ok' && <div className="alert alert-warning"><Icon name="alert" /><strong>Meta webhooks are failing.</strong><span>Delivery status may arrive late.</span></div>}

    <div className="kpis kpis-5">
      <StatCard label="Catalog readiness" icon={<Icon name="check" />} value={`${score} / 100`} footer={<span className="row">{plural(total, 'product')} <SourceTag s="3dolphins" /></span>} href={`${base}/catalogs`} />
      <StatCard label="Published on Meta" icon={<Icon name="box" />} value={published} footer={<span className="row">of {total} <SourceTag s="meta" /></span>} href={`${base}/catalogs`} />
      <StatCard label="Messages delivered" icon={<Icon name="send" />} value={m.length ? `${Math.round((delivered / m.length) * 100)}%` : 'None'} footer={<span className="row">{delivered} of {m.length} <SourceTag s="meta" /></span>} href={`${base}/messages`} />
      <StatCard label="Completed checkouts" icon={<Icon name="cart" />} value={completed.length} footer={<span className="row">{money(revenue)} <SourceTag s="partner" /></span>} href={`${base}/checkout`} />
      <StatCard label="Exceptions" icon={<Icon name="alert" />} value={exceptions} footer={<span className="row">Need action <SourceTag s="3dolphins" /></span>} onClick={() => document.getElementById('exceptions')?.scrollIntoView({ behavior: 'smooth' })} />
    </div>

    <div className="dash-grid">
      <div className="stack">
        <section className="panel"><div className="panel-head"><h2 className="h2">Conversion funnel <span className="phase-chip">Phase 2</span></h2><span className="muted">All time</span></div>
          <ol className="funnel">{funnel.map((f, i) => <li key={f.label}>
            <span className="funnel-label"><b>{f.label}</b><SourceTag s={f.src} /></span>
            <span className="funnel-bar"><span style={{ width: `${funnel[0].n ? Math.max(2, (f.n / funnel[0].n) * 100) : 0}%` }} /></span>
            <span className="funnel-n">{f.n}<span className="sub">{i === 0 ? '' : funnel[i - 1].n ? `${Math.round((f.n / funnel[i - 1].n) * 100)}% of previous` : ''}</span></span></li>)}</ol>
          <p className="hint">Shown only for stages with a confirmed event: Meta webhooks for delivery, partner events for purchases. “Read” and “viewed the product” are left out until Meta and the partners confirm them.</p></section>

        <section className="panel"><div className="panel-head"><h2 className="h2">Product messages, last 7 days</h2><SourceTag s="meta" /></div>
          <TrendChart variant="bar" height={180} label="Product messages per day" labels={days.map((d) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`)}
            series={[{ label: 'Delivered or read', values: perDay((s) => s === 'delivered' || s === 'read'), color: 'var(--green-700)' }, { label: 'Pending', values: perDay((s) => s === 'submitted' || s === 'sent'), color: 'var(--blue-500)' },
              { label: 'Failed', values: perDay((s) => s === 'failed'), color: 'var(--red-500)' }]} />
          <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Channel</th><th className="num">Submitted</th><th className="num">Delivered</th><th className="num">Pending</th><th className="num">Failed</th></tr></thead>
            <tbody>{(['whatsapp', 'messenger', 'instagram'] as Channel[]).map((ch) => { const xs = m.filter((x) => x.channel === ch); return <tr key={ch}><td><ChannelMark channel={ch} /></td><td className="num">{xs.length}</td>
              <td className="num">{xs.filter((x) => ['delivered', 'read'].includes(x.status)).length}</td><td className="num">{xs.filter((x) => ['submitted', 'sent'].includes(x.status)).length}</td><td className="num">{xs.filter((x) => x.status === 'failed').length}</td></tr>; })}</tbody></table></div>
        </section>

        <section className="panel panel-flush"><div className="panel-head panel-pad"><h2 className="h2">Catalog readiness</h2><SourceTag s="3dolphins" /></div>
          <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Catalog</th><th>Score</th><th className="num">Valid</th><th className="num">Warning</th><th className="num">Invalid</th><th className="num">Published</th><th className="num">Failed</th><th className="num">Pending</th><th>Last sync</th></tr></thead>
            <tbody>{cats.map(({ c, r, published: pub, failed, pending }) => <tr key={c.id} className="row-click" onClick={() => nav(`${base}/catalogs/${c.id}`)}><td><Link className="owner-link" to={`${base}/catalogs/${c.id}`}>{c.name}</Link></td>
              <td><Score value={r.score} size={30} /></td><td className="num">{r.valid}</td><td className="num">{r.warning}</td><td className="num">{r.invalid}</td><td className="num">{pub}</td><td className="num">{failed}</td><td className="num">{pending}</td><td className="nowrap">{ago(c.lastSyncAt)}</td></tr>)}</tbody></table></div>
        </section>
      </div>

      <div className="stack">
        <section className="panel"><div className="panel-head"><h2 className="h2">Integration health</h2></div>
          <ul className="fig-list">{health.map((h) => <li className="fig-row" key={h.label}><span className={`fig-icon ${h.ok ? 'fig-ok' : 'fig-bad'}`}><Icon name={h.icon} /></span>
            <span className="fig-label">{h.label}<span className="sub">{h.text}</span></span>{h.to && !h.ok && <Link className="fig-link" to={h.to}>Fix</Link>}</li>)}</ul></section>

        <section className="panel" id="exceptions"><div className="panel-head"><h2 className="h2">Exception queue</h2><span className="count-pill">{exceptions}</span></div>
          {exceptions === 0 ? <p className="ok-text row"><Icon name="check" />Nothing needs attention.</p> : <ul className="fig-list">
            {failedProducts.map((p) => <li className="fig-row" key={p.id}><span className="fig-icon fig-bad"><Icon name="box" /></span>
              <span className="fig-label"><span className="row"><b className="mono">{p.sku}</b><PublishBadge s={p.publish} /></span><span className="sub">{p.error?.message}</span></span>
              {p.error?.transient && role === 'admin' ? <button className="fig-link" onClick={() => retry(() => cm.retryProduct(p.id), `${p.sku} retried.`)}>Retry</button>
                : <Link className="fig-link" to={`${base}/catalogs/${p.catalogId}?edit=${p.id}`}>Fix</Link>}</li>)}
            {failedMsgs.map((x) => { const c = db.conversations.find((y) => y.id === x.conversationId); return <li className="fig-row" key={x.id}><span className="fig-icon fig-bad"><Icon name="send" /></span>
              <span className="fig-label"><span className="row"><b>{c?.contact}</b><ChannelMark channel={x.channel} label={false} /></span><span className="sub">{x.error?.code}: {x.error?.message} · {ago(x.createdAt).toLowerCase()}</span></span>
              {x.error?.transient ? <button className="fig-link" onClick={() => retry(() => cm.retryMessage(x.id), 'Message sent again.')}>Retry</button> : <span className="sub">Permanent</span>}</li>; })}
            {failedSessions.map((s) => <li className="fig-row" key={s.id}><span className="fig-icon fig-bad"><Icon name="cart" /></span>
              <span className="fig-label"><span className="row"><b className="mono">{s.id}</b><CheckoutBadge s={s.status} /></span><span className="sub">{money(s.total, s.currency)} · {ago(s.updatedAt).toLowerCase()}</span></span>
              <Link className="fig-link" to={`${base}/checkout?status=failed`}>Open</Link></li>)}
          </ul>}</section>

        <section className="panel"><div className="panel-head"><h2 className="h2">Recent activity</h2><Link className="panel-link" to={`${base}/connection`}>Audit log</Link></div>
          <ul className="timeline">{db.audit.slice(0, 5).map((a) => <li key={a.id}><span className="tl-dot" /><span><b>{a.action}</b><span className="sub">{a.detail} · {a.actor} · {ago(a.at).toLowerCase()}</span></span></li>)}</ul></section>
      </div>
    </div>
    {node}
  </section>;
}
