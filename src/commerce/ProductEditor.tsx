// Add or edit one product (FR-PROD-01, FR-CAT-02) with a live quality check (FR-QUAL-01, -02) and its Meta state (FR-PUB-02).
import { useMemo, useState } from 'react';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useNet } from '../coex/common';
import { checkProduct, qualityOf, skuCountsOf } from './quality';
import { CommerceError, useCommerce } from './store';
import { AVAILABILITY, CONDITIONS, SOURCE_LABEL, type Attribute, type Catalog, type Product } from './types';
import { ago, IssueList, PublishBadge, QualityBadge, ReviewBadge } from './ui';

type Form = Pick<Product, 'sku' | 'title' | 'description' | 'price' | 'currency' | 'availability' | 'condition' | 'link' | 'imageUrl' | 'brand' | 'gtin' | 'mpn' | 'category'> & { attributes: Attribute[] };

export function ProductEditor({ catalog, product, readOnly, onClose, onSaved }: { catalog: Catalog; product: Product | null; readOnly: boolean; onClose: () => void; onSaved: (t: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId);
  const [f, setF] = useState<Form>(() => product ? { sku: product.sku, title: product.title, description: product.description, price: product.price, currency: product.currency, availability: product.availability,
    condition: product.condition, link: product.link, imageUrl: product.imageUrl, brand: product.brand, gtin: product.gtin, mpn: product.mpn, category: product.category, attributes: product.attributes.map((a) => ({ ...a })) }
    : { sku: '', title: '', description: '', price: '', currency: catalog.currency, availability: 'in stock', condition: 'new', link: '', imageUrl: '', brand: '', gtin: '', mpn: '', category: '',
      attributes: [{ key: 'part_number', value: '' }, { key: 'fitment', value: '' }] });
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const others = cm.db.products.filter((p) => p.catalogId === catalog.id && p.id !== product?.id);
  const issues = useMemo(() => { const counts = skuCountsOf([...others, { sku: f.sku, archived: false }]); return checkProduct(f, catalog.currency, counts); }, [f, others, catalog.currency]);
  const quality = qualityOf(issues);
  const bad = new Set(issues.filter((i) => i.blocking).map((i) => i.field));
  const field = (k: keyof Form, label: string, opts: { type?: string; hint?: string; disabled?: boolean; area?: boolean; wide?: boolean; inputMode?: 'decimal' } = {}) =>
    <div className={`field${opts.wide ? ' span-2' : ''}`}><label htmlFor={`pf-${k}`}>{label}</label>
      {opts.area ? <textarea id={`pf-${k}`} rows={3} value={f[k] as string} readOnly={readOnly} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={bad.has(k as keyof Product) || undefined} />
        : <input id={`pf-${k}`} type={opts.type || 'text'} inputMode={opts.inputMode} value={f[k] as string} readOnly={readOnly} disabled={opts.disabled} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={bad.has(k as keyof Product) || undefined} />}
      {opts.hint && <span className="hint">{opts.hint}</span>}</div>;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (readOnly) return; setBusy('save'); setError(null);
    try { const p = await cm.saveProduct(catalog.id, { ...f, attributes: f.attributes.filter((a) => a.key.trim() && a.value.trim()) }, product?.id);
      onSaved(product ? (p.publish === 'out_of_sync' ? `${p.sku} saved. Sync to send the change to Meta.` : `${p.sku} saved.`) : `${p.sku} added (${quality === 'invalid' ? 'needs fixing before publishing' : 'ready to publish'}).`); }
    catch (err) { setError(err instanceof CommerceError ? err.message : 'Could not save. Try again.'); setBusy(null); }
  };
  const act = async (key: string, fn: () => Promise<string>) => { setBusy(key); setError(null); try { onSaved(await fn()); } catch (err) { setError(err instanceof CommerceError ? err.message : 'Something went wrong.'); setBusy(null); } };
  const locked = !!product?.firstPublishedAt;
  return <Dialog title={product ? (readOnly ? product.title : 'Edit product') : 'Add product'} wide onClose={onClose}>
    <form className="editor" onSubmit={save}>
      <div className="editor-fields">
        <div className="grid-2">
          {field('sku', 'SKU (Meta retailer id)', { disabled: locked, hint: locked ? 'Locked: it cannot change after the first publish.' : 'Unique in this catalog.' })}
          {field('category', 'Category', { hint: 'Used by checkout partner rules.' })}
          {field('title', 'Title', { wide: true })}
          {field('description', 'Description', { area: true, wide: true })}
          {field('price', `Price (${catalog.currency})`, { inputMode: 'decimal' })}
          <div className="field"><label htmlFor="pf-av">Availability</label><Select id="pf-av" disabled={readOnly} value={f.availability} onChange={(v) => setF({ ...f, availability: v })} options={AVAILABILITY.map((a) => ({ value: a, label: a }))} placeholder="Choose" /></div>
          <div className="field"><label htmlFor="pf-co">Condition</label><Select id="pf-co" disabled={readOnly} value={f.condition} onChange={(v) => setF({ ...f, condition: v })} options={CONDITIONS.map((a) => ({ value: a, label: a }))} placeholder="Choose" /></div>
          {field('brand', 'Brand')}
          {field('gtin', 'GTIN (optional)')}
          {field('mpn', 'MPN (optional)')}
          {field('link', 'Product link', { type: 'url', wide: true })}
          {field('imageUrl', 'Image URL', { type: 'url', wide: true, hint: 'A public HTTPS address. Meta downloads the image when you publish.' })}
        </div>
        <fieldset className="attrs"><legend>Custom attributes <span className="muted">(part number, vehicle fitment…)</span></legend>
          {f.attributes.map((a, i) => <div className="attr-row" key={i}>
            <input aria-label="Attribute name" value={a.key} readOnly={readOnly} placeholder="name" onChange={(e) => { const n = [...f.attributes]; n[i] = { ...a, key: e.target.value }; setF({ ...f, attributes: n }); }} />
            <input aria-label="Attribute value" value={a.value} readOnly={readOnly} placeholder="value" onChange={(e) => { const n = [...f.attributes]; n[i] = { ...a, value: e.target.value }; setF({ ...f, attributes: n }); }} />
            {!readOnly && <button type="button" className="icon-btn" aria-label="Remove attribute" onClick={() => setF({ ...f, attributes: f.attributes.filter((_, j) => j !== i) })}><Icon name="x" /></button>}
          </div>)}
          {!readOnly && <button type="button" className="btn-link" onClick={() => setF({ ...f, attributes: [...f.attributes, { key: '', value: '' }] })}>+ Add attribute</button>}
        </fieldset>
      </div>
      <aside className="editor-side">
        <div className="side-card"><p className="h3 row-between">Quality <QualityBadge q={quality} /></p><IssueList issues={issues} /></div>
        {product && <div className="side-card"><p className="h3">On Meta</p>
          <dl className="kv kv-sm"><dt>Publishing</dt><dd><PublishBadge s={product.publish} /></dd><dt>Review</dt><dd><ReviewBadge r={product.review} /></dd>
            {product.reviewReason && <><dt>Reason</dt><dd>{product.reviewReason}</dd></>}<dt>Source</dt><dd>{SOURCE_LABEL[product.source]}</dd><dt>Updated</dt><dd>{ago(product.updatedAt)}</dd></dl>
          {product.error && <div className={`alert ${product.error.transient ? 'alert-warning' : 'alert-danger'}`}><strong>{product.error.transient ? 'Temporary error' : 'Meta refused it'}</strong>
            <span>{product.error.message} <span className="mono">({product.error.code})</span></span>
            {!readOnly && (product.error.transient ? <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act('retry', async () => (await cm.retryProduct(product.id)) ? `${product.sku} published.` : `${product.sku} failed again.`)}><Icon name="refresh" />Retry</button>
              : <span className="hint">Fix the product and save; then publish again.</span>)}</div>}
          {product.review === 'rejected' && !readOnly && <p className="hint">Fix what Meta flagged, save, and publish again to ask for a new review.</p>}
        </div>}
      </aside>
      {error && <p className="field-error span-all" role="alert">{error}</p>}
      <div className="row-between span-all">
        <span>{product && !readOnly && (product.archived
          ? <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={() => act('restore', async () => { await cm.restoreProduct(product.id); return `${product.sku} restored.`; })}>Restore</button>
          : <button type="button" className="btn btn-secondary btn-danger" disabled={!!busy} onClick={() => act('archive', async () => { await cm.archiveProducts([product.id]); return product.firstPublishedAt ? `${product.sku} archived. It is deleted from Meta at the next sync.` : `${product.sku} archived.`; })}><Icon name="archive" />Archive</button>)}</span>
        <span className="row"><button type="button" className="btn btn-secondary" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && <button className="btn btn-primary" disabled={!!busy} aria-busy={busy === 'save' || undefined}>{product ? 'Save' : 'Add product'}</button>}</span>
      </div>
    </form>
  </Dialog>;
}
