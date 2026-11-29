// Catalogs (FR-CAT-01 to -06): the list and the "New catalog" flow with its four sources (Figma "Add catalog source").
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet, useTitle, useToast } from '../coex/common';
import { checkCatalog, readiness } from './quality';
import { CommerceError, createMetaCatalog, listMetaCatalogs, listMetaProducts, metaFailure, useCommerce, type MetaCatalog } from './store';
import type { Channel, Source } from './types';
import { SOURCE_LABEL } from './types';
import { ago, ChannelMark, plural, Score } from './ui';

export const SOURCE_ICON: Record<Source, IconName> = { manual: 'edit', file: 'upload', mbe: 'grid', catalog_api: 'plug' };

export function Catalogs() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Catalogs · 3Dolphins`);
  const { db } = useCommerce(networkId); const nav = useNavigate();
  const [creating, setCreating] = useState(false); const [showArchived, setShowArchived] = useState(false);
  const { node } = useToast();
  const rows = useMemo(() => db.catalogs.filter((c) => showArchived || c.status === 'active').map((c) => {
    const products = db.products.filter((p) => p.catalogId === c.id);
    const r = readiness(checkCatalog(products, c.currency));
    const channels = (Object.keys(db.connection.assets) as Channel[]).filter((ch) => db.connection.assets[ch]?.catalogId === c.id);
    return { c, r, published: products.filter((p) => !p.archived && p.publish === 'published').length, failed: products.filter((p) => !p.archived && p.publish === 'failed').length, channels };
  }), [db, showArchived]);
  const connected = db.connection.status === 'connected';
  return <section className="page">
    <header className="page-header">
      <div><div className="row"><h1 className="h1">Catalogs</h1></div>
        <p className="muted">Manage products, check their quality and publish them to Meta for WhatsApp, Messenger and Instagram.</p>
        <p className="hint">On WhatsApp, only Business API numbers can send from a catalog. Members’ own phones (Coexistence) cannot, as Meta does not support it. <Link to={`/n/${networkId}/settings`}>Business API numbers are in Settings</Link>.</p></div>
      {role === 'admin' && <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />New catalog</button>}
    </header>
    {!connected && <div className="alert alert-warning" role="status"><Icon name="alert" /><strong>{db.connection.status === 'token_expired' ? 'Meta access has expired.' : 'Meta is not connected.'}</strong>
      <span>You can still add products and check their quality; publishing needs Meta.</span><Link to={`/n/${networkId}/commerce/connection`}>Open Meta connection</Link></div>}
    <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar">
        <label className="switch"><span className="toggle"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /><span /></span>Show archived</label>
        <span className="filter-count">{plural(rows.length, 'catalog')}</span>
      </div>
      {rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="box" size={20} /></span><strong>No catalogs yet.</strong>
        <p>{role === 'admin' ? 'Create one and choose how its products come in: by hand, from a file, or from Meta.' : "Your network's admins create catalogs."}</p></div> :
        <div className="table-wrap"><table className="table table-flat">
          <thead><tr><th>Catalog</th><th>Source</th><th className="num">Products</th><th>Readiness</th><th>On Meta</th><th>Used by</th><th>Last sync</th></tr></thead>
          <tbody>{rows.map(({ c, r, published, failed, channels }) => <tr key={c.id} className="row-click" onClick={() => nav(`/n/${networkId}/commerce/catalogs/${c.id}`)}>
            <td><Link className="owner-link" to={`/n/${networkId}/commerce/catalogs/${c.id}`}>{c.name}</Link><span className="sub">{c.currency}{c.status === 'archived' ? ' · Archived' : ''}</span></td>
            <td><span className="src-inline"><Icon name={SOURCE_ICON[c.source]} size={14} />{SOURCE_LABEL[c.source]}</span></td>
            <td className="num">{r.total}</td>
            <td><span className="row nowrap"><Score value={r.score} size={30} /><span className="sub">{r.ready} of {r.total} ready</span></span></td>
            <td>{c.metaCatalogId ? <><span>{plural(published, 'published', 'published')}</span>{failed > 0 && <span className="sub danger-text">{failed} failed</span>}</> : <span className="muted">Not on Meta yet</span>}</td>
            <td>{channels.length ? <span className="row">{channels.map((ch) => <ChannelMark key={ch} channel={ch} label={false} />)}</span> : <span className="muted">No channel</span>}</td>
            <td className="nowrap">{ago(c.lastSyncAt)}</td>
          </tr>)}</tbody></table></div>}
    </section>
    {creating && <NewCatalog onClose={() => setCreating(false)} onDone={(id, then) => { setCreating(false); nav(`/n/${networkId}/commerce/catalogs/${id}${then ? `?${then}=1` : ''}`); }} />}
    {node}
  </section>;
}

const SOURCES: { s: Source; title: string; text: string; tag?: string }[] = [
  { s: 'manual', title: 'Add manually', text: 'Create products one by one in a form. Good for small catalogs and for correcting imported products.' },
  { s: 'file', title: 'Upload CSV / XLSX', text: 'Drag in a file of up to 50 MB, map its columns, preview and confirm. Large files run in the background.' },
  { s: 'mbe', title: 'Meta Business Extension', text: "Meta's guided pop-up creates or connects your business portfolio, Page and catalog.", tag: 'Needs Meta partner approval' },
  { s: 'catalog_api', title: 'Catalog API', text: 'Connect a catalog you already have on Meta, import its products into 3Dolphins and keep them in sync.' },
];

function NewCatalog({ onClose, onDone }: { onClose: () => void; onDone: (id: string, then?: 'add' | 'import') => void }) {
  const { networkId } = useNet(); const { db, createCatalog, demo } = useCommerce(networkId);
  const [step, setStep] = useState<1 | 2 | 3>(1); const [name, setName] = useState(''); const [currency, setCurrency] = useState('IDR');
  const [source, setSource] = useState<Source>('manual'); const [metaId, setMetaId] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const connected = db.connection.status === 'connected';
  const usedMeta = new Map(db.catalogs.filter((c) => c.metaCatalogId && c.status === 'active').map((c) => [c.metaCatalogId!, c.name]));
  // The catalogs the business can reach on Meta: read from Meta through the service when the Catalog API step opens.
  const [meta, setMeta] = useState<{ business: { name: string | null }; rows: MetaCatalog[] } | null>(null); const [metaError, setMetaError] = useState<string | null>(null);
  const loadMeta = useCallback(async () => { setMetaError(null); try { setMeta(await listMetaCatalogs(networkId)); } catch (e) { setMetaError(metaFailure(e).message); } }, [networkId]);
  useEffect(() => { if (step === 3 && source === 'catalog_api' && !meta) loadMeta(); }, [step, source, meta, loadMeta]);
  const create = async () => {
    setBusy(true); setError(null);
    try {
      if (source === 'catalog_api') {
        const mc = meta!.rows.find((x) => x.id === metaId)!;
        let items; try { items = (await listMetaProducts(networkId, mc.id)).rows; } catch (e) { throw metaFailure(e); }
        const c = await createCatalog({ name, currency, source, metaCatalogId: mc.id, metaCatalogName: mc.name, items }); onDone(c.id);
      }
      else if (source === 'mbe') { const c = await createCatalog({ name, currency, source, metaCatalogId: String(61580000000 + Math.floor(Math.random() * 1e6)), metaCatalogName: `${name} (Meta Business Extension)` }); onDone(c.id, 'add'); }
      else {
        // Added by hand or from a file: the catalog is created on Meta first, then here with that Meta catalog.
        if (db.catalogs.some((c) => c.status === 'active' && c.name.trim().toLowerCase() === name.trim().toLowerCase())) throw new CommerceError('name_taken', 'A catalog with this name already exists.');
        let mc; try { mc = await createMetaCatalog(networkId, name.trim()); } catch (e) { throw metaFailure(e); }
        const c = await createCatalog({ name, currency, source, metaCatalogId: mc.id, metaCatalogName: mc.name }); onDone(c.id, source === 'file' ? 'import' : 'add');
      }
    } catch (e) { setError(e instanceof CommerceError ? e.message : 'Something went wrong. Try again.'); setBusy(false); }
  };
  if (step === 1) return <Dialog title="New catalog" onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return setError('Give the catalog a name.'); setError(null); setStep(2); }}>
    <p className="step-of">Step 1 of {source === 'manual' || source === 'file' ? 2 : 3} · Name and currency</p>
    <div className="field"><label htmlFor="cn">Catalog name</label><input id="cn" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example Prima Parts – Surabaya" autoFocus maxLength={80} /></div>
    <div className="field"><label htmlFor="cur">Currency</label><Select id="cur" value={currency} onChange={setCurrency} options={[{ value: 'IDR', label: 'IDR – Indonesian rupiah' }, { value: 'USD', label: 'USD – US dollar' }, { value: 'SGD', label: 'SGD – Singapore dollar' }]} />
      <span className="hint">One currency per catalog. Every product price is in this currency.</span></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary">Continue</button></div></form></Dialog>;
  if (step === 2) return <Dialog title="Add catalog source" wide onClose={onClose}>
    <p className="step-of">Step 2 · How products come into “{name}”</p>
    <div className="src-cards" role="radiogroup" aria-label="Catalog source">{SOURCES.map((x) => {
      const needsMeta = x.s === 'mbe' || x.s === 'catalog_api'; const off = (needsMeta && !connected) || (x.s === 'mbe' && !db.connection.mbeEligible);
      return <button type="button" key={x.s} role="radio" aria-checked={source === x.s} aria-disabled={off || undefined} className={`src-card${source === x.s ? ' is-on' : ''}`} onClick={() => !off && setSource(x.s)}>
        <span className="src-card-icon"><Icon name={SOURCE_ICON[x.s]} /></span>
        <span className="src-card-body"><b>{x.title}</b><span>{x.text}</span>
          {x.tag && <span className="src-tag">{x.tag}</span>}
          {off && <span className="src-why">{needsMeta && !connected ? 'Connect Meta first.' : '3Dolphins is not approved for it yet. Use Catalog API instead.'}</span>}</span>
      </button>; })}</div>
    {!db.connection.mbeEligible && <p className="note"><Icon name="flask" />Test control: <button className="btn-link" onClick={() => demo.mbe(true)}>pretend Meta approved 3Dolphins for Meta Business Extension</button></p>}
    <p className="hint">A catalog has one primary source, so updates never conflict. You can change it later with a confirmation.</p>
    {(source === 'manual' || source === 'file') && <p className="hint">The catalog is also created on Meta, as an e-commerce catalog, so it can be connected to WhatsApp.</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(1)}><Icon name="back" />Back</button>
      {source === 'manual' || source === 'file' ? <button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={create}>{source === 'file' ? 'Create and upload a file' : 'Create and add products'}</button>
        : <button className="btn btn-primary" onClick={() => setStep(3)}>Continue</button>}</div>
  </Dialog>;
  if (source === 'mbe') return <Dialog title="Meta Business Extension" onClose={onClose}>
    <p className="step-of">Step 3 of 3 · Meta's pop-up (simulated)</p>
    <div className="meta-pop"><p className="meta-pop-head"><Icon name="grid" />Connect to Meta</p>
      <dl className="kv"><dt>Business</dt><dd>{db.connection.business?.name}</dd><dt>Page</dt><dd>Prima Otomotif</dd><dt>Catalog</dt><dd>Create new: “{name}”</dd></dl>
      <p className="hint">In the real flow Meta shows this window; 3Dolphins receives the business, Page and catalog ids when it closes.</p></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(2)}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={create}>Finish in Meta</button></div>
  </Dialog>;
  return <Dialog title="Connect a Meta catalog" onClose={onClose}>
    <p className="step-of">Step 3 of 3 · Catalogs {meta?.business.name || 'your business'} can reach on Meta</p>
    {metaError ? <div className="alert alert-danger" role="alert"><strong>{metaError}</strong><button type="button" className="btn btn-secondary" onClick={loadMeta}>Retry</button></div>
      : !meta ? <div aria-busy="true"><span className="sr-only" role="status">Loading catalogs from Meta</span><div className="skeleton" style={{ height: 120 }} /></div>
      : !meta.rows.length ? <p className="muted">There are no catalogs on Meta yet. Create one in Commerce Manager, or choose another source.</p>
      : <div className="stack-s" role="radiogroup" aria-label="Meta catalog">{meta.rows.map((mc) => { const used = usedMeta.get(mc.id);
      return <label key={mc.id} className={`pick-row${metaId === mc.id ? ' is-on' : ''}${used ? ' is-off' : ''}`}><input type="radio" name="mc" disabled={!!used} checked={metaId === mc.id} onChange={() => setMetaId(mc.id)} />
        <span><b>{mc.name}</b><span className="sub">{used ? `Already used by “${used}”` : `${mc.sharedBy ? `Shared by ${mc.sharedBy} · ` : ''}${plural(mc.productCount, 'item')} · id ${mc.id}`}</span></span></label>; })}</div>}
    <p className="hint">Products are imported into 3Dolphins and keep their source. Pull again any time to bring in new items.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(2)}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={!metaId || busy} aria-busy={busy || undefined} onClick={create}>Connect and import</button></div>
  </Dialog>;
}
