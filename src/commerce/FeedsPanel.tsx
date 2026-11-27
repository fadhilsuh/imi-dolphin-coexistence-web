// Product feeds of one catalog (Meta Catalog overview, "Product Data Sources"): the feeds with their replace / update schedules,
// fetch now or upload a file by hand, and the upload sessions with their errors and warnings (Feed API, "Handling Product Feed errors").
import { Fragment, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet } from '../coex/common';
import { toCsv } from './csv';
import { ERROR_BY_TYPE } from './diagnostics';
import { scheduleLabel } from './feeds';
import { CommerceError, useCommerce, type FeedInput } from './store';
import { FORMAT_LABEL, type Catalog, type FeedFormat, type FeedMode, type FeedSchedule, type FeedUpload, type ProductFeed } from './types';
import { ago, plural, until } from './ui';

const download = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href); };
const EXT: Record<FeedFormat, string> = { csv: '.csv', tsv: '.tsv,.txt', rss_xml: '.xml,.rss', atom_xml: '.xml,.atom', google_sheets: '.csv' };

export function FeedsPanel({ catalog, admin, toast }: { catalog: Catalog; admin: boolean; toast: (t: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId); const { db } = cm;
  const feeds = db.feeds.filter((f) => f.catalogId === catalog.id);
  const uploads = db.uploads.filter((u) => u.catalogId === catalog.id);
  const [editing, setEditing] = useState<ProductFeed | null | 'new'>(null); const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null); const [menu, setMenu] = useState<string | null>(null); const [confirmDel, setConfirmDel] = useState<ProductFeed | null>(null);
  const fileFor = useRef<{ feed: ProductFeed; mode: FeedMode } | null>(null); const input = useRef<HTMLInputElement>(null);
  const owned = (id: string) => db.products.filter((p) => p.feedId === id && !p.archived).length;

  const run = async (f: ProductFeed, mode: FeedMode, file?: { name: string; text: string }) => {
    setBusy(f.id); setMenu(null);
    try { const u = await cm.runFeed(f.id, mode, file); setOpen(u.id); toast(summary(u)); }
    catch (e) { toast(e instanceof CommerceError ? e.message : 'The upload failed. Try again.'); } finally { setBusy(null); }
  };
  const pick = (feed: ProductFeed, mode: FeedMode) => { fileFor.current = { feed, mode }; setMenu(null); if (input.current) { input.current.accept = EXT[feed.format]; input.current.click(); } };

  return <>
    <section className="panel panel-flush">
      <div className="panel-head panel-pad"><div><h2 className="h2">Product feeds</h2>
        <p className="muted">Files 3Dolphins fetches from your systems on a schedule. A <b>replace</b> refreshes the whole feed and deletes items missing from the file; an <b>update</b> changes only the items in it.</p></div>
        {admin && catalog.status === 'active' && <button className="btn btn-secondary" onClick={() => setEditing('new')}><Icon name="plus" />Add feed</button>}</div>
      {feeds.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="link" size={20} /></span><strong>No feeds yet.</strong>
        <p>Add a CSV, TSV, RSS XML, ATOM XML or Google Sheets feed and choose how often it is fetched.</p></div> :
        <ul className="feed-list">{feeds.map((f) => { const last = uploads.find((u) => u.feedId === f.id);
          const bad = last?.errors.filter((e) => e.severity !== 'warning').reduce((n, e) => n + e.count, 0) || 0;
          const warn = last?.errors.filter((e) => e.severity === 'warning').reduce((n, e) => n + e.count, 0) || 0;
          return <li key={f.id} className="feed-card">
            <span className="feed-icon"><Icon name={f.kind === 'primary' ? 'link' : 'swap'} /></span>
            <div className="feed-main">
              <p className="row"><b>{f.name}</b><span className={`badge ${f.kind === 'primary' ? 'cm-info' : 'cm-none'}`}>{f.kind === 'primary' ? 'Primary' : 'Supplementary'}</span><span className="badge">{FORMAT_LABEL[f.format]}</span>
                {f.autoPublish && <span className="badge cm-ok">Publishes changes</span>}</p>
              <p className="sub mono feed-url">{f.url}</p>
              <dl className="feed-sched">
                {f.kind === 'primary' && <><dt>Replace</dt><dd>{f.replace ? <>{scheduleLabel(f.replace)} <span className="muted">· next {until(f.nextReplaceAt)}</span></> : <span className="muted">Off</span>}</dd></>}
                <dt>Update</dt><dd>{f.update ? <>{scheduleLabel(f.update)} <span className="muted">· next {until(f.nextUpdateAt)}</span></> : <span className="muted">Off</span>}</dd>
                <dt>Items</dt><dd>{f.kind === 'primary' ? plural(owned(f.id), 'product') : 'Updates fields of items in primary feeds'}</dd>
                <dt>Last upload</dt><dd>{last ? <button className="btn-link" onClick={() => setOpen(open === last.id ? null : last.id)}>{ago(last.at)} · {summary(last)}</button> : <span className="muted">Never</span>}
                  {bad > 0 && <span className="badge cm-bad">{plural(bad, 'error')}</span>}{warn > 0 && <span className="badge cm-warn">{plural(warn, 'warning')}</span>}</dd>
              </dl>
            </div>
            {admin && <div className="feed-actions">
              <button className="btn btn-secondary btn-sm" disabled={!!busy} aria-busy={busy === f.id || undefined} onClick={() => run(f, 'update')}>
                {busy === f.id ? <><span className="spinner" />Fetching</> : <><Icon name="refresh" />Fetch now</>}</button>
              <span className="more"><button className="icon-btn" aria-label={`More actions for ${f.name}`} aria-expanded={menu === f.id} onClick={() => setMenu(menu === f.id ? null : f.id)}>⋯</button>
                {menu === f.id && <div className="menu menu-down" role="menu">
                  {f.kind === 'primary' && <button role="menuitem" className="menu-item" onClick={() => run(f, 'replace')}><Icon name="refresh" />Fetch now as replace</button>}
                  <button role="menuitem" className="menu-item" onClick={() => pick(f, 'update')}><Icon name="upload" />Upload a file (update)</button>
                  {f.kind === 'primary' && <button role="menuitem" className="menu-item" onClick={() => pick(f, 'replace')}><Icon name="upload" />Upload a file (replace)</button>}
                  <button role="menuitem" className="menu-item" onClick={() => { setMenu(null); setEditing(f); }}><Icon name="edit" />Edit schedule and settings</button>
                  <button role="menuitem" className="menu-item btn-danger" onClick={() => { setMenu(null); setConfirmDel(f); }}><Icon name="x" />Delete feed</button>
                </div>}</span>
            </div>}
          </li>; })}</ul>}
      <p className="note panel-note"><Icon name="alert" />A product id can only be in one feed. Rows for an id another feed owns are skipped and reported. Supplementary feeds never add or delete items.</p>
      <input ref={input} type="file" hidden onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; const t = fileFor.current; if (!file || !t) return;
        if (file.size > 50 * 1024 * 1024) return toast('The file is larger than 50 MB.'); run(t.feed, t.mode, { name: file.name, text: await file.text() }); }} />
    </section>

    <section className="panel panel-flush">
      <div className="panel-head panel-pad"><h2 className="h2">Upload sessions</h2><span className="muted">Each fetch or upload, with what changed and what went wrong</span></div>
      <div className="table-wrap"><table className="table table-flat"><thead><tr><th>When</th><th>Feed</th><th>Mode</th><th className="num">Rows</th><th>Result</th><th>Errors and warnings</th><th /></tr></thead>
        <tbody>{uploads.map((u) => { const f = feeds.find((x) => x.id === u.feedId); const isOpen = open === u.id;
          return <Fragment key={u.id}><tr>
            <td className="nowrap">{ago(u.at)}<span className="sub">{u.trigger === 'schedule' ? 'Scheduled' : u.trigger === 'file' ? `File by ${u.by}` : `Fetched by ${u.by}`}</span></td>
            <td>{f?.name || <span className="muted">Deleted feed</span>}</td>
            <td><span className={`badge ${u.mode === 'replace' ? 'cm-info' : ''}`}>{u.mode === 'replace' ? 'Replace' : 'Update'}</span></td>
            <td className="num">{u.rows}</td>
            <td>{summary(u)}{u.published > 0 && <span className="sub">{u.published} sent to Meta</span>}</td>
            <td>{u.errors.length === 0 ? <span className="ok-text">None</span> : <span className="row">{u.errors.map((e) => <span key={e.code} className={`badge ${e.severity === 'warning' ? 'cm-warn' : 'cm-bad'}`}>{e.count} {ERROR_BY_TYPE.get(e.code)?.title.toLowerCase() || e.code}</span>)}</span>}</td>
            <td className="nowrap">{u.errors.length > 0 && <button className="btn-link" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : u.id)}>{isOpen ? 'Hide' : 'Details'}</button>}</td>
          </tr>
          {isOpen && u.errors.length > 0 && <tr className="detail-row"><td colSpan={7}><UploadDetail u={u} feedName={f?.name || 'feed'} /></td></tr>}</Fragment>; })}
          {uploads.length === 0 && <tr><td colSpan={7} className="empty">No uploads yet.</td></tr>}</tbody></table></div>
    </section>

    {editing && <FeedDialog catalog={catalog} feed={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={(t) => { setEditing(null); toast(t); }} />}
    {confirmDel && <Dialog title={`Delete “${confirmDel.name}”?`} onClose={() => setConfirmDel(null)}>
      <p>Its schedules stop. The {plural(owned(confirmDel.id), 'product')} it brought in stay in the catalog without a feed; delete them by hand if you no longer sell them.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirmDel(null)}>Cancel</button>
        <button className="btn btn-primary btn-danger" onClick={async () => { await cm.deleteFeed(confirmDel.id); setConfirmDel(null); toast('Feed deleted.'); }}>Delete feed</button></div></Dialog>}
  </>;
}

const summary = (u: FeedUpload) => u.errors.some((e) => e.severity === 'fatal') ? 'Failed: nothing changed'
  : `${u.created} added · ${u.updated} updated · ${u.deleted} deleted${u.skipped ? ` · ${u.skipped} skipped` : ''}`;

function UploadDetail({ u, feedName }: { u: FeedUpload; feedName: string }) {
  const report = () => download(`${feedName.replace(/\W+/g, '-').toLowerCase()}-upload-errors.csv`, toCsv([['severity', 'type', 'message', 'count', 'examples'],
    ...u.errors.map((e) => [e.severity, e.code, e.message, e.count, e.samples.join(' ')])]));
  return <div className="upload-detail">
    <ul className="issues">{u.errors.map((e) => { const ref = ERROR_BY_TYPE.get(e.code);
      return <li key={e.code} className={e.severity === 'warning' ? 'issue-warn' : 'issue-bad'}><Icon name={e.severity === 'warning' ? 'clock' : 'alert'} size={14} />
        <span><b>{ref?.title || e.code}</b> <span className="mono muted">{e.code}</span> · {e.message}{e.samples.length > 0 && <span className="issue-products">{e.samples.map((s) => <span key={s} className="mini-chip mono">{s}</span>)}</span>}</span>
        <span className="issue-kind">{e.severity === 'fatal' ? 'Fatal: the upload stopped' : e.severity === 'error' ? `${plural(e.count, 'row')} not ingested or value kept` : 'Warning'}{ref?.fix ? ` · ${ref.fix}` : ''}</span></li>; })}</ul>
    <button className="btn btn-secondary btn-sm" onClick={report}><Icon name="download" />Download error report</button>
  </div>;
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }));
const MINUTES = [0, 15, 30, 45].map((m) => ({ value: String(m), label: `:${String(m).padStart(2, '0')}` }));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => ({ value: String(i), label: d }));

function ScheduleField({ id, label, value, onChange, hourly, hint }: { id: string; label: string; value: FeedSchedule | null; onChange: (s: FeedSchedule | null) => void; hourly: boolean; hint: string }) {
  const kind = value?.interval || 'off';
  const set = (k: string) => onChange(k === 'off' ? null : { interval: k as FeedSchedule['interval'], hour: value?.hour ?? 2, day: value?.day ?? 1, minute: value?.minute ?? 0 });
  return <div className="field"><label htmlFor={id}>{label}</label>
    <div className="row sched-row">
      <Select id={id} value={kind} onChange={set} options={[{ value: 'off', label: 'Off' }, ...(hourly ? [{ value: 'hourly', label: 'Every hour' }] : []), { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }]} />
      {value?.interval === 'weekly' && <Select aria-label={`${label} day`} value={String(value.day)} onChange={(v) => onChange({ ...value, day: Number(v) })} options={DAYS} />}
      {value && value.interval !== 'hourly' && <Select aria-label={`${label} time`} value={String(value.hour)} onChange={(v) => onChange({ ...value, hour: Number(v) })} options={HOURS} />}
      {value?.interval === 'hourly' && <Select aria-label={`${label} minute`} value={String(value.minute)} onChange={(v) => onChange({ ...value, minute: Number(v) })} options={MINUTES} />}
    </div><span className="hint">{hint}</span></div>;
}

function FeedDialog({ catalog, feed, onClose, onDone }: { catalog: Catalog; feed: ProductFeed | null; onClose: () => void; onDone: (t: string) => void }) {
  const { networkId } = useNet(); const { saveFeed } = useCommerce(networkId);
  const [f, setF] = useState<FeedInput>(() => feed ? { name: feed.name, kind: feed.kind, format: feed.format, url: feed.url, replace: feed.replace, update: feed.update, autoPublish: feed.autoPublish }
    : { name: '', kind: 'primary', format: 'csv', url: '', replace: { interval: 'daily', hour: 2, day: 1, minute: 0 }, update: { interval: 'hourly', hour: 0, day: 1, minute: 15 }, autoPublish: true });
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setError(null);
    try { const x = await saveFeed(catalog.id, f, feed?.id); onDone(feed ? `${x.name} saved.` : `${x.name} added. Fetch it now or wait for its schedule.`); }
    catch (err) { setError(err instanceof CommerceError ? err.message : 'Could not save. Try again.'); setBusy(false); } };
  return <Dialog title={feed ? 'Edit feed' : 'Add product feed'} onClose={onClose}><form className="stack" onSubmit={save}>
    <div className="field"><label htmlFor="fd-name">Name</label><input id="fd-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="For example Website product feed" autoFocus={!feed} maxLength={80} /></div>
    <div className="field"><span className="label" id="fd-kind">Type</span>
      <div className="seg" role="radiogroup" aria-labelledby="fd-kind">{(['primary', 'supplementary'] as const).map((k) =>
        <button type="button" key={k} role="radio" aria-checked={f.kind === k} disabled={!!feed} className={`seg-btn${f.kind === k ? ' is-on' : ''}`} onClick={() => setF({ ...f, kind: k, replace: k === 'supplementary' ? null : f.replace })}>{k === 'primary' ? 'Primary' : 'Supplementary'}</button>)}</div>
      <span className="hint">{f.kind === 'primary' ? 'Adds, updates and (on replace) deletes the items it owns.' : 'Only changes fields of items a primary feed owns, for example stock from your warehouse system.'}</span></div>
    <div className="grid-2">
      <div className="field"><label htmlFor="fd-format">Format</label><Select id="fd-format" value={f.format} onChange={(v) => setF({ ...f, format: v as FeedFormat })} options={(Object.keys(FORMAT_LABEL) as FeedFormat[]).map((k) => ({ value: k, label: FORMAT_LABEL[k] }))} /></div>
      <div className="field"><label htmlFor="fd-url">{f.format === 'google_sheets' ? 'Sheet link' : 'File URL'}</label><input id="fd-url" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })}
        placeholder={f.format === 'google_sheets' ? 'https://docs.google.com/spreadsheets/d/…' : 'https://shop.example/feeds/products.csv'} /></div>
    </div>
    {f.kind === 'primary' && <ScheduleField id="fd-rep" label="Replace schedule" value={f.replace} hourly={false} onChange={(replace) => setF({ ...f, replace })} hint="Most businesses replace once a day. Items missing from the file are deleted." />}
    <ScheduleField id="fd-upd" label="Update schedule" value={f.update} hourly onChange={(update) => setF({ ...f, update })} hint="More often, for incremental changes. Only the items in the file change." />
    <label className="switch"><span className="toggle"><input type="checkbox" checked={f.autoPublish} onChange={(e) => setF({ ...f, autoPublish: e.target.checked })} /><span /></span>
      Publish changes to Meta after each upload <span className="muted">(only items that pass the quality check)</span></label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>{feed ? 'Save' : 'Add feed'}</button></div>
  </form></Dialog>;
}
