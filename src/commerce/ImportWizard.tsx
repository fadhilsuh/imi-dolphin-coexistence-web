// Upload CSV / XLSX (FR-CAT-03): drop or browse → file checks (type, 50 MB, encoding, header) → column mapping → preview with quality →
// confirm → result summary and a downloadable error report. XLSX is a Should (Q-14): accepted by the real service, not parsed here.
import { useMemo, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet } from '../coex/common';
import { guessMapping, parseCsv, rowToDraft, SAMPLE_CSV, TARGETS, toCsv, type Target } from './csv';
import { checkProduct, qualityOf, skuCountsOf } from './quality';
import { useCommerce } from './store';
import type { Catalog } from './types';
import { money, plural, QualityBadge } from './ui';

const MAX = 50 * 1024 * 1024;
const download = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

export function ImportWizard({ catalog, onClose, onDone }: { catalog: Catalog; onClose: () => void; onDone: (t: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId);
  const [step, setStep] = useState<'upload' | 'map' | 'preview' | 'done'>('upload');
  const [file, setFile] = useState<{ name: string; size: number } | null>(null); const [rows, setRows] = useState<string[][]>([]); const [mapping, setMapping] = useState<Target[]>([]);
  const [error, setError] = useState<string | null>(null); const [drag, setDrag] = useState(false); const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; updated: number; skipped: { row: number; sku: string; reason: string }[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const accept = async (f: File | { name: string; text: string; size: number }) => {
    setError(null);
    const ext = f.name.toLowerCase().split('.').pop();
    if (ext === 'xlsx') return setError('XLSX import arrives with the server-side parser. For now, save the sheet as CSV (UTF-8).');
    if (ext !== 'csv' && ext !== 'tsv') return setError('Choose a .csv, .tsv or .xlsx file.');
    if (f.size > MAX) return setError('The file is larger than 50 MB. Split it into smaller files.');
    const text = 'text' in f && typeof f.text === 'string' ? f.text : await (f as File).text();
    if (text.includes('�')) return setError('The file is not UTF-8 encoded. In Excel choose “CSV UTF-8” when saving.');
    const all = parseCsv(text);
    if (all.length < 2) return setError('The file needs a header row and at least one product row.');
    const map = guessMapping(all[0]);
    if (!map.some(Boolean)) return setError('No column names were recognised. The first row must be the header (for example id, title, price).');
    setFile({ name: f.name, size: f.size }); setRows(all); setMapping(map); setStep('map');
  };
  const header = rows[0] || []; const body = rows.slice(1);
  const drafts = useMemo(() => body.map((r) => rowToDraft(r, mapping, catalog.currency)), [body, mapping, catalog.currency]);
  const existing = cm.db.products.filter((p) => p.catalogId === catalog.id && !p.archived);
  const checked = useMemo(() => { const counts = skuCountsOf([...existing.filter((p) => !drafts.some((d) => d.sku.toLowerCase() === p.sku.toLowerCase())), ...drafts.map((d) => ({ sku: d.sku, archived: false }))]);
    return drafts.map((d) => { const issues = checkProduct(d, catalog.currency, counts); return { d, issues, q: qualityOf(issues), update: existing.some((p) => p.sku.toLowerCase() === d.sku.toLowerCase()) }; }); }, [drafts, existing, catalog.currency]);
  const missing = TARGETS.filter((t) => t.required && !mapping.includes(t.key));
  const n = (q: string) => checked.filter((x) => x.q === q).length;

  const confirm = async () => { setBusy(true); const r = await cm.importDrafts(catalog.id, drafts, file!.name); setResult(r); setStep('done'); setBusy(false); };
  const report = () => download(`${file!.name.replace(/\.csv$/i, '')}-error-report.csv`, toCsv([['row', 'sku', 'status', 'issue'],
    ...result!.skipped.map((s) => [s.row, s.sku, 'skipped', s.reason]),
    ...checked.flatMap((x, i) => x.issues.map((iss) => [i + 2, x.d.sku, iss.blocking ? 'imported, invalid' : 'imported, warning', iss.text]))]));

  return <Dialog title={`Import into ${catalog.name}`} wide onClose={onClose}>
    <ol className="steps" aria-label="Import steps">{(['upload', 'map', 'preview', 'done'] as const).map((s, i) => <li key={s} aria-current={step === s ? 'step' : undefined} className={(['upload', 'map', 'preview', 'done'].indexOf(step) > i) ? 'is-done' : ''}>{['Upload', 'Map columns', 'Preview', 'Result'][i]}</li>)}</ol>

    {step === 'upload' && <>
      <div className={`drop${drag ? ' is-drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) accept(f); }}>
        <span className="empty-icon"><Icon name="upload" size={20} /></span>
        <strong>Drag a CSV, TSV or XLSX file here</strong><span className="muted">Up to 50 MB · UTF-8 · first row is the header</span>
        <div className="row"><button type="button" className="btn btn-secondary" onClick={() => input.current?.click()}>Browse files</button>
          <button type="button" className="btn btn-secondary" onClick={() => accept({ name: 'prima-parts-sample.csv', text: SAMPLE_CSV, size: SAMPLE_CSV.length })}><Icon name="flask" />Use the sample file</button></div>
        <input ref={input} type="file" accept=".csv,.tsv,.xlsx,text/csv,text/tab-separated-values" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) accept(f); e.target.value = ''; }} />
      </div>
      <p className="hint row"><button type="button" className="btn-link" onClick={() => download('3dolphins-catalog-template.csv', toCsv([['id', 'title', 'description', 'price', 'availability', 'condition', 'link', 'image_link', 'brand', 'gtin', 'mpn', 'category', 'item_group_id', 'size', 'color', 'gender', 'quantity_to_sell_on_facebook', 'part_number', 'fitment']]))}><Icon name="download" size={12} /> Download the template</button>
        Rows with an SKU that already exists update that product; new SKUs are added.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button></div>
    </>}

    {step === 'map' && <>
      <p><b>{file!.name}</b> · {plural(body.length, 'row')} · {header.length} columns. Check where each column goes.</p>
      <div className="map-list">{header.map((h, i) => <div className="map-row" key={i}>
        <span className="map-src"><b>{h || `Column ${i + 1}`}</b><span className="sub">e.g. {(body[0]?.[i] || '').slice(0, 40) || '—'}</span></span><Icon name="back" />
        <Select aria-label={`Field for ${h}`} value={mapping[i]} onChange={(v) => { const m = [...mapping]; const j = m.indexOf(v as Target); if (v && j >= 0) m[j] = ''; m[i] = v as Target; setMapping(m); }}
          options={[{ value: '', label: 'Do not import' }, ...TARGETS.map((t) => ({ value: t.key, label: `${t.label}${t.required ? ' *' : ''}` }))]} />
      </div>)}</div>
      {missing.length > 0 && <div className="alert alert-warning"><strong>Not mapped: {missing.map((t) => t.label).join(', ')}.</strong><span>You can still import; those products will be Invalid until the field is filled.</span></div>}
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setStep('upload')}><Icon name="back" />Back</button><button className="btn btn-primary" onClick={() => setStep('preview')}>Preview</button></div>
    </>}

    {step === 'preview' && <>
      <div className="row"><QualityBadge q="valid" n={n('valid')} /><QualityBadge q="warning" n={n('warning')} /><QualityBadge q="invalid" n={n('invalid')} />
        <span className="muted">· {checked.filter((x) => x.update).length} update existing products</span></div>
      <div className="table-wrap preview-table"><table className="table"><thead><tr><th>Row</th><th>SKU</th><th>Title</th><th className="num">Price</th><th>Quality</th><th>First issue</th></tr></thead>
        <tbody>{checked.map((x, i) => <tr key={i}><td className="muted">{i + 2}</td><td className="mono nowrap">{x.d.sku || '—'}{x.update && <span className="sub">updates</span>}</td><td>{x.d.title}</td>
          <td className="num nowrap">{x.d.price ? money(x.d.price, x.d.currency) : '—'}</td><td><QualityBadge q={x.q} /></td><td className="sub">{x.issues[0]?.text || 'None'}</td></tr>)}</tbody></table></div>
      <p className="hint">Invalid rows are imported too, so you can fix them here; they cannot be published until fixed. Duplicate SKUs in the file are skipped.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setStep('map')}><Icon name="back" />Back</button>
        <button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={confirm}>{busy ? <><span className="spinner" />Importing</> : `Import ${plural(body.length, 'row')}`}</button></div>
    </>}

    {step === 'done' && result && <>
      <ul className="fig-list">
        <li className="fig-row"><span className="fig-icon fig-ok"><Icon name="plus" /></span><span className="fig-label">Added</span><span className="fig-value">{result.created}</span></li>
        <li className="fig-row"><span className="fig-icon"><Icon name="edit" /></span><span className="fig-label">Updated</span><span className="fig-value">{result.updated}</span></li>
        <li className="fig-row"><span className="fig-icon fig-bad"><Icon name="x" /></span><span className="fig-label">Skipped</span><span className="fig-value">{result.skipped.length}</span></li>
        <li className="fig-row"><span className="fig-icon fig-warn"><Icon name="alert" /></span><span className="fig-label">Rows in the file with blocking issues</span><span className="fig-value">{n('invalid')}</span></li></ul>
      <div className="row-between"><button className="btn btn-secondary" onClick={report}><Icon name="download" />Download error report</button>
        <button className="btn btn-primary" onClick={() => onDone(`${result.created} added, ${result.updated} updated, ${result.skipped.length} skipped.`)}>Done</button></div>
    </>}
  </Dialog>;
}
