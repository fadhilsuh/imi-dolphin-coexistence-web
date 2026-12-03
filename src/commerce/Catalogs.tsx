// Catalogs (FR-CAT-01 to -06): the list and the "New catalog" flow with its four sources (Figma "Add catalog source").
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet, useTitle, useToast } from '../coex/common';
import { checkCatalog, readiness } from './quality';
import { CommerceError, createMetaCatalog, listMetaCatalogs, listMetaProducts, metaFailure, useCommerce, type MetaCatalog } from './store';
import { ApiError } from '../api/client';
import { loadSdk, openCatalogLogin, type CatalogLogin } from '../owner/meta';
import type { Source } from './types';
import { SOURCE_LABEL } from './types';
import { ago, plural, Score } from './ui';

export const SOURCE_ICON: Record<Source, IconName> = { manual: 'edit', file: 'upload', mbe: 'grid', catalog_api: 'plug' };

export function Catalogs() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Catalogs · 3Dolphins`);
  const { db } = useCommerce(networkId); const nav = useNavigate();
  const [creating, setCreating] = useState(false); const [showArchived, setShowArchived] = useState(false);
  const { node } = useToast();
  const rows = useMemo(() => db.catalogs.filter((c) => showArchived || c.status === 'active').map((c) => {
    const products = db.products.filter((p) => p.catalogId === c.id);
    const r = readiness(checkCatalog(products, c.currency));
    return { c, r, published: products.filter((p) => !p.archived && p.publish === 'published').length, failed: products.filter((p) => !p.archived && p.publish === 'failed').length };
  }), [db, showArchived]);
  return <section className="page">
    <header className="page-header">
      <div><div className="row"><h1 className="h1">Catalogs</h1></div>
        <p className="muted">Catalogs on Meta: import one you have, or create one, then manage its products and their quality.</p>
        <p className="hint">On WhatsApp, only Business API numbers can send from a catalog. Members’ own phones (Coexistence) cannot, as Meta does not support it. <Link to={`/n/${networkId}/settings`}>Business API numbers are in Settings</Link>.</p></div>
      {role === 'admin' && <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />New catalog</button>}
    </header>
    <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar">
        <label className="switch"><span className="toggle"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /><span /></span>Show archived</label>
        <span className="filter-count">{plural(rows.length, 'catalog')}</span>
      </div>
      {rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="box" size={20} /></span><strong>No catalogs yet.</strong>
        <p>{role === 'admin' ? 'Import a catalog you have on Meta, or create one by hand or from a file.' : "Your network's admins add catalogs."}</p></div> :
        <div className="table-wrap"><table className="table table-flat">
          <thead><tr><th>Catalog</th><th>Source</th><th className="num">Products</th><th>Readiness</th><th>On Meta</th><th>Last sync</th></tr></thead>
          <tbody>{rows.map(({ c, r, published, failed }) => <tr key={c.id} className="row-click" onClick={() => nav(`/n/${networkId}/commerce/catalogs/${c.id}`)}>
            <td><Link className="owner-link" to={`/n/${networkId}/commerce/catalogs/${c.id}`}>{c.name}</Link><span className="sub">{c.currency}{c.status === 'archived' ? ' · Archived' : ''}</span></td>
            <td><span className="src-inline"><Icon name={SOURCE_ICON[c.source]} size={14} />{SOURCE_LABEL[c.source]}</span></td>
            <td className="num">{r.total}</td>
            <td><span className="row nowrap"><Score value={r.score} size={30} /><span className="sub">{r.ready} of {r.total} ready</span></span></td>
            <td>{c.metaCatalogId ? <><span>{plural(published, 'published', 'published')}</span>{failed > 0 && <span className="sub danger-text">{failed} failed</span>}</> : <span className="muted">Not on Meta yet</span>}</td>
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
  { s: 'catalog_api', title: 'Catalog API', text: 'Connect a catalog you already have on Meta, import its products into 3Dolphins and keep them in sync.' },
];

/** The service's code when Meta refuses to create a catalog because 3Dolphins is not an admin of the business. With `login`, an admin
 *  of the number's business can sign in with Facebook to create it; login_not_admin: the account signed in with is not one either. */
const NOT_ALLOWED = 'catalog_create_not_allowed';
const REFUSED = [NOT_ALLOWED, 'login_not_admin', 'login_failed'];

function NewCatalog({ onClose, onDone }: { onClose: () => void; onDone: (id: string, then?: 'add' | 'import') => void }) {
  const { networkId } = useNet(); const { db, createCatalog } = useCommerce(networkId);
  const [step, setStep] = useState<1 | 2 | 3>(1); const [name, setName] = useState(''); const [currency, setCurrency] = useState('IDR');
  const [source, setSource] = useState<Source>('manual'); const [metaId, setMetaId] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [notAllowed, setNotAllowed] = useState(false); // Meta refused: 3Dolphins is not an admin of the business
  const [login, setLogin] = useState<CatalogLogin | null>(null); // then an admin of the number's business can sign in to create it
  const [noAccess, setNoAccess] = useState<{ id: string; then: 'add' | 'import' } | null>(null); // created, but Meta did not let 3Dolphins manage it
  const usedMeta = new Map(db.catalogs.filter((c) => c.metaCatalogId && c.status === 'active').map((c) => [c.metaCatalogId!, c.name]));
  // The catalogs the business can reach on Meta: read from Meta through the service when the Catalog API step opens.
  const [meta, setMeta] = useState<{ source?: 'mbe' | 'client' | 'partner'; business: { name: string | null }; rows: MetaCatalog[] } | null>(null); const [metaError, setMetaError] = useState<string | null>(null);
  const loadMeta = useCallback(async () => { setMetaError(null); try { setMeta(await listMetaCatalogs(networkId)); } catch (e) { setMetaError(metaFailure(e).message); } }, [networkId]);
  useEffect(() => { if (step === 3 && source === 'catalog_api' && !meta) loadMeta(); }, [step, source, meta, loadMeta]);
  const create = async (code?: string) => {
    setBusy(true); setError(null);
    try {
      if (source === 'catalog_api') {
        const mc = meta!.rows.find((x) => x.id === metaId)!;
        let items; try { items = (await listMetaProducts(networkId, mc.id)).rows; } catch (e) { throw metaFailure(e); }
        const c = await createCatalog({ name, currency, source, metaCatalogId: mc.id, metaCatalogName: mc.name, items }); onDone(c.id);
      }
      else {
        // Added by hand or from a file: the catalog is created on Meta first, then here with that Meta catalog.
        if (db.catalogs.some((c) => c.status === 'active' && c.name.trim().toLowerCase() === name.trim().toLowerCase())) throw new CommerceError('name_taken', 'A catalog with this name already exists.');
        let mc; try { mc = await createMetaCatalog(networkId, name.trim(), code); }
        catch (e) {
          if (!(e instanceof ApiError && REFUSED.includes(e.code))) throw metaFailure(e);
          const l = e.body.login as CatalogLogin | undefined;
          if (l) { setLogin(l); if (!l.simulated) loadSdk(l).catch(() => {}); } // ready before the press that opens Meta's window
          throw new CommerceError(e.code, e.message);
        }
        const c = await createCatalog({ name, currency, source, metaCatalogId: mc.id, metaCatalogName: mc.name });
        const then = source === 'file' ? 'import' : 'add';
        if (mc.access === false) { setNoAccess({ id: c.id, then }); setBusy(false); return; }
        onDone(c.id, then);
      }
    } catch (e) {
      setNotAllowed(e instanceof CommerceError && REFUSED.includes(e.code));
      setError(e instanceof CommerceError ? e.message : 'Something went wrong. Try again.'); setBusy(false);
    }
  };
  const switchToCatalogApi = () => { setSource('catalog_api'); setError(null); setNotAllowed(false); setStep(3); };
  // Opened from the press itself, or the browser blocks Meta's window.
  const signIn = async () => {
    if (!login) return;
    setError(null);
    const o = await openCatalogLogin(login);
    if (o.kind === 'code') return create(o.code);
    setError(o.kind === 'blocked' ? 'The browser blocked Meta’s window. Allow pop-ups for this site, then try again.' : 'Meta’s window was closed before you signed in. Try again.');
  };
  if (noAccess) return <Dialog title="Catalog created on Meta" onClose={() => onDone(noAccess.id, noAccess.then)}>
    <div className="alert alert-info" role="status"><strong>“{name}” is in your business on Meta, but Meta did not give 3Dolphins access to it.</strong>
      <span>Until it does, products cannot be published to it. On Meta, open Business settings → Data sources → Catalogs → “{name}”, and give the 3Dolphins system user Manage catalog.</span></div>
    <div className="row-end"><button className="btn btn-primary" onClick={() => onDone(noAccess.id, noAccess.then)}>Continue</button></div>
  </Dialog>;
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
      return <button type="button" key={x.s} role="radio" aria-checked={source === x.s} className={`src-card${source === x.s ? ' is-on' : ''}`} onClick={() => setSource(x.s)}>
        <span className="src-card-icon"><Icon name={SOURCE_ICON[x.s]} /></span>
        <span className="src-card-body"><b>{x.title}</b><span>{x.text}</span>
          {x.tag && <span className="src-tag">{x.tag}</span>}</span>
      </button>; })}</div>
    <p className="hint">A catalog has one primary source, so updates never conflict. You can change it later with a confirmation.</p>
    {(source === 'manual' || source === 'file') && <p className="hint">The catalog is also created on Meta, as an e-commerce catalog, so it can be connected to WhatsApp.</p>}
    {error && (notAllowed || login) ? <div className="alert alert-danger" role="alert"><strong>{error}</strong>
      <span className="row">
        {login && (source === 'manual' || source === 'file') && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={signIn}>Sign in with Facebook</button>}
        <button type="button" className="btn btn-secondary" onClick={switchToCatalogApi}><Icon name="plug" />Use Catalog API</button></span></div>
      : error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(1)}><Icon name="back" />Back</button>
      {source === 'manual' || source === 'file' ? <button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => (login ? signIn() : create())}>{source === 'file' ? 'Create and upload a file' : 'Create and add products'}</button>
        : <button className="btn btn-primary" onClick={() => setStep(3)}>Continue</button>}</div>
  </Dialog>;
  return <Dialog title="Connect a Meta catalog" onClose={onClose}>
    <p className="step-of">Step 3 of 3 · Catalogs {meta?.business.name || 'your business'} can reach on Meta</p>
    {metaError ? <div className="alert alert-danger" role="alert"><strong>{metaError}</strong><button type="button" className="btn btn-secondary" onClick={loadMeta}>Retry</button></div>
      : !meta ? <div aria-busy="true"><span className="sr-only" role="status">Loading catalogs from Meta</span><div className="skeleton" style={{ height: 120 }} /></div>
      : !meta.rows.length ? <p className="muted">There are no catalogs on Meta yet. Create one in Commerce Manager, or choose another source.</p>
      : <div className="stack-s" role="radiogroup" aria-label="Meta catalog">{meta.rows.map((mc) => { const used = usedMeta.get(mc.id);
      return <label key={mc.id} className={`pick-row${metaId === mc.id ? ' is-on' : ''}${used ? ' is-off' : ''}`}><input type="radio" name="mc" disabled={!!used} checked={metaId === mc.id} onChange={() => setMetaId(mc.id)} />
        <span><b>{mc.name}</b><span className="sub">{used ? `Already used by “${used}”` : `${mc.sharedBy ? `Shared by ${mc.sharedBy} · ` : ''}${plural(mc.productCount, 'item')} · id ${mc.id}`}</span></span></label>; })}</div>}
    {meta?.source === 'mbe' && <p className="hint">This is the catalog your business chose in Meta Business Extension. Change it on Meta, from <Link className="owner-link" to={`/n/${networkId}/commerce/meta-business`}>Meta business</Link>.</p>}
    <p className="hint">Products are imported into 3Dolphins and keep their source. Pull again any time to bring in new items.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(2)}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={!metaId || busy} aria-busy={busy || undefined} onClick={() => create()}>Connect and import</button></div>
  </Dialog>;
}
