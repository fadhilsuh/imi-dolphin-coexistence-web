// C04 conversation list, C04a release, C05 content access, C06 view and reply (AC-CNV, AC-SUP-07 to -16, -29, -32, AC-RPL, DT-6, DT-9).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { Dialog } from '../shell/Shell';
import { clock, durationText, timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from './common';
import { useLive } from './live';
import { StatCard } from '../components/ui/stat-card-clean';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { ChatCatalogBlock, ShareFromMeta } from '../commerce/ShareFromMeta';
import { OrderCard, ReferredProduct, type ThreadOrder } from '../commerce/Orders';
import { WhatsAppMark } from '../components/WhatsAppMark';

/** Which number a conversation is on: a member's phone (Business app) or one of the network's Business API numbers. */
const NumberLabel = ({ m }: { m: { owner: string; branch?: string | null; kind?: string } }) => <span className="num-label">
  {m.kind === 'channel' ? <WhatsAppMark size={13} variant="glyph" /> : <Icon name="phone" size={13} />}{m.owner}{m.branch && ` · ${m.branch}`}</span>;
const NUMBERS: [string, string][] = [['', 'All numbers'], ['app', 'Members’ phones'], ['api', 'Business API']];

interface ConvRow { id: string; customer: string; customerName?: string | null; latestAt: string; latestFrom: string; holder: string; holdUntil: string | null; member: { id: string; owner: string; branch: string | null; kind?: 'member' | 'channel' }; waitingSince: string | null }
/** Up to two initials of the customer's WhatsApp name, for the list avatar. */
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
const FROM: Record<string, string> = { customer: 'Customer', phone: 'Sent from phone', platform: 'Sent from platform', console: 'Sent from the console' };
/** The holder as a small badge (MSG-47 words). */
export const HolderBadge = ({ h, until }: { h: string; until: string | null }) => h === 'none'
  ? <span className="muted">Not held</span>
  : <span className={`badge badge-hold-${h}`} title={holderText(h, until)}>{h === 'owner' ? 'Owner' : 'Agent'} · until {clock(until!)}</span>;
const holderText = (h: string, until: string | null) => (h === 'owner' ? `Held by the owner until ${clock(until!)}` : h === 'agent' ? `Held by an agent until ${clock(until!)}` : 'Not held'); // MSG-47

export function Conversations() {
  const { networkId, network } = useNet();
  useTitle(`${network.name} · Conversations · 3Dolphins`);
  const [q, setQ] = useSearchParams(); const nav = useNavigate();
  const { data, failed, reload } = useLoad<{ rows: ConvRow[] }>(`/api/console/networks/${networkId}/conversations?${q.toString()}`);
  useLive(networkId, () => { reload(); }); // new messages and holds show without a page reload
  const [release, setRelease] = useState<ConvRow | null>(null); const [opening, setOpening] = useState<ConvRow | null>(null);
  const { toast, node } = useToast();
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n); };
  if (failed) return <LoadError view="conversations" retry={reload} />;
  if (!data) return <Loading />;
  const doRelease = async () => {
    try { await api('POST', `/api/console/networks/${networkId}/conversations/${release!.id}/release`); toast('Released.'); }
    catch (e) { toast((e as ApiError).code === 'hold_already_ended' ? 'This conversation is no longer held.' : 'Something went wrong. Try again.'); }
    setRelease(null); reload();
  };
  const rows = data.rows;
  const count = (f: (r: ConvRow) => boolean) => rows.filter(f).length;
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Conversations</h1><p className="muted">Customer numbers are masked. Every conversation you open is recorded in the Access log.</p></div>
        <div className="seg" role="group" aria-label="Numbers">{NUMBERS.map(([v, l]) => <button key={v} type="button" className={`seg-btn${(q.get('numbers') || '') === v ? ' is-on' : ''}`}
          aria-pressed={(q.get('numbers') || '') === v} onClick={() => set('numbers', v)}>{v === 'api' ? <WhatsAppMark size={14} variant="glyph" /> : v === 'app' ? <Icon name="phone" size={14} /> : null}{l}</button>)}</div>
      </header>
      {q.get('figure') && <p className="chip"><Icon name="chart" />From dashboard: {q.get('figure')} · {q.get('from')} to {q.get('to')} <button className="btn btn-secondary btn-sm" onClick={() => setQ(new URLSearchParams())}>Clear filters</button></p>}
      {!q.toString() && rows.length > 0 && <div className="kpis kpis-4">
        <StatCard label="Conversations" icon={<Icon name="chat" />} value={rows.length} />
        <StatCard label="Held by the owner" icon={<Icon name="phone" />} value={count((r) => r.holder === 'owner')} onClick={() => set('holder', 'owner')} />
        <StatCard label="Held by an agent" icon={<Icon name="user" />} value={count((r) => r.holder === 'agent')} onClick={() => set('holder', 'agent')} />
        <StatCard label="Unanswered" icon={<Icon name="clock" />} value={count((r) => !!r.waitingSince)} onClick={() => set('unanswered', 'yes')} />
      </div>}
      <section className="panel panel-flush">
        <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
          <span className="filter-icon" aria-hidden="true"><Icon name="filter" /></span>
          <Select variant="filter" label="Holder" aria-label="Holder" value={q.get('holder') || ''} onChange={(v) => set('holder', v)}
            options={[{ value: '', label: 'Any holder' }, ...(q.get('numbers') === 'api' ? [] : [{ value: 'owner', label: 'Owner' }]), { value: 'agent', label: 'Agent' }, { value: 'none', label: 'Not held' }]} />
          <Select variant="filter" label="Unanswered" aria-label="Unanswered" value={q.get('unanswered') || ''} onChange={(v) => set('unanswered', v)}
            options={[{ value: '', label: 'Any' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
          <Select variant="filter" label="Latest from" aria-label="Latest from" value={q.get('source') || ''} onChange={(v) => set('source', v)}
            options={[{ value: '', label: 'Any source' }, ...Object.entries(FROM).map(([k, v]) => ({ value: k, label: v }))]} />
          {q.toString() && <button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button>}
          <span className="filter-count" aria-live="polite">{rows.length === 1 ? '1 conversation' : `${rows.length} conversations`}</span>
        </div>
        {rows.length === 0 ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name={q.toString() ? 'filter' : 'inbox'} size={20} /></span>
          {q.toString() ? <><strong>No conversations match these filters.</strong><button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button></>
            : <><strong>No conversations yet.</strong><p>They appear when a customer writes to a connected number.</p></>}</div> : (
          <div className="table-wrap"><table className="table table-flat conv-table">
            <thead><tr><th>Customer</th><th>Latest message</th><th>Holder</th><th>Unanswered</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} className={`row-click${r.waitingSince ? ' row-waiting' : ''}`} onClick={() => setOpening(r)}>
              <td><span className="who"><span className="avatar conv-avatar" aria-hidden="true">{r.customerName ? initialsOf(r.customerName) : <Icon name="user" />}</span>
                <span>{r.customerName ? <span className="conv-name"><b>{r.customerName}</b><code className="masked">{r.customer}</code></span> : <code className="masked">{r.customer}</code>}
                  <span className="sub"><NumberLabel m={r.member} /></span></span></span></td>
              <td><span className="block nowrap">{timeText(r.latestAt)}</span><span className={`src src-${r.latestFrom} sub`}>{FROM[r.latestFrom]}</span></td>
              <td><HolderBadge h={r.holder} until={r.holdUntil} /></td>
              <td>{r.waitingSince ? <span className="wait-chip"><Icon name="clock" />{durationText((Date.now() - new Date(r.waitingSince).getTime()) / 1000)}</span> : <span className="muted">No</span>}</td>
              <td><div className="row-actions" onClick={(e) => e.stopPropagation()}>{r.holder !== 'none' && <button className="btn btn-secondary btn-sm" onClick={() => setRelease(r)}>Release</button>}
                <button className="btn btn-primary btn-sm" onClick={() => setOpening(r)}><Icon name="eye" />Open</button></div></td></tr>)}</tbody></table></div>)}
      </section>
      {release && <Dialog title="Release this conversation?" onClose={() => setRelease(null)}><p>Automation may reply to the customer again.</p>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setRelease(null)}>Cancel</button><button className="btn btn-primary" onClick={doRelease}>Release</button></div></Dialog>}
      {opening && <AccessDialog networkId={networkId} network={network.name} conversationId={opening.id} onClose={() => setOpening(null)} onOpened={() => nav(`/n/${networkId}/conversations/${opening.id}`)} />}
      {node}
    </section>
  );
}

/**
 * C05: a reason and a note of at least 10 characters (AC-SUP-29); the access is recorded and visible to the network.
 * When the network's "Message content" setting is "Open without a reason", the first request (no reason) already opens the
 * conversation and the dialog never shows; otherwise the service answers reason_required and the form appears.
 */
export function AccessDialog({ networkId, network, conversationId, onClose, onOpened }: { networkId: string; network: string; conversationId: string; onClose: () => void; onOpened: () => void }) {
  const cfg = useLoad<{ accessReasons: string[] }>('/api/console/config');
  const [reason, setReason] = useState(''); const [note, setNote] = useState(''); const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(true); const tried = useRef(false);
  useEffect(() => {
    if (tried.current) return; tried.current = true; // once, also under StrictMode: a second request would record a second opening
    api('POST', `/api/console/networks/${networkId}/conversations/${conversationId}/access`, {}).then(onOpened, (err) => {
      const e = err as ApiError;
      if (e.code !== 'reason_required') setError(e.code === 'content_off' ? `Message content is not available for ${network}.` : e.message);
      setAsking(false);
    });
  }, [networkId, conversationId, network, onOpened]);
  if (asking) return null;
  const open = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (!reason) return setError('Choose a reason');
    if (note.trim().length < 10) return setError('Write at least 10 characters.');
    try { await api('POST', `/api/console/networks/${networkId}/conversations/${conversationId}/access`, { reason, note }); onOpened(); }
    catch (err) { setError((err as ApiError).code === 'content_off' ? `Message content is not available for ${network}.` : (err as ApiError).message); }
  };
  const n = note.trim().length;
  return <Dialog title="Open this conversation?" onClose={onClose}><form className="stack" onSubmit={open}>
    <p>Choose a reason and add a note. Your access is recorded and visible to {network}.</p>
    <div className="field"><label htmlFor="reason">Reason</label><Select id="reason" placeholder="Choose a reason" value={reason} onChange={setReason} options={(cfg.data?.accessReasons || []).map((r) => ({ value: r, label: r }))} /></div>
    <div className="field"><label htmlFor="note">Note</label><textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} /><p className="hint">{n === 1 ? '1 character, at least 10' : `${n} characters, at least 10`}</p></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!reason}>Open conversation</button></div>
  </form></Dialog>;
}

interface Item { kind: 'message' | 'held'; at: string; source?: string; label?: string; text?: string | null; caption?: string | null; type?: string; imported?: boolean; holder?: string;
  order?: ThreadOrder | null; referredProduct?: { catalogId: string | null; sku: string } | null;
  /** Sent from 3Dolphins: Meta's last delivery status, and its error when it failed. */
  delivery?: 'sent' | 'delivered' | 'read' | 'failed' | null; deliveryError?: { code: number | null; title: string | null } | null }
const DELIVERY: Record<string, string> = { sent: 'Sent', delivered: 'Delivered', read: 'Read' };
interface Thread { conversation: { id: string; customerNumber: string | null; customerLast4: string; customerName: string | null; holder: string; holdUntil: string | null; ownerLastPhoneAt: string | null; member: { owner: string; state: string; kind?: 'member' | 'channel' } };
  window: { open: boolean; endsAt: string | null }; access: { endsAt: string }; replies: { on: boolean; takeovers: boolean; sendRule: boolean }; items: Item[] }

/** C06: the thread under a live access; the view ends access on its own timer (AC-SUP-32); the reply box keeps typed text (AC-RPL-12). */
export function ConversationView() {
  const { networkId, network } = useNet(); const { conversationId = '' } = useParams();
  const { data, failed, reload, setData } = useLoad<Thread>(`/api/console/networks/${networkId}/conversations/${conversationId}/thread`);
  const [ended, setEnded] = useState(false); const [reopen, setReopen] = useState(false);
  useLive(networkId, (id) => { if (!ended && (id === null || id === conversationId)) reload(); }); // a new message appears in the open thread
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [takeover, setTakeover] = useState(false);
  const key = useRef(crypto.randomUUID()); const threadEnd = useRef<HTMLLIElement>(null);
  // Share products into this chat (FR-MSG-06), for real: the catalog Meta has connected to the number's WhatsApp account, sent as
  // product messages and stored in the thread. Business API numbers (channels) only: Meta does not support catalogs on Coexistence.
  const [sharing, setSharing] = useState(false); const { toast, node: toasts } = useToast();
  useTitle(`Customer …${data?.conversation.customerLast4 || ''} · 3Dolphins`);
  useEffect(() => { if (!data) return; setEnded(false); const ms = new Date(data.access.endsAt).getTime() - Date.now(); const t = setTimeout(() => setEnded(true), Math.max(0, ms)); return () => clearTimeout(t); }, [data]);
  useEffect(() => { threadEnd.current?.scrollIntoView({ block: 'end' }); }, [data?.items.length]);
  if (failed && !data) return <section className="stack"><p>Open this conversation to read it.</p><button className="btn btn-primary" onClick={() => setReopen(true)}>Open again</button>
    {reopen && <AccessDialog networkId={networkId} network={network.name} conversationId={conversationId} onClose={() => setReopen(false)} onOpened={() => { setReopen(false); reload(); }} />}</section>;
  if (!data) return <Loading />;
  const c = data.conversation;
  const disabledReason = !data.replies.on ? `Replies from the console are off for ${network.name}.` : c.member.state !== 'connected' ? 'This number is not connected, so replies cannot be sent.'
    : !data.window.open ? "The customer last wrote more than 24 hours ago. WhatsApp allows a reply only within 24 hours of the customer's last message."
    : data.replies.sendRule && c.holder === 'owner' && !data.replies.takeovers ? `The salesperson is handling this chat, and takeovers are off for ${network.name}.` : null; // MSG-101
  const send = async (withTakeover = false) => {
    if (!text.trim() || busy) return; setBusy(true); setError(null);
    try {
      await api('POST', `/api/console/networks/${networkId}/conversations/${conversationId}/replies`, { text, requestKey: key.current, takeover: withTakeover });
      setText(''); key.current = crypto.randomUUID(); setTakeover(false); reload();
    } catch (err) {
      const e = err as ApiError;
      if (e.code === 'takeover_needed') setTakeover(true);
      else if (e.code === 'no_access') { setEnded(true); setError(`Your access ended at ${clock(data.access.endsAt)}. Open the conversation again to send your reply. Your text is kept.`); }
      else if (e.code === 'meta_refused') setError(`Not sent. WhatsApp refused this message: ${e.body.reason || 'unknown reason'}.`);
      else setError('Not sent. Try again.'); // MSG-103
      key.current = e.code === 'takeover_needed' ? key.current : crypto.randomUUID();
    } finally { setBusy(false); }
  };
  const held = c.holder !== 'none' && c.holdUntil && Date.parse(c.holdUntil) > Date.now() ? c.holder : 'none';
  const releaseHold = async () => {
    try { await api('POST', `/api/console/networks/${networkId}/conversations/${conversationId}/release`); toast('Released. Automation may reply again.'); }
    catch (e) { toast((e as ApiError).code === 'hold_already_ended' ? 'This conversation is no longer held.' : 'Not released. Try again.'); }
    reload();
  };
  const isChannel = c.member.kind === 'channel'; // a Business API number: products can be shared
  // One timeline, oldest first. Product messages are stored in the thread like replies.
  const timeline = data.items.map((it) => ({ at: it.at, it }));
  const wibDay = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const rows: React.ReactNode[] = []; let lastDay = ''; let lastLabel = '';
  timeline.forEach(({ at, it }, i) => {
    if (wibDay(at) !== lastDay) { lastDay = wibDay(at); lastLabel = ''; rows.push(<li key={`d${i}`} className="chat-day" role="separator"><span>{timeText(at).split(',')[0]}</span></li>); }
    if (!it) return;
    if (it.kind === 'held') { lastLabel = ''; rows.push(<li key={i} className="chat-event"><Icon name="pause" size={14} />{clock(it.at)} · {it.holder === 'owner' ? 'Automation was held: the owner had the conversation.' : 'Automation was held: an agent had the conversation.'}</li>); return; }
    const label = `${it.label}${it.imported ? ' · Imported' : ''}`; const showLabel = label !== lastLabel; lastLabel = label;
    rows.push(<li key={i} className={`chat-msg chat-${it.source}${showLabel ? ' is-first' : ''}`}>
      {showLabel && <span className="chat-label">{label}</span>}
      <div className="chat-bubble">
        {it.referredProduct && <ReferredProduct p={it.referredProduct} />}
        {it.type === 'order' && it.order ? <OrderCard order={it.order} onChanged={reload} />
          : it.type === 'text' || (it.type === 'interactive' && (it.text || it.caption)) ? (it.text && <p>{it.text}</p>)
          : <p className="chat-file"><Icon name={it.type === 'unsupported' ? 'alert' : 'download'} size={14} />{it.type === 'unsupported' ? 'Message type not supported' : `${it.type} · file not shown`}</p>}
        {it.caption && <p className={`chat-caption${it.type === 'interactive' ? ' chat-product' : ''}`}>{it.type === 'interactive' && <Icon name="tag" size={12} />}{it.caption}</p>}
        <time className="chat-time" dateTime={it.at}>{clock(it.at)}{it.delivery && DELIVERY[it.delivery] && <span className="chat-delivery"> · {DELIVERY[it.delivery]}</span>}</time></div>
      {it.delivery === 'failed' && <p className="chat-failed" role="note"><Icon name="alert" size={13} /><span>Not delivered. WhatsApp said: {it.deliveryError?.title || 'no reason given'}{it.deliveryError?.code ? ` (${it.deliveryError.code})` : ''}.</span></p>}</li>);
  });
  const name = !ended && c.customerName ? c.customerName : `Customer …${c.customerLast4}`;
  const initials = !ended && c.customerName ? c.customerName.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() : null;
  return (
    <section className="chat-page" aria-label={`Conversation with ${name}`}>
      <header className="chat-head">
        <Link className="chat-back" to={`/n/${networkId}/conversations`} aria-label="Back to conversations"><Icon name="back" size={18} /></Link>
        <span className="chat-avatar" aria-hidden="true">{initials || <Icon name="user" size={18} />}</span>
        <div className="chat-title"><h1>{name}</h1>
          <p><span className="mono">…{c.customerLast4}</span><span className="chat-sep" aria-hidden="true">·</span><span className="chat-via"><NumberLabel m={c.member} /></span></p></div>
        <ul className="chat-chips" aria-label="Conversation status">
          <li className={`chat-chip ${data.window.open ? 'is-ok' : ''}`} title={data.window.open ? 'Free-form replies are possible until then.' : 'Messages sent from the phone do not open it.'}>
            <span className="chat-dot" aria-hidden="true" />{data.window.open ? `Window open · until ${timeText(data.window.endsAt)}` : 'Window closed'}</li>
          <li className={`chat-chip ${held === 'none' ? '' : 'is-held'}`}><Icon name={held === 'owner' ? 'phone' : 'user'} size={13} />{held === 'none' ? 'Not held' : `${held === 'owner' ? 'Owner' : 'Agent'} · until ${clock(c.holdUntil!)}`}</li>
          <li className={`chat-chip ${ended ? 'is-bad' : ''}`}><Icon name="lock" size={13} />{ended ? `Access ended ${clock(data.access.endsAt)}` : `Access until ${clock(data.access.endsAt)}`}</li>
        </ul>
        {held === 'agent' && !ended && <button type="button" className="btn btn-secondary btn-sm" onClick={releaseHold}>Release</button>}
      </header>

      <div className="chat-body">
        <section className="chat-main" aria-label="Messages">
          {ended ? <div className="chat-ended"><Icon name="lock" size={20} /><p><strong>Your access ended at {clock(data.access.endsAt)}.</strong> Open it again to keep reading.</p>
            <button className="btn btn-primary" onClick={() => setReopen(true)}>Open again</button></div>
            : <ol className="chat-thread">{rows}<li ref={threadEnd} aria-hidden="true" className="thread-end" /></ol>}
          <footer className="chat-foot">
            {disabledReason ? <p className="chat-locked"><Icon name="lock" size={14} />{disabledReason}</p> : (
              <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); send(false); }}>
                <div className="chat-input">
                  <textarea aria-label="Reply to the customer" placeholder="Write a reply…" maxLength={1000} value={text} rows={1} onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(false); } }} />
                  <div className="chat-tools">
                    {isChannel && <button type="button" className="chat-tool" onClick={() => setSharing(true)} title="Share products"><Icon name="tag" size={16} /><span>Products</span></button>}
                    {text.length > 800 && <span className="chat-count">{text.length}/1,000</span>}
                    <span className="chat-hint" aria-hidden="true"><kbd>⌘</kbd><kbd>Enter</kbd></span>
                    <button className="chat-send" disabled={!text.trim() || busy} aria-busy={busy || undefined} aria-label={busy ? 'Sending' : 'Send reply'}>{busy ? <span className="spinner" aria-hidden="true" /> : <><Icon name="send" size={14} /><span>Send</span></>}</button>
                  </div>
                </div>
                {error && <p className="field-error" role="alert">{error}</p>}
              </form>)}
          </footer>
        </section>

        <aside className="chat-info" aria-label="Details">
          <section className="chat-who">
            <span className="chat-avatar" aria-hidden="true">{initials || <Icon name="user" size={18} />}</span>
            <div><p className="chat-who-name">{ended ? `Customer …${c.customerLast4}` : c.customerName || 'Customer'}</p>
              <p className="mono chat-who-num">{ended ? `…${c.customerLast4}` : c.customerNumber}</p></div></section>
          <section><h2>Details</h2>
            <dl className="chat-kv"><dt>{c.member.kind === 'channel' ? 'Number' : 'Member'}</dt><dd><NumberLabel m={c.member} /></dd>
              <dt>Holder</dt><dd>{holderText(c.holder, c.holdUntil)}</dd>
              <dt>Window</dt><dd>{data.window.open ? `Open until ${timeText(data.window.endsAt)}` : 'Closed'}</dd>
              <dt>Access</dt><dd>{ended ? `Ended ${clock(data.access.endsAt)}` : `Until ${clock(data.access.endsAt)}`}</dd></dl></section>
          {!ended && (isChannel ? <ChatCatalogBlock networkId={networkId} conversationId={conversationId} onShare={disabledReason ? null : () => setSharing(true)} />
            : <section><h2>Products</h2><p className="muted">Products cannot be sent from a member’s own phone (Coexistence). Meta allows catalogs only on Business API numbers.</p></section>)}
          <p className="chat-footnote">Group chats and calls are not included.</p>
        </aside>
      </div>
      {takeover && <Dialog title="Take over from the salesperson?" onClose={() => setTakeover(false)}>
        <p>{c.member.owner} replied from the phone at {c.ownerLastPhoneAt ? clock(c.ownerLastPhoneAt) : ''}. If you send, automation stays held, and {c.member.owner} can still reply from the phone.</p>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setTakeover(false)}>Cancel</button><button className="btn btn-primary" onClick={() => send(true)}>Take over and send</button></div></Dialog>}
      {reopen && <AccessDialog networkId={networkId} network={network.name} conversationId={conversationId} onClose={() => setReopen(false)} onOpened={() => { setReopen(false); setData(null); reload(); }} />}
      {sharing && isChannel && <ShareFromMeta networkId={networkId} conversationId={conversationId} contact={name} business={c.member.owner} windowOpen={data.window.open}
        onClose={() => setSharing(false)} onSent={() => { setSharing(false); toast('Products sent on WhatsApp.'); reload(); }} />}
      {toasts}
    </section>
  );
}
