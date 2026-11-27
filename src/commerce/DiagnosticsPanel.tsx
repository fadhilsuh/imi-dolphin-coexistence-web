// Catalog diagnostics (Meta Catalog overview, "Diagnostics"): what went wrong after products left 3Dolphins — item errors Meta
// reports on ingested products (Product Item API `errors`), publish failures, feed upload problems and items_batch errors — with
// counters, filters by priority / impact / source, and the reference list of every error type (Catalog All Errors).
import { useMemo, useState } from 'react';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { catalogDiagnostics, ERROR_TYPES, IMPACT_LABEL, PRIORITY_LABEL, type Diagnostic, type Impact, type Priority } from './diagnostics';
import type { BatchSession, FeedUpload, Product, ProductFeed } from './types';
import { ago, plural, SourceTag } from './ui';

const SOURCE_LABEL: Record<Diagnostic['source'], string> = { item: 'Meta item check', publish: 'Publishing', feed: 'Feed upload', batch: 'Batch update' };
const tone = (p: Priority) => (p === 'high' ? 'cm-bad' : p === 'medium' ? 'cm-warn' : 'cm-none');

export function DiagnosticsPanel({ products, feeds, uploads, batches, onOpenProduct, onShowItems }: {
  products: Product[]; feeds: ProductFeed[]; uploads: FeedUpload[]; batches: BatchSession[]; onOpenProduct: (id: string) => void; onShowItems: (type: string) => void;
}) {
  const all = useMemo(() => catalogDiagnostics(products, feeds, uploads, batches), [products, feeds, uploads, batches]);
  const [prio, setPrio] = useState<Priority | ''>(''); const [impact, setImpact] = useState<Impact | ''>(''); const [src, setSrc] = useState<Diagnostic['source'] | ''>('');
  const rows = all.filter((d) => (!prio || d.priority === prio) && (!impact || d.impact === impact) && (!src || d.source === src));
  const bySku = new Map(products.filter((p) => !p.archived).map((p) => [p.sku.toLowerCase(), p]));
  const n = (f: (d: Diagnostic) => boolean) => all.filter(f).reduce((a, d) => a + d.count, 0);
  const affected = new Set(all.flatMap((d) => d.productIds)).size;

  return <>
    <section className="panel">
      <div className="panel-head"><div><h2 className="h2">Diagnostics</h2>
        <p className="muted">Problems found after products left 3Dolphins: Meta's checks on ingested items, failed publishing, feed uploads and stock updates. Checked again at every sync.</p></div>
        <span className="row"><SourceTag s="meta" /><SourceTag s="3dolphins" /></span></div>
      <ul className="ready-figs diag-figs">
        {(['high', 'medium', 'low'] as const).map((p) => <li key={p}><button className="fig-btn" aria-pressed={prio === p} onClick={() => setPrio(prio === p ? '' : p)}>
          <Icon name={p === 'high' ? 'alert' : p === 'medium' ? 'clock' : 'eye'} /><span>{PRIORITY_LABEL[p]} priority</span><b>{n((d) => d.priority === p)}</b></button></li>)}
        <li><button className="fig-btn" aria-pressed={impact === 'checkout'} onClick={() => setImpact(impact === 'checkout' ? '' : 'checkout')}><Icon name="cart" /><span>Blocks checkout</span><b>{n((d) => d.impact === 'checkout')}</b></button></li>
        <li><span className="fig-btn static"><Icon name="box" /><span>Products affected</span><b>{affected}</b></span></li>
      </ul>
    </section>

    <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar" role="group" aria-label="Diagnostic filters">
        <Select variant="filter" label="Priority" value={prio} onChange={(v) => setPrio(v as Priority | '')} options={[{ value: '', label: 'Any' }, ...(['high', 'medium', 'low'] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]} />
        <Select variant="filter" label="Impact" value={impact} onChange={(v) => setImpact(v as Impact | '')} options={[{ value: '', label: 'Any' }, ...(['visibility', 'checkout'] as const).map((k) => ({ value: k, label: IMPACT_LABEL[k] }))]} />
        <Select variant="filter" label="Found by" value={src} onChange={(v) => setSrc(v as Diagnostic['source'] | '')} options={[{ value: '', label: 'Any' }, ...(Object.keys(SOURCE_LABEL) as Diagnostic['source'][]).map((k) => ({ value: k, label: SOURCE_LABEL[k] }))]} />
        <span className="filter-count">{plural(rows.length, 'problem')}</span>
      </div>
      {rows.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="check" size={20} /></span><strong>{all.length ? 'Nothing matches these filters.' : 'No problems reported.'}</strong>
        {all.length > 0 && <button className="btn-link" onClick={() => { setPrio(''); setImpact(''); setSrc(''); }}>Clear filters</button>}</div> :
        <ul className="fig-list panel-pad diag-list">{rows.map((d) => <li key={d.key} className="fig-row diag-row">
          <span className={`fig-icon ${d.priority === 'high' ? 'fig-bad' : d.priority === 'medium' ? 'fig-warn' : ''}`}><Icon name={d.impact === 'checkout' ? 'cart' : d.priority === 'high' ? 'alert' : 'clock'} /></span>
          <span className="fig-label"><b>{d.title}</b>
            <span className="sub row"><span className={`badge ${tone(d.priority)}`}>{PRIORITY_LABEL[d.priority]}</span><span>{IMPACT_LABEL[d.impact]}</span><span>· {SOURCE_LABEL[d.source]}</span>
              <span className="mono">· {d.type}</span>{d.at && <span>· {ago(d.at).toLowerCase()}</span>}</span>
            {d.detail && <span className="sub">{d.detail}</span>}
            {d.fix && <span className="sub diag-fix"><Icon name="tick" size={12} />{d.fix}</span>}
            {d.samples.length > 0 && <span className="issue-products">{d.samples.slice(0, 8).map((s) => { const p = bySku.get(s.toLowerCase());
              return p ? <button key={s} className="mini-chip" onClick={() => onOpenProduct(p.id)}>{s}</button> : <span key={s} className="mini-chip" title="Not an active product in this catalog">{s}</span>; })}</span>}</span>
          <span className="fig-value">{d.count}</span>
          {d.productIds.length > 0 ? <button className="fig-link" onClick={() => onShowItems(d.type)}>Show items</button> : <span />}
        </li>)}</ul>}
    </section>

    <details className="panel ref-panel">
      <summary className="h3">All error types <span className="muted">({ERROR_TYPES.length}, for filtering and for reading Meta's reports)</span></summary>
      <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Type</th><th>What it means</th><th>Priority</th><th>Impact</th><th>Reported by</th></tr></thead>
        <tbody>{ERROR_TYPES.map((e) => <tr key={e.type}><td className="mono nowrap">{e.type}</td><td>{e.title}<span className="sub">{e.fix}</span></td>
          <td><span className={`badge ${tone(e.priority)}`}>{PRIORITY_LABEL[e.priority]}</span></td><td className="nowrap">{IMPACT_LABEL[e.impact]}</td><td className="nowrap">{SOURCE_LABEL[e.where]}</td></tr>)}</tbody></table></div>
    </details>
  </>;
}
