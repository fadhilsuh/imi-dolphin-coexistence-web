// One catalog: readiness score and issue report (FR-QUAL-01 to -03), products with search, filters and bulk actions (FR-PROD-01 to -03),
// publish and sync to Meta with retry (FR-PUB-01, -02, FR-SYNC-01, -02), the sync log, and the catalog's source (FR-CAT-06).
// From Meta's catalog model: variants grouped by item_group_id, inventory (quantity_to_sell_on_facebook) with near-real-time stock
// updates (items_batch), product feeds with replace / update schedules, and diagnostics after ingestion.
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet, useTitle, useToast } from '../coex/common';
import { checkCatalog, ISSUE_TEXT, readiness, type IssueCode } from './quality';
import { CommerceError, useCommerce, useNow } from './store';
import { AVAILABILITY, PUBLISH_LABEL, QUALITY_LABEL, SOURCE_LABEL, type Source } from './types';
import { ago, money, plural, PublishBadge, QualityBadge, ReviewBadge, Score, Stack, StockCell, Thumb, variantLabel } from './ui';
import { catalogDiagnostics, ERROR_BY_TYPE } from './diagnostics';
import { FeedsPanel } from './FeedsPanel';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { SOURCE_ICON } from './Catalogs';
import { ProductEditor } from './ProductEditor';
import { ImportWizard } from './ImportWizard';

export function CatalogView() {
  const { networkId, role, network } = useNet(); const { catalogId = '' } = useParams();
  const cm = useCommerce(networkId); const { db } = cm; useNow();
  const c = db.catalogs.find((x) => x.id === catalogId);
  useTitle(`${network.name} · ${c?.name || 'Catalog'} · 3Dolphins`);
  const [q, setQ] = useSearchParams();
  const setMany = (o: Record<string, string>) => { const n = new URLSearchParams(q); for (const [k, v] of Object.entries(o)) { if (v) n.set(k, v); else n.delete(k); } setQ(n, { replace: true }); };
  const set = (k: string, v: string) => setMany({ [k]: v });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [publishing, setPublishing] = useState<string[] | null | false>(false);
  const [bulk, setBulk] = useState(false); const [stock, setStock] = useState(false); const [menu, setMenu] = useState(false); const [sourceDlg, setSourceDlg] = useState(false); const [renaming, setRenaming] = useState(false); const [busy, setBusy] = useState<string | null>(null);
  const { toast, node } = useToast();
  const products = useMemo(() => db.products.filter((p) => p.catalogId === catalogId), [db.products, catalogId]);
  const checked = useMemo(() => checkCatalog(products, c?.currency || 'IDR'), [products, c?.currency]);
  const r = useMemo(() => readiness(checked), [checked]);
  const feeds = useMemo(() => db.feeds.filter((f) => f.catalogId === catalogId), [db.feeds, catalogId]);
  const uploads = useMemo(() => db.uploads.filter((u) => u.catalogId === catalogId), [db.uploads, catalogId]);
  const batches = useMemo(() => db.batches.filter((b) => b.catalogId === catalogId), [db.batches, catalogId]);
  const diagCount = useMemo(() => catalogDiagnostics(products, feeds, uploads, batches).length, [products, feeds, uploads, batches]);
  const groupSize = useMemo(() => { const m = new Map<string, number>(); for (const p of products) if (!p.archived && p.itemGroupId) m.set(p.itemGroupId, (m.get(p.itemGroupId) || 0) + 1); return m; }, [products]);
  if (!c) return <section className="page"><p>Catalog not found. <Link to={`/n/${networkId}/commerce/catalogs`}>Back to catalogs</Link></p></section>;
  const admin = role === 'admin';
  const tab = q.get('tab') || 'products';
  const search = (q.get('q') || '').toLowerCase(); const fq = q.get('quality') || ''; const fp = q.get('publish') || ''; const fi = (q.get('issue') || '') as IssueCode | ''; const archived = q.get('archived') === '1';
  const grp = q.get('group') || ''; const diag = q.get('diag') || '';
  const rows = checked.filter((x) => x.product.archived === archived && (!search || x.product.sku.toLowerCase().includes(search) || x.product.title.toLowerCase().includes(search) || x.product.itemGroupId.toLowerCase() === search)
    && (!fq || x.quality === fq) && (!fp || x.product.publish === fp) && (!fi || x.issues.some((i) => i.code === fi)) && (!grp || x.product.itemGroupId === grp)
    && (!diag || x.product.metaErrors.some((e) => e.type === diag) || (x.product.publish === 'failed' && x.product.error?.code.toUpperCase() === diag.toUpperCase())));
  const active = products.filter((p) => !p.archived);
  const count = (s: string) => active.filter((p) => p.publish === s).length;
  const toSync = products.filter((p) => p.publish === 'out_of_sync' || p.publish === 'delete_pending').length + active.filter((p) => p.review === 'pending').length;
  const editing = q.get('edit'); const editProduct = editing ? products.find((p) => p.id === editing) || null : null;
  const run = async (key: string, fn: () => Promise<string>) => { setBusy(key); try { toast(await fn()); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Something went wrong.'); } finally { setBusy(null); } };
  const allOnPage = rows.length > 0 && rows.every((x) => sel.has(x.product.id));
  const toggleAll = () => setSel(allOnPage ? new Set() : new Set(rows.map((x) => x.product.id)));

  return <section className="page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to={`/n/${networkId}/commerce/catalogs`}><Icon name="back" />Catalogs</Link></nav>
    <header className="page-header">
      <div><div className="row"><h1 className="h1">{c.name}</h1>
        {admin && c.status === 'active' && <button className="icon-btn" aria-label="Rename catalog" title="Rename" onClick={() => setRenaming(true)}><Icon name="edit" size={16} /></button>}
        {c.status === 'archived' && <span className="badge">Archived</span>}</div>
        <p className="muted row"><span className="src-inline"><Icon name={SOURCE_ICON[c.source]} size={14} />{SOURCE_LABEL[c.source]}</span>· {c.currency}
          · {c.metaCatalogId ? <span>Meta catalog <span className="mono">{c.metaCatalogId}</span></span> : 'Not on Meta yet'} · Last sync {ago(c.lastSyncAt).toLowerCase()}</p></div>
      {admin && c.status === 'active' && <div className="row">
        {c.source === 'catalog_api' && <button className="btn btn-secondary" disabled={!!busy} aria-busy={busy === 'pull' || undefined} onClick={() => run('pull', async () => { const n = await cm.pull(c.id); return n ? `${plural(n, 'product')} pulled from Meta.` : 'Nothing new on Meta.'; })}><Icon name="download" />Pull from Meta</button>}
        {(c.source === 'file' || c.source === 'manual') && <button className="btn btn-secondary" onClick={() => set('import', '1')}><Icon name="upload" />Import file</button>}
        <button className="btn btn-secondary" disabled={!!busy || !toSync} aria-busy={busy === 'sync' || undefined} title={toSync ? undefined : 'Nothing to sync'}
          onClick={() => run('sync', async () => { const x = await cm.sync(c.id); return `Synced: ${x.updated} updated, ${x.deleted} deleted, ${x.reviewed} review results from Meta.`; })}><Icon name="refresh" />Sync{toSync ? ` (${toSync})` : ''}</button>
        <button className="btn btn-secondary" onClick={() => set('edit', 'new')}><Icon name="plus" />Add product</button>
        <button className="btn btn-primary" disabled={!r.ready} onClick={() => setPublishing(null)}><Icon name="send" />Publish to Meta</button>
        <span className="more"><button className="icon-btn" aria-label="More catalog actions" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
          {menu && <div className="menu menu-down" role="menu">
            <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); setRenaming(true); }}><Icon name="edit" />Rename catalog</button>
            <button role="menuitem" className="menu-item" onClick={() => { setMenu(false); setSourceDlg(true); }}><Icon name="swap" />Change source</button>
            <button role="menuitem" className="menu-item btn-danger" onClick={() => { setMenu(false); run('arch', async () => { await cm.archiveCatalog(c.id); return 'Catalog archived.'; }); }}><Icon name="archive" />Archive catalog</button>
          </div>}</span>
      </div>}
    </header>

    <section className="panel readiness">
      <div className="ready-main"><Score value={r.score} size={72} />
        <div><p className="h3">Readiness {r.score} / 100</p><p className="muted">{r.ready} of {plural(r.total, 'product')} can be published{r.invalid ? ` · ${r.invalid} need fixing first` : ''}</p>
          <Stack parts={[{ n: r.valid, c: 'var(--green-700)', label: 'Valid' }, { n: r.warning, c: 'var(--amber-700)', label: 'Warning' }, { n: r.invalid, c: 'var(--red-500)', label: 'Invalid' }]} />
          <ul className="legend"><li style={{ '--c': 'var(--green-700)' } as React.CSSProperties}>Valid {r.valid}</li><li style={{ '--c': 'var(--amber-700)' } as React.CSSProperties}>Warning {r.warning}</li><li style={{ '--c': 'var(--red-500)' } as React.CSSProperties}>Invalid {r.invalid}</li></ul></div></div>
      <ul className="ready-figs">
        {([['published', 'Published', 'check'], ['failed', 'Failed', 'alert'], ['out_of_sync', 'Changes not synced', 'refresh'], ['not_published', 'Not published', 'clock']] as const).map(([k, l, i]) =>
          <li key={k}><button className="fig-btn" onClick={() => setMany({ publish: fp === k ? '' : k, tab: '' })} aria-pressed={fp === k}><Icon name={i} /><span>{l}</span><b>{count(k)}</b></button></li>)}
        <li><span className="fig-btn static"><Icon name="eye" /><span>In Meta review</span><b>{active.filter((p) => p.review === 'pending').length}</b></span></li>
        <li><span className="fig-btn static"><Icon name="x" /><span>Rejected by Meta</span><b>{active.filter((p) => p.review === 'rejected').length}</b></span></li>
      </ul>
    </section>

    <div className="tabs" role="tablist">{[['products', 'Products'], ['quality', `Issue report${r.byIssue.length ? ` (${r.byIssue.length})` : ''}`], ['feeds', `Feeds${feeds.length ? ` (${feeds.length})` : ''}`],
      ['diagnostics', `Diagnostics${diagCount ? ` (${diagCount})` : ''}`], ['log', 'Sync log']].map(([k, l]) =>
      <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => set('tab', k === 'products' ? '' : k)}>{l}</button>)}</div>

    {tab === 'products' && <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
        <span className="input-icon search"><Icon name="search" /><input type="search" placeholder="Search SKU or title" aria-label="Search SKU or title" value={q.get('q') || ''} onChange={(e) => set('q', e.target.value)} /></span>
        <Select variant="filter" label="Quality" value={fq} onChange={(v) => set('quality', v)} options={[{ value: '', label: 'Any' }, ...(['valid', 'warning', 'invalid'] as const).map((k) => ({ value: k, label: QUALITY_LABEL[k], meta: r[k] }))]} />
        <Select variant="filter" label="Publish" value={fp} onChange={(v) => set('publish', v)} options={[{ value: '', label: 'Any' }, ...(['published', 'failed', 'out_of_sync', 'not_published', 'delete_pending', 'deleted'] as const).map((k) => ({ value: k, label: PUBLISH_LABEL[k], meta: products.filter((p) => p.archived === archived && p.publish === k).length }))]} />
        {fi && <span className="chip">{ISSUE_TEXT[fi]}<button className="btn-link" aria-label="Clear issue filter" onClick={() => set('issue', '')}><Icon name="x" size={12} /></button></span>}
        {grp && <span className="chip">Item group <span className="mono">{grp}</span><button className="btn-link" aria-label="Clear item group filter" onClick={() => set('group', '')}><Icon name="x" size={12} /></button></span>}
        {diag && <span className="chip">{ERROR_BY_TYPE.get(diag.toUpperCase())?.title || diag}<button className="btn-link" aria-label="Clear diagnostic filter" onClick={() => set('diag', '')}><Icon name="x" size={12} /></button></span>}
        <label className="switch"><span className="toggle"><input type="checkbox" checked={archived} onChange={(e) => { set('archived', e.target.checked ? '1' : ''); setSel(new Set()); }} /><span /></span>Archived</label>
        <span className="filter-count">{plural(rows.length, 'product')}</span>
      </div>
      {admin && sel.size > 0 && <div className="bulk-bar" role="region" aria-label="Selected products">
        <b>{sel.size} selected</b>
        {!archived && <button className="btn btn-sm btn-on-dark" onClick={() => setPublishing([...sel])}><Icon name="send" />Publish</button>}
        {!archived && <button className="btn btn-sm btn-on-dark" onClick={() => setStock(true)}><Icon name="box" />Update stock</button>}
        {!archived && <button className="btn btn-sm btn-on-dark" onClick={() => setBulk(true)}><Icon name="edit" />Edit price or availability</button>}
        {!archived && <button className="btn btn-sm btn-ghost" onClick={() => run('archive', async () => { await cm.archiveProducts([...sel]); const n = sel.size; setSel(new Set()); return `${plural(n, 'product')} archived. Published ones are deleted from Meta at the next sync.`; })}><Icon name="archive" />Archive</button>}
        <button className="btn btn-sm btn-ghost" onClick={() => setSel(new Set())}>Clear</button>
      </div>}
      {rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name={products.length ? 'filter' : 'box'} size={20} /></span>
        {products.length ? <><strong>No products match.</strong><button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button></>
          : <><strong>No products yet.</strong>{admin && <div className="row"><button className="btn btn-secondary" onClick={() => set('edit', 'new')}><Icon name="plus" />Add product</button><button className="btn btn-secondary" onClick={() => set('import', '1')}><Icon name="upload" />Import file</button></div>}</>}</div> :
        <div className="table-wrap"><table className="table table-flat prod-table">
          <thead><tr>{admin && <th className="cb"><input type="checkbox" aria-label="Select all shown" checked={allOnPage} onChange={toggleAll} /></th>}<th>Product</th><th className="num">Price</th><th>Availability</th><th className="num">Stock</th><th>Quality</th><th>Publishing</th><th>Meta review</th><th>Updated</th></tr></thead>
          <tbody>{rows.map(({ product: p, issues, quality }) => <tr key={p.id} className={`row-click${quality === 'invalid' && !p.archived ? ' row-attention' : ''}`} onClick={(e) => { if ((e.target as HTMLElement).closest('input,button,a')) return; set('edit', p.id); }}>
            {admin && <td className="cb"><input type="checkbox" aria-label={`Select ${p.sku}`} checked={sel.has(p.id)} onChange={() => { const n = new Set(sel); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setSel(n); }} /></td>}
            <td><span className="who"><Thumb title={p.title} category={p.category} /><span className="prod-cell"><button className="link-plain" onClick={() => set('edit', p.id)}>{p.title || <i className="muted">No title</i>}</button><span className="sub mono">{p.sku || '—'}{p.category ? ` · ${p.category}` : ''}</span>
              {p.itemGroupId && (groupSize.get(p.itemGroupId) || 0) > 1 && <span className="variant-line"><button className="mini-chip" title="Show every variant of this item group" onClick={() => set('group', grp === p.itemGroupId ? '' : p.itemGroupId)}>{p.itemGroupId} · {groupSize.get(p.itemGroupId)} variants</button>
                <span className="sub">{variantLabel(p) || 'No size, color or gender'}</span></span>}</span></span></td>
            <td className="num nowrap">{money(p.price, p.currency)}</td>
            <td className="nowrap">{p.availability || <span className="muted">None</span>}</td>
            <td className="num nowrap"><StockCell n={p.inventory} /></td>
            <td>{p.archived ? <span className="muted">Not checked</span> : <><QualityBadge q={quality} />{issues.length > 0 && <span className="sub">{issues.find((i) => i.blocking)?.text || issues[0].text}{issues.length > 1 ? ` +${issues.length - 1}` : ''}</span>}</>}</td>
            <td><PublishBadge s={p.publish} />{p.error && <span className="sub danger-text">{p.error.message}</span>}</td>
            <td><ReviewBadge r={p.review} />{p.reviewReason && <span className="sub">{p.reviewReason}</span>}</td>
            <td className="nowrap muted">{ago(p.updatedAt)}</td>
          </tr>)}</tbody></table></div>}
      <p className="note panel-note"><Icon name="alert" />3Dolphins keeps product content; Meta decides the review. A Warning does not block publishing; an Invalid product cannot be published.</p>
    </section>}

    {tab === 'quality' && <section className="panel">
      <div className="panel-head"><h2 className="h2">Issue report</h2><span className="muted">{plural(r.byIssue.reduce((n, i) => n + i.count, 0), 'issue')} across {plural(r.total, 'active product')}</span></div>
      {r.byIssue.length === 0 ? <p className="ok-text row"><Icon name="check" />No issues. Every product is ready.</p> :
        <ul className="fig-list">{r.byIssue.map((i) => <li key={i.code} className="fig-row">
          <span className={`fig-icon ${i.blocking ? 'fig-bad' : 'fig-warn'}`}><Icon name={i.blocking ? 'alert' : 'clock'} /></span>
          <span className="fig-label"><b>{ISSUE_TEXT[i.code]}</b><span className="sub">{i.blocking ? 'Blocks publishing (Meta requires it)' : 'Warning: publishable, but fix it for better results'}</span>
            <span className="issue-products">{checked.filter((x) => !x.product.archived && x.issues.some((y) => y.code === i.code)).slice(0, 6).map((x) =>
              <button key={x.product.id} className="mini-chip" onClick={() => set('edit', x.product.id)}>{x.product.sku || x.product.title || 'Untitled'}</button>)}</span></span>
          <span className="fig-value">{i.count}</span>
          <button className="fig-link" onClick={() => { const n = new URLSearchParams(); n.set('issue', i.code); setQ(n); }}>Show</button>
        </li>)}</ul>}
    </section>}

    {tab === 'feeds' && <FeedsPanel catalog={c} admin={admin} toast={toast} />}

    {tab === 'diagnostics' && <DiagnosticsPanel products={products} feeds={feeds} uploads={uploads} batches={batches} onOpenProduct={(id) => set('edit', id)}
      onShowItems={(type) => { const n = new URLSearchParams(); n.set('diag', type); setQ(n); }} />}

    {tab === 'log' && <section className="panel panel-flush">
      <div className="table-wrap"><table className="table table-flat"><thead><tr><th>When</th><th>What</th><th>Result</th><th>By</th></tr></thead>
        <tbody>{db.syncRuns.filter((s) => s.catalogId === c.id).map((s) => <tr key={s.id}><td className="nowrap">{ago(s.at)}</td>
          <td><span className="badge">{{ publish: 'Publish', sync: 'Sync', retry: 'Retry', import: 'Import', pull: 'Pull from Meta', feed: 'Feed upload', batch: 'Stock update' }[s.kind]}</span></td>
          <td>{s.detail}{s.failed > 0 && <span className="sub danger-text">{s.failed} failed</span>}</td><td>{s.by}</td></tr>)}
          {!db.syncRuns.some((s) => s.catalogId === c.id) && <tr><td colSpan={4} className="empty">Nothing has run yet.</td></tr>}</tbody></table></div>
    </section>}

    {publishing !== false && <PublishDialog catalogId={c.id} ids={publishing} onClose={() => setPublishing(false)} onDone={(t) => { setPublishing(false); setSel(new Set()); toast(t); }} />}
    {stock && <StockDialog catalogId={c.id} ids={[...sel]} onClose={() => setStock(false)} onDone={(t) => { setStock(false); setSel(new Set()); toast(t); }} />}
    {bulk && <BulkEdit ids={[...sel]} onClose={() => setBulk(false)} onDone={(n) => { setBulk(false); setSel(new Set()); toast(`${plural(n, 'product')} updated. Sync to send the change to Meta.`); }} />}
    {renaming && <RenameCatalog current={c.name} metaName={c.metaCatalogName} onClose={() => setRenaming(false)}
      onSave={async (v) => { await cm.renameCatalog(c.id, v); setRenaming(false); toast(`Renamed to “${v.trim()}”.`); }} />}
    {sourceDlg && <ChangeSource current={c.source} onClose={() => setSourceDlg(false)} onSave={async (s) => { await cm.changeSource(c.id, s); setSourceDlg(false); toast(`Primary source is now ${SOURCE_LABEL[s]}.`); }} />}
    {editing && <ProductEditor catalog={c} product={editProduct} readOnly={!admin} onClose={() => set('edit', '')} onSaved={(t) => { set('edit', ''); toast(t); }} />}
    {q.get('import') && admin && <ImportWizard catalog={c} onClose={() => set('import', '')} onDone={(t) => { set('import', ''); toast(t); }} />}
    {node}
  </section>;
}

function PublishDialog({ catalogId, ids, onClose, onDone }: { catalogId: string; ids: string[] | null; onClose: () => void; onDone: (t: string) => void }) {
  const { networkId } = useNet(); const { db, publish } = useCommerce(networkId);
  const c = db.catalogs.find((x) => x.id === catalogId)!;
  const checked = checkCatalog(db.products.filter((p) => p.catalogId === catalogId), c.currency)
    .filter((x) => !x.product.archived && (ids ? ids.includes(x.product.id) : ['not_published', 'failed', 'out_of_sync'].includes(x.product.publish)));
  const ready = checked.filter((x) => x.quality !== 'invalid'); const blocked = checked.filter((x) => x.quality === 'invalid');
  const [busy, setBusy] = useState(false); const [result, setResult] = useState<Awaited<ReturnType<typeof publish>> | null>(null); const [error, setError] = useState<string | null>(null);
  const go = async () => { setBusy(true); setError(null); try { setResult(await publish(catalogId, ids)); } catch (e) { setError(e instanceof CommerceError ? e.message : 'Publishing failed. Try again.'); } finally { setBusy(false); } };
  if (result) return <Dialog title="Publishing finished" onClose={() => onDone(`${result.ok} published to Meta.`)}>
    <ul className="fig-list">
      <li className="fig-row"><span className="fig-icon fig-ok"><Icon name="check" /></span><span className="fig-label">Published</span><span className="fig-value">{result.ok}</span></li>
      <li className="fig-row"><span className="fig-icon fig-bad"><Icon name="alert" /></span><span className="fig-label">Failed on Meta</span><span className="fig-value">{result.failed}</span></li>
      {result.pending > 0 && <li className="fig-row"><span className="fig-icon"><Icon name="clock" /></span><span className="fig-label">Still processing on Meta (Sync reads the result)</span><span className="fig-value">{result.pending}</span></li>}
      {result.deleted > 0 && <li className="fig-row"><span className="fig-icon"><Icon name="archive" /></span><span className="fig-label">Deleted on Meta</span><span className="fig-value">{result.deleted}</span></li>}
      <li className="fig-row"><span className="fig-icon"><Icon name="x" /></span><span className="fig-label">Blocked by quality</span><span className="fig-value">{result.blocked.length}</span></li></ul>
    {result.failures.length > 0 && <div className="alert alert-danger"><strong>What Meta said</strong>{result.failures.map((f) => <span key={f.sku} className="block"><span className="mono">{f.sku}</span>: {f.message}</span>)}<span className="block muted">Permanent errors must be fixed before a retry.</span></div>}
    <p className="hint">New products go into Meta's review. Sync later to read the review results.</p>
    <div className="row-end"><button className="btn btn-primary" onClick={() => onDone(`${result.ok} published to Meta.`)}>Done</button></div></Dialog>;
  return <Dialog title={ids ? `Publish ${plural(ids.length, 'selected product')}` : 'Publish to Meta'} onClose={onClose}>
    <p>{ready.length ? <><b>{plural(ready.length, 'product')}</b> will be sent to the Meta catalog <b>{c.metaCatalogName || `${c.name} (new)`}</b>.</> : 'Nothing here can be published yet.'}</p>
    {db.connection.status !== 'connected' && <div className="alert alert-danger"><strong>Meta access has expired.</strong><span>An admin must re-authorize Meta first.</span></div>}
    {blocked.length > 0 && <div className="blocked"><p className="h3">{plural(blocked.length, 'product')} blocked</p>
      <ul>{blocked.map((x) => <li key={x.product.id}><span className="mono">{x.product.sku || '(no SKU)'}</span><span>{x.issues.filter((i) => i.blocking).map((i) => i.text).join(' · ')}</span></li>)}</ul></div>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready.length || busy || db.connection.status !== 'connected'} aria-busy={busy || undefined} onClick={go}>{busy ? <><span className="spinner" />Publishing</> : `Publish ${ready.length}`}</button></div>
  </Dialog>;
}

function BulkEdit({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: (n: number) => void }) {
  const { networkId } = useNet(); const { bulkEdit } = useCommerce(networkId);
  const [availability, setAvailability] = useState(''); const [price, setPrice] = useState(''); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (!availability && !price) return setError('Change at least one field.'); if (price && !/^\d+(\.\d{1,2})?$/.test(price)) return setError('Enter the price as a number, for example 125000.');
    setBusy(true); await bulkEdit(ids, { ...(availability ? { availability } : {}), ...(price ? { price } : {}) }); onDone(ids.length); };
  return <Dialog title={`Edit ${plural(ids.length, 'product')}`} onClose={onClose}><form className="stack" onSubmit={save}>
    <div className="field"><label htmlFor="ba">Availability</label><Select id="ba" value={availability} onChange={setAvailability} placeholder="Keep as it is" options={[{ value: '', label: 'Keep as it is' }, ...AVAILABILITY.map((a) => ({ value: a, label: a }))]} /></div>
    <div className="field"><label htmlFor="bp">Price</label><input id="bp" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Keep as it is" /></div>
    <p className="hint">Published products are marked “Changes not synced” until the next sync.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>Apply</button></div></form></Dialog>;
}

function ChangeSource({ current, onClose, onSave }: { current: Source; onClose: () => void; onSave: (s: Source) => Promise<void> }) {
  const [s, setS] = useState<Source>(current); const [busy, setBusy] = useState(false);
  return <Dialog title="Change the primary source?" onClose={onClose}>
    <p>Each catalog has one primary source so updates never conflict. Products already here keep the source they came from.</p>
    <div className="field"><label htmlFor="cs">New primary source</label><Select id="cs" value={s} onChange={(v) => setS(v as Source)} options={(Object.keys(SOURCE_LABEL) as Source[]).filter((k) => k !== 'mbe').map((k) => ({ value: k, label: SOURCE_LABEL[k] }))} /></div>
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={s === current || busy} onClick={async () => { setBusy(true); await onSave(s); }}>Change source</button></div>
  </Dialog>;
}

/** Update stock (inventory) of the selected products with one items_batch request: Meta gets the new quantity and availability in
 *  near real time, without a full sync (Meta Catalog overview, "Real-time Updates"). */
function StockDialog({ catalogId, ids, onClose, onDone }: { catalogId: string; ids: string[]; onClose: () => void; onDone: (t: string) => void }) {
  const { networkId } = useNet(); const { db, updateInventory } = useCommerce(networkId);
  const list = ids.map((id) => db.products.find((p) => p.id === id)!).filter(Boolean);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(list.map((p) => [p.id, p.inventory === null ? '' : String(p.inventory)])));
  const [all, setAll] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const changed = list.filter((p) => vals[p.id].trim() !== '' && vals[p.id].trim() !== String(p.inventory ?? ''));
  const badRows = list.filter((p) => vals[p.id].trim() !== '' && !/^\d+$/.test(vals[p.id].trim()));
  const onMeta = changed.filter((p) => p.firstPublishedAt && p.publish !== 'not_published').length;
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (badRows.length) return setError('Stock must be a whole number of 0 or more.'); if (!changed.length) return setError('Change at least one number.');
    setBusy(true); setError(null);
    try { const r = await updateInventory(catalogId, changed.map((p) => ({ id: p.id, inventory: Number(vals[p.id].trim()) })));
      onDone(`Stock updated: ${r.sent} sent to Meta${r.local ? `, ${r.local} kept in 3Dolphins only` : ''}${r.errors.length ? `, ${r.errors.length} not found on Meta` : ''}.`); }
    catch (err) { setError(err instanceof CommerceError ? err.message : 'Could not update stock. Try again.'); setBusy(false); } };
  return <Dialog title={`Update stock of ${plural(list.length, 'product')}`} onClose={onClose}><form className="stack" onSubmit={save}>
    <p className="muted">Sends quantity_to_sell_on_facebook straight to Meta with a batch request. Stock 0 marks a product out of stock; stock above 0 puts an out-of-stock product back in stock.</p>
    {list.length > 1 && <div className="row stock-all"><label htmlFor="st-all">Set all to</label><input id="st-all" inputMode="numeric" className="stock-input" value={all} onChange={(e) => setAll(e.target.value)} />
      <button type="button" className="btn btn-secondary btn-sm" disabled={!/^\d+$/.test(all.trim())} onClick={() => setVals(Object.fromEntries(list.map((p) => [p.id, all.trim()])))}>Apply</button></div>}
    <div className="table-wrap stock-table"><table className="table table-flat"><thead><tr><th>Product</th><th className="num">Now</th><th className="num">New stock</th></tr></thead>
      <tbody>{list.map((p) => <tr key={p.id}><td><b>{p.title}</b><span className="sub mono">{p.sku}{variantLabel(p) ? ` · ${variantLabel(p)}` : ''}{!p.firstPublishedAt ? ' · not on Meta' : ''}</span></td>
        <td className="num"><StockCell n={p.inventory} /></td>
        <td className="num"><input className="stock-input" inputMode="numeric" aria-label={`New stock for ${p.sku}`} value={vals[p.id]} aria-invalid={badRows.includes(p) || undefined}
          onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })} placeholder="—" /></td></tr>)}</tbody></table></div>
    <p className="hint">{changed.length ? `${plural(changed.length, 'change')}: ${onMeta} go to Meta now, ${changed.length - onMeta} stay in 3Dolphins until published.` : 'No changes yet.'}</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>{busy ? <><span className="spinner" />Sending</> : 'Update stock'}</button></div>
  </form></Dialog>;
}

/** Rename a catalog in 3Dolphins. The Meta catalog keeps its own name. */
function RenameCatalog({ current, metaName, onClose, onSave }: { current: string; metaName: string | null; onClose: () => void; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState(current); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!v.trim()) return setError('Give the catalog a name.');
    setBusy(true); setError(null);
    try { await onSave(v); } catch (err) { setError(err instanceof CommerceError ? err.message : 'Not saved. Try again.'); setBusy(false); }
  };
  return <Dialog title="Rename catalog" onClose={onClose}><form className="stack" onSubmit={save}>
    <div className="field"><label htmlFor="rc-name">Catalog name</label><input id="rc-name" value={v} onChange={(e) => setV(e.target.value)} maxLength={80} autoFocus />
      {metaName && <p className="hint">Only the name in 3Dolphins changes. On Meta it stays “{metaName}”.</p>}</div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy || v.trim() === current} aria-busy={busy || undefined}>Save</button></div>
  </form></Dialog>;
}
