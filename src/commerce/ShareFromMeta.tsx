// Products in a chat on a WhatsApp Business API number, for real: the catalog Meta has connected to the number's WhatsApp account
// (read now through the service: GET .../conversations/:id/catalog) and product messages sent through the console's send rule
// (POST .../conversations/:id/products), stored in the thread like a reply. Same look as Commerce's product composer.
import { useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { useLoad } from '../coex/common';
import { money, Thumb } from './ui';

export interface MetaChatProduct { sku: string; title: string; price: string; priceText: string; currency: string | null; availability: string; category: string; imageUrl: string }
export interface ChatCatalog { catalog: { id: string; name: string | null } | null; rows: MetaChatProduct[] }
type Kind = 'single' | 'multi' | 'catalog';
const KINDS: { kind: Kind; label: string; max: number; hint: string }[] = [
  { kind: 'single', label: 'Single product', max: 1, hint: 'One product with a View button.' },
  { kind: 'multi', label: 'Multi-product', max: 30, hint: 'Up to 30 products, with a header and a message.' },
  { kind: 'catalog', label: 'Catalog', max: 1, hint: 'Opens the whole catalog. Tick one product as the thumbnail, or none to let Meta choose.' },
];
const catalogPath = (networkId: string, conversationId: string) => `/api/console/networks/${networkId}/conversations/${conversationId}/catalog`;

/** The side panel's Products block for a Business API chat: which catalog Meta has connected, and the share button. */
export function ChatCatalogBlock({ networkId, conversationId, onShare }: { networkId: string; conversationId: string; onShare: (() => void) | null }) {
  const { data, failed, reload } = useLoad<ChatCatalog>(catalogPath(networkId, conversationId));
  return <section><h2>Products</h2>
    {failed ? <p className="muted">Couldn’t read the catalog from Meta. <button type="button" className="btn-link" onClick={reload}>Retry</button></p>
      : !data ? <p className="muted">Reading the catalog from Meta…</p>
      : data.catalog ? <p>From <b>{data.catalog.name || data.catalog.id}</b> · {data.rows.length} {data.rows.length === 1 ? 'product' : 'products'}</p>
      : <p className="muted">No catalog is connected to this number’s WhatsApp account. An admin connects one on the number’s page (Settings → WhatsApp Business API).</p>}
    {data?.catalog && onShare && <div className="chat-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={onShare}><Icon name="tag" size={14} />Share products</button></div>}
  </section>;
}

const REFUSED: Record<string, string> = {
  window_closed: 'The customer last wrote more than 24 hours ago, so WhatsApp allows only a template now.',
  takeover_needed: 'Someone else is handling this chat right now.', takeovers_off: 'Takeovers are off for this network.',
  no_access: 'Your access to this chat ended. Open it again to send.', replies_off: 'Replies from the console are off for this network.',
  not_connected: 'This number is not connected, so nothing can be sent.',
};

export function ShareFromMeta({ networkId, conversationId, contact, business, windowOpen, onClose, onSent }:
  { networkId: string; conversationId: string; contact: string; business: string; windowOpen: boolean; onClose: () => void; onSent: () => void }) {
  const { data, failed, reload } = useLoad<ChatCatalog>(catalogPath(networkId, conversationId));
  const [kind, setKind] = useState<Kind>('single'); const [picked, setPicked] = useState<string[]>([]);
  const [header, setHeader] = useState(''); const [body, setBody] = useState(''); const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID()); // one press, one message (the send rule's request key)
  const k = KINDS.find((x) => x.kind === kind)!;
  const rows = data?.rows || [];
  const shown = useMemo(() => { const q = find.trim().toLowerCase(); return q ? rows.filter((p) => p.title.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) : rows; }, [rows, find]);
  const products = picked.map((s) => rows.find((p) => p.sku === s)).filter(Boolean) as MetaChatProduct[];
  const toggle = (sku: string) => setPicked((cur) => cur.includes(sku) ? cur.filter((x) => x !== sku) : k.max === 1 ? [sku] : cur.length < k.max ? [...cur, sku] : cur);
  const min = kind === 'catalog' ? 0 : 1;
  const checks = [
    { ok: !!data?.catalog, text: data?.catalog ? `Catalog “${data.catalog.name || data.catalog.id}” is connected on Meta` : 'No catalog is connected to this WhatsApp account' },
    { ok: windowOpen, text: windowOpen ? 'Inside the 24-hour window' : 'Outside the 24-hour window: only a template can be sent' },
    { ok: picked.length >= min && picked.length <= k.max, text: kind === 'catalog' ? (picked.length ? 'Thumbnail product picked' : 'No thumbnail: Meta uses the first product') : `${picked.length} of up to ${k.max} ${k.max === 1 ? 'product' : 'products'}` },
    { ok: (kind !== 'multi' || !!header.trim()) && (kind === 'single' || !!body.trim()), text: kind === 'multi' && !header.trim() ? 'Add a header' : kind !== 'single' && !body.trim() ? 'Add the message' : 'Message text is complete' },
  ];
  const send = async () => {
    setBusy(true); setError(null);
    try {
      await api('POST', `/api/console/networks/${networkId}/conversations/${conversationId}/products`, { kind, skus: picked, header, body, requestKey: key.current });
      onSent();
    } catch (e) {
      const x = e as ApiError; key.current = crypto.randomUUID();
      setError(x.code === 'meta_refused' ? `Not sent. WhatsApp refused it: ${(x.body.reason as string) || 'unknown reason'}.` : REFUSED[x.code] || x.message || 'Not sent. Try again.');
      if (x.code === 'product_not_in_catalog') reload();
      setBusy(false);
    }
  };

  return <Dialog title={`Share products with ${contact}`} wide onClose={onClose}><div className="share-grid">
    <section className="panel compose" aria-label="Compose">
      {failed ? <div className="alert alert-danger"><strong>Couldn’t read the catalog from Meta.</strong><button type="button" className="btn btn-secondary btn-sm" onClick={reload}>Retry</button></div>
        : !data ? <div aria-busy="true"><span className="sr-only" role="status">Reading the catalog from Meta</span><div className="skeleton" style={{ height: 120 }} /></div>
        : !data.catalog ? <div className="alert alert-warning"><strong>No catalog is connected to this number’s WhatsApp account.</strong><span>An admin connects one on the number’s page, in Settings → WhatsApp Business API.</span></div>
        : <span className="sub">From Meta catalog <b>{data.catalog.name || data.catalog.id}</b></span>}
      <div className="seg" role="radiogroup" aria-label="Message type">{KINDS.map((x) =>
        <button key={x.kind} type="button" role="radio" aria-checked={kind === x.kind} className={`seg-btn${kind === x.kind ? ' is-on' : ''}`} onClick={() => { setKind(x.kind); if (picked.length > x.max) setPicked(picked.slice(0, x.max)); }}>{x.label}</button>)}</div>
      <p className="hint">{k.hint}</p>
      {kind === 'multi' && <div className="field"><label htmlFor="sm-h">Header</label><input id="sm-h" value={header} maxLength={60} onChange={(e) => setHeader(e.target.value)} placeholder="Pilihan untuk Anda" /></div>}
      <div className="field"><label htmlFor="sm-b">{kind === 'single' ? 'Message (optional)' : 'Message'}</label>
        <textarea id="sm-b" rows={3} value={body} maxLength={1024} onChange={(e) => setBody(e.target.value)} placeholder="Halo, berikut produk yang cocok untuk Anda." /></div>
      <div className="picker">
        <div className="row-between"><span className="label">Products <span className="muted">{picked.length} of {k.max} picked</span></span>
          <span className="input-icon search sm"><Icon name="search" /><input type="search" aria-label="Search products" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></span></div>
        <ul className="pick-list">{shown.map((p) => { const on = picked.includes(p.sku); const out = p.availability === 'out of stock';
          return <li key={p.sku}><label className={`pick-row${on ? ' is-on' : ''}`}>
            <input type={kind === 'single' ? 'radio' : 'checkbox'} name={`mp-${conversationId}`} aria-label={p.title} checked={on} onChange={() => toggle(p.sku)} />
            <Thumb title={p.title} category={p.category} size={32} />
            <span className="pick-main"><b>{p.title}</b><span className="sub">{p.sku} · {p.price ? money(p.price, p.currency || 'IDR') : p.priceText || <span className="hint-warn">no price on Meta</span>}{out ? ' · out of stock' : ''}</span></span></label></li>; })}
          {data?.catalog && !shown.length && <li className="empty">{rows.length ? 'No products match.' : 'This catalog has no products on Meta yet.'}</li>}</ul>
      </div>
    </section>

    <aside className="send-side">
      <section className="panel"><p className="h3">Preview</p>
        <div className="phone phone-whatsapp"><div className="phone-top"><Icon name="wa" size={14} /><b>{business}</b></div>
          <div className="phone-body"><div className="pv-bubble">
            {kind === 'single' && (products[0] ? <><div className="pv-card"><span className="pv-img"><Thumb title={products[0].title} category={products[0].category} size={44} /></span><b>{products[0].title}</b><span>{products[0].price ? money(products[0].price, products[0].currency || 'IDR') : products[0].priceText}</span></div>{body && <p>{body}</p>}<span className="pv-btn">View</span></> : <p className="muted">Pick a product</p>)}
            {kind === 'multi' && <>{header ? <b className="pv-head">{header}</b> : <i className="muted">Header</i>}<p>{body || <i className="muted">Message</i>}</p>
              <div className="pv-stack">{products.slice(0, 3).map((p) => <Thumb key={p.sku} title={p.title} category={p.category} size={28} />)}{products.length > 3 && <span className="sub">+{products.length - 3}</span>}</div>
              <span className="pv-btn">View {products.length || ''} items</span></>}
            {kind === 'catalog' && <>{products[0] ? <div className="pv-card"><span className="pv-img"><Thumb title={products[0].title} category={products[0].category} size={44} /></span><b>{data?.catalog?.name}</b></div>
              : <div className="pv-card"><span className="pv-img"><Icon name="grid" /></span><b>{data?.catalog?.name || 'Catalog'}</b></div>}
              <p>{body || <i className="muted">Message</i>}</p><span className="pv-btn">View catalog</span></>}
          </div></div></div>
        <p className="hint">Approximate: Meta renders the final card on the customer's phone.</p></section>
      <section className="panel"><p className="h3">Before sending</p>
        <ul className="checks">{checks.map((c) => <li key={c.text} className={c.ok ? 'ok' : 'bad'}><Icon name={c.ok ? 'check' : 'alert'} size={14} />{c.text}</li>)}</ul>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-lg" disabled={busy || checks.some((c) => !c.ok)} aria-busy={busy || undefined} onClick={send}>
          {busy ? <><span className="spinner" />Sending</> : <><Icon name="send" />Send on WhatsApp</>}</button>
      </section>
    </aside>
  </div></Dialog>;
}
