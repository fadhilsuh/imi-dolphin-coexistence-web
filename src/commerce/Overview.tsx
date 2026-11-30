// Commerce overview: the network's catalogs from Meta at a glance (FR-OPS-01): readiness, what is published, and products that
// failed to publish. Products are shared from a Business API chat, so message and checkout figures are not shown here.
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { StatCard } from '../components/ui/stat-card-clean';
import { Icon } from '../components/icons';
import { useNet, useTitle, useToast } from '../coex/common';
import { checkCatalog, readiness } from './quality';
import { CommerceError, useCommerce, useNow } from './store';
import { ago, plural, PublishBadge, Score, SourceTag } from './ui';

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
  const failedProducts = db.products.filter((p) => !p.archived && p.publish === 'failed' && cats.some((x) => x.c.id === p.catalogId));
  const retry = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Could not retry.'); } };

  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Commerce</h1></div>
      <p className="muted">Your catalogs on Meta: their quality and what is published. Share products from a chat on a Business API number.</p></div>
      <div className="row"><Link className="btn btn-primary" to={`${base}/catalogs`}><Icon name="box" />Catalogs</Link></div></header>

    {cats.length === 0 ? <section className="panel"><div className="empty-state"><span className="empty-icon"><Icon name="box" size={20} /></span><strong>No catalogs yet.</strong>
      <p>{role === 'admin' ? 'Import a catalog you have on Meta, or create one.' : "Your network's admins add catalogs."}</p>
      {role === 'admin' && <Link className="btn btn-primary" to={`${base}/catalogs`}><Icon name="plus" />Add a catalog</Link>}</div></section> : <>
      <div className="kpis">
        <StatCard label="Catalogs" icon={<Icon name="grid" />} value={cats.length} footer={<span className="row">{plural(total, 'product')} <SourceTag s="3dolphins" /></span>} href={`${base}/catalogs`} />
        <StatCard label="Catalog readiness" icon={<Icon name="check" />} value={`${score} / 100`} footer={<span className="row">across all products <SourceTag s="3dolphins" /></span>} href={`${base}/catalogs`} />
        <StatCard label="Published on Meta" icon={<Icon name="box" />} value={published} footer={<span className="row">of {total} <SourceTag s="meta" /></span>} href={`${base}/catalogs`} />
        <StatCard label="Failed to publish" icon={<Icon name="alert" />} value={failedProducts.length} footer={<span className="row">Need action <SourceTag s="3dolphins" /></span>} onClick={() => document.getElementById('exceptions')?.scrollIntoView({ behavior: 'smooth' })} />
      </div>

      <div className="dash-grid">
        <section className="panel panel-flush"><div className="panel-head panel-pad"><h2 className="h2">Catalog readiness</h2><SourceTag s="3dolphins" /></div>
          <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Catalog</th><th>Score</th><th className="num">Valid</th><th className="num">Warning</th><th className="num">Invalid</th><th className="num">Published</th><th className="num">Failed</th><th className="num">Pending</th><th>Last sync</th></tr></thead>
            <tbody>{cats.map(({ c, r, published: pub, failed, pending }) => <tr key={c.id} className="row-click" onClick={() => nav(`${base}/catalogs/${c.id}`)}><td><Link className="owner-link" to={`${base}/catalogs/${c.id}`}>{c.name}</Link></td>
              <td><Score value={r.score} size={30} /></td><td className="num">{r.valid}</td><td className="num">{r.warning}</td><td className="num">{r.invalid}</td><td className="num">{pub}</td><td className="num">{failed}</td><td className="num">{pending}</td><td className="nowrap">{ago(c.lastSyncAt)}</td></tr>)}</tbody></table></div>
        </section>

        <section className="panel" id="exceptions"><div className="panel-head"><h2 className="h2">Failed to publish</h2><span className="count-pill">{failedProducts.length}</span></div>
          {failedProducts.length === 0 ? <p className="ok-text row"><Icon name="check" />Nothing needs attention.</p> : <ul className="fig-list">
            {failedProducts.map((p) => <li className="fig-row" key={p.id}><span className="fig-icon fig-bad"><Icon name="box" /></span>
              <span className="fig-label"><span className="row"><b className="mono">{p.sku}</b><PublishBadge s={p.publish} /></span><span className="sub">{p.error?.message}</span></span>
              {p.error?.transient && role === 'admin' ? <button className="fig-link" onClick={() => retry(() => cm.retryProduct(p.id), `${p.sku} retried.`)}>Retry</button>
                : <Link className="fig-link" to={`${base}/catalogs/${p.catalogId}?edit=${p.id}`}>Fix</Link>}</li>)}
          </ul>}</section>
      </div>
    </>}
    {node}
  </section>;
}
