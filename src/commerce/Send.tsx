// Product messaging (FR-MSG-01 to -04, -06): pick a conversation, pick eligible products, compose a channel-aware message, preview it,
// pass every pre-send check, send. Agent-initiated inside an open conversation (Q-01, Assumption §10).
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '../components/icons';
import { useNet, useTitle, useToast } from '../coex/common';
import { KINDS, limitFor, productBlock, sendChecks, windowOf, windowText } from './rules';
import { CommerceError, useCommerce, useNow } from './store';
import type { Channel, Conversation, MessageKind, Product } from './types';
import { CHANNEL_LABEL } from './types';
import { ChannelMark, ConceptNote, money, Thumb } from './ui';

const initials = (s: string) => s.replace(/^@/, '').split(/[\s.]+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');

export function Send() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Send products · 3Dolphins`);
  const cm = useCommerce(networkId); const { db } = cm; const t = useNow(15_000);
  const [q, setQ] = useSearchParams(); const nav = useNavigate();
  const conv = db.conversations.find((c) => c.id === q.get('c')) || null;
  const [kind, setKind] = useState<MessageKind>('single'); const [picked, setPicked] = useState<string[]>([]);
  const [header, setHeader] = useState(''); const [body, setBody] = useState(''); const [find, setFind] = useState(''); const [cq, setCq] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const { toast, node } = useToast();
  const choose = (c: Conversation) => { const n = new URLSearchParams(q); n.set('c', c.id); setQ(n, { replace: true }); setKind(KINDS[c.channel][0].kind); setPicked([]); setHeader(''); setBody(''); setError(null); };
  const asset = conv ? db.connection.assets[conv.channel] : null;
  const catalog = asset?.catalogId ? db.catalogs.find((c) => c.id === asset.catalogId) || null : null;
  const catalogProducts = useMemo(() => (catalog ? db.products.filter((p) => p.catalogId === catalog.id && !p.archived) : []), [db.products, catalog]);
  const products = picked.map((id) => db.products.find((p) => p.id === id)!).filter(Boolean);
  const checks = sendChecks({ conn: db.connection, conversation: conv, kind, products, catalog, header, body, now: t });
  const lim = conv ? limitFor(conv.channel, kind) : null;
  const toggle = (p: Product) => {
    if (!lim) return;
    if (picked.includes(p.id)) return setPicked(picked.filter((x) => x !== p.id));
    if (lim.max === 1) return setPicked([p.id]);
    if (picked.length >= lim.max) return toast(`${lim.label} takes at most ${lim.max} products.`);
    setPicked([...picked, p.id]);
  };
  const send = async () => {
    setBusy(true); setError(null);
    try { const m = await cm.send({ conversationId: conv!.id, kind, productIds: picked, header, body }); toast(`Sent to ${conv!.contact}. Delivery updates arrive from Meta.`); setPicked([]); setHeader(''); setBody('');
      void m; }
    catch (e) { setError(e instanceof CommerceError ? e.message : 'Could not send. Try again.'); } finally { setBusy(false); }
  };
  const convs = db.conversations.filter((c) => !cq || `${c.contact} ${c.handle}`.toLowerCase().includes(cq.toLowerCase()))
    .sort((a, b) => Date.parse(b.lastInboundAt) - Date.parse(a.lastInboundAt));
  const shown = catalogProducts.filter((p) => !find || `${p.sku} ${p.title} ${p.category}`.toLowerCase().includes(find.toLowerCase()))
    .sort((a, b) => Number(!!productBlock(a, conv!.channel, db.connection)) - Number(!!productBlock(b, conv!.channel, db.connection)));
  const w = conv ? windowOf(conv, t) : null;

  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Send products</h1><ConceptNote /></div>
      <p className="muted">Share published products in a customer conversation on WhatsApp, Messenger or Instagram.</p></div>
      <Link className="btn btn-secondary" to={`/n/${networkId}/commerce/messages`}><Icon name="history" />Message history</Link></header>
    <div className="send-grid">
      <section className="panel panel-flush conv-pick" aria-label="Conversations">
        <div className="panel-toolbar"><span className="input-icon search"><Icon name="search" /><input type="search" placeholder="Search conversations" aria-label="Search conversations" value={cq} onChange={(e) => setCq(e.target.value)} /></span></div>
        <ul className="conv-list">{convs.map((c) => { const cw = windowOf(c, t); return <li key={c.id}>
          <button className={`conv-item${conv?.id === c.id ? ' is-on' : ''}`} aria-pressed={conv?.id === c.id} aria-label={`${c.contact}, ${c.channel}, ${windowText(cw)}`} onClick={() => choose(c)}>
            <span className="conv-ava"><span className="avatar initials tone-0">{initials(c.contact)}</span><ChannelMark channel={c.channel} label={false} /></span>
            <span className="conv-main"><span className="row-between"><b>{c.contact}</b><span className={`win ${cw.open ? 'win-open' : 'win-closed'}`}>{windowText(cw)}</span></span>
              <span className="sub">{c.handle}</span><span className="conv-last">“{c.lastText}”</span></span>
          </button></li>; })}</ul>
        <p className="note panel-note"><Icon name="clock" />Windows are counted from the customer's last message.</p>
      </section>

      {!conv ? <section className="panel send-empty"><div className="empty-state"><span className="empty-icon"><Icon name="chat" size={20} /></span><strong>Choose a conversation</strong>
        <p>Product messages go into an existing conversation while its 24-hour window is open.</p></div></section> : <>
        <section className="panel compose" aria-label="Compose">
          <div className="row-between"><div className="who"><ChannelMark channel={conv.channel} /><span><b>{conv.contact}</b><span className="sub">{conv.handle}</span></span></div>
            {catalog && <span className="sub">Catalog: <Link to={`/n/${networkId}/commerce/catalogs/${catalog.id}`}>{catalog.name}</Link></span>}</div>
          {w && !w.open && <div className="alert alert-warning"><Icon name="clock" /><strong>The 24-hour window is closed.</strong>
            <span>{conv.channel === 'whatsapp' ? 'Only an approved WhatsApp template can reach this customer now (template path: Phase 2).' : `Product messages are promotional, so they need an open window.${w.humanAgent ? ' The Human Agent tag allows manual text replies up to 7 days, not product messages.' : ''}`}</span></div>}
          {!catalog && <div className="alert alert-danger"><strong>No catalog is linked to this {CHANNEL_LABEL[conv.channel]} account.</strong>
            <Link to={`/n/${networkId}/commerce/connection`}>Link a catalog</Link></div>}
          <div className="seg" role="radiogroup" aria-label="Message type">{KINDS[conv.channel].map((k) =>
            <button key={k.kind} role="radio" aria-checked={kind === k.kind} className={`seg-btn${kind === k.kind ? ' is-on' : ''}`} onClick={() => { setKind(k.kind); if (picked.length > k.max) setPicked(picked.slice(0, k.max)); }}>{k.label}</button>)}</div>
          <p className="hint">{lim && KINDS[conv.channel].find((k) => k.kind === kind)?.hint}</p>
          {kind === 'multi' && <div className="field"><label htmlFor="mh">Header</label><input id="mh" value={header} maxLength={60} onChange={(e) => setHeader(e.target.value)} placeholder="Pilihan untuk Anda" /><span className="hint">{header.length}/60</span></div>}
          <div className="field"><label htmlFor="mb">{kind === 'single' || kind === 'template' ? 'Message (optional)' : 'Message'}</label>
            <textarea id="mb" rows={3} value={body} maxLength={1024} onChange={(e) => setBody(e.target.value)} placeholder={conv.channel === 'whatsapp' ? 'Halo, berikut produk yang cocok untuk mobil Anda.' : 'Here are the products we talked about.'} /></div>
          <div className="picker">
            <div className="row-between"><span className="label">Products <span className="muted">{picked.length}{lim ? ` of ${lim.max}` : ''} picked</span></span>
              <span className="input-icon search sm"><Icon name="search" /><input type="search" aria-label="Search products" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></span></div>
            <ul className="pick-list">{shown.map((p) => { const why = productBlock(p, conv.channel, db.connection); const on = picked.includes(p.id);
              return <li key={p.id}><label className={`pick-row${on ? ' is-on' : ''}${why ? ' is-off' : ''}`}>
                <input type={lim?.max === 1 ? 'radio' : 'checkbox'} name="pp" aria-label={p.title} disabled={!!why} checked={on} onChange={() => toggle(p)} />
                <Thumb title={p.title} category={p.category} size={32} />
                <span className="pick-main"><b>{p.title}</b><span className="sub">{p.sku} · {money(p.price, p.currency)}{p.availability !== 'in stock' ? ` · ${p.availability}` : ''}</span></span>
                {why && <span className="why">{why}</span>}</label></li>; })}
              {!shown.length && <li className="empty">{catalog ? 'No products match.' : 'Link a catalog to see products.'}</li>}</ul>
          </div>
        </section>

        <aside className="send-side">
          <section className="panel"><p className="h3">Preview</p><Preview channel={conv.channel} kind={kind} products={products} header={header} body={body} catalogName={catalog?.name || ''} business={asset?.name || ''} />
            <p className="hint">Approximate: Meta renders the final card on the customer's phone.</p></section>
          <section className="panel"><p className="h3">Before sending</p>
            <ul className="checks">{checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'bad'}><Icon name={c.ok ? 'check' : 'alert'} size={14} />{c.text}</li>)}</ul>
            {error && <p className="field-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg" disabled={busy || checks.some((c) => !c.ok)} aria-busy={busy || undefined} onClick={send}>{busy ? <><span className="spinner" />Sending</> : <><Icon name="send" />Send on {CHANNEL_LABEL[conv.channel]}</>}</button>
            {checks.some((c) => !c.ok) && <p className="hint">A failed check blocks sending for every role.</p>}
            <button className="btn-link" onClick={() => nav(`/n/${networkId}/commerce/checkout?new=1&c=${conv.id}`)}>Customer ready to buy? Start a checkout</button>
          </section>
        </aside></>}
    </div>
    {node}
  </section>;
}

/** Channel-aware preview (FR-MSG-02). */
function Preview({ channel, kind, products, header, body, catalogName, business }: { channel: Channel; kind: MessageKind; products: Product[]; header: string; body: string; catalogName: string; business: string }) {
  const card = (p: Product, i: number) => <div className="pv-card" key={p.id + i}><span className="pv-img"><Thumb title={p.title} category={p.category} size={44} /></span><b>{p.title}</b><span>{money(p.price, p.currency)}</span>
    {channel !== 'whatsapp' && <span className="pv-btn">View</span>}</div>;
  return <div className={`phone phone-${channel}`}>
    <div className="phone-top"><ChannelMark channel={channel} label={false} /><b>{business}</b></div>
    <div className="phone-body">
      {channel === 'whatsapp' ? <div className="pv-bubble">
        {kind === 'single' && (products[0] ? <>{card(products[0], 0)}{body && <p>{body}</p>}<span className="pv-btn">View</span></> : <p className="muted">Pick a product</p>)}
        {kind === 'multi' && <>{header ? <b className="pv-head">{header}</b> : <i className="muted">Header</i>}<p>{body || <i className="muted">Message</i>}</p>
          <div className="pv-stack">{products.slice(0, 3).map((p) => <Thumb key={p.id} title={p.title} category={p.category} size={28} />)}{products.length > 3 && <span className="sub">+{products.length - 3}</span>}</div>
          <span className="pv-btn">View {products.length || ''} items</span></>}
        {kind === 'catalog' && <>{products[0] ? card(products[0], 0) : <div className="pv-card"><span className="pv-img"><Icon name="grid" /></span><b>{catalogName}</b></div>}
          <p>{body || <i className="muted">Message</i>}</p><span className="pv-btn">View catalog</span></>}
      </div> : <>{body && <div className="pv-bubble"><p>{body}</p></div>}
        <div className="pv-carousel">{products.length ? products.map(card) : <p className="muted">Pick up to 10 products</p>}</div></>}
    </div>
  </div>;
}
