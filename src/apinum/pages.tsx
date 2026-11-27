// WhatsApp Business API channels (concept): the Settings section, connecting a number, the channel page, and the channel's
// conversations with one reply state (doc: Conversations). Simulated in the browser (store.ts); Meta's side is "Simulate" buttons.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useMe } from '../auth/session';
import { clock, timeText } from '../lib/time';
import { useNet, useTitle, useToast } from '../coex/common';
import { useCommerce } from '../commerce/store';
import { CHANNEL_BADGE, CHANNEL_STATE, QUALITY_LABEL, TEMPLATES, TIER_LABEL, ApiNumError, replyState, usable, useApiChannels,
  type ApiChannel, type ApiConversation, type Quality, type ReplyState } from './store';

const actorOf = (me: { account: { name: string | null; email: string } }) => me.account.name || me.account.email;
export const Concept = () => <span className="badge badge-concept" title="Simulated in this browser: nothing is sent to Meta.">Concept</span>;
const Quality = ({ q }: { q: Quality }) => <span className={`quality q-${q}`}><span className="dot" aria-hidden="true" />{QUALITY_LABEL[q]}</span>;
export const StatePill = ({ s }: { s: ReplyState }) => <span className={`rs rs-${s.tone}`}>{s.label}</span>;

// ---- Settings: WhatsApp Business API --------------------------------------------------------------------------------------

/** Settings section: the network's Business API channels and "Connect number" (admins). */
export function ApiChannelsSection({ networkId, admin, sendingSystem }: { networkId: string; admin: boolean; sendingSystem: string | null }) {
  const { me } = useMe(); const api = useApiChannels(networkId, actorOf(me)); const [connecting, setConnecting] = useState(false);
  const live = api.db.channels.filter((c) => c.state !== 'disconnected'); const gone = api.db.channels.length - live.length;
  return <section id="s-api" className="set-section" aria-labelledby="s-api-t">
    <header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="plug" /></span><h2 id="s-api-t" className="h2">WhatsApp Business API</h2>
      <div className="set-head-action"><Concept />{admin && <button className="btn btn-secondary btn-sm" onClick={() => setConnecting(true)}><Icon name="plus" />Connect number</button>}</div></header>
    <div className="set-body">
      <p className="hint set-intro">Numbers that run on the WhatsApp Business Platform only, for the whole network: a shop or customer-service line, answered by agents. Members’ own phones stay on the Board. Only these numbers can use a catalog.</p>
      {!live.length && <div className="set-row"><span className="set-text"><span className="set-label">No number connected</span>
        <span className="hint">{admin ? 'Connect one to sell with catalogs and product messages.' : 'An admin connects it.'}</span></span></div>}
      {live.map((c) => <div className="set-row" key={c.id}>
        <span className="set-text"><span className="set-label row">{c.name}{c.isDefault && <span className="badge">Default for commerce</span>}</span>
          <span className="hint"><span className="mono">{c.phone}</span>{c.branch && ` · ${c.branch}`} · shown as “{c.displayName}”</span>
          {usable(c) && <span className="hint row"><Quality q={c.quality} /> · {TIER_LABEL[c.tier]} · {c.catalogId ? 'catalog connected' : 'no catalog'}</span>}</span>
        <span className="set-control row"><span className={CHANNEL_BADGE[c.state]}>{CHANNEL_STATE[c.state]}</span><Link className="btn btn-secondary btn-sm" to={`/n/${networkId}/channels/${c.id}`}>Manage</Link></span>
      </div>)}
      {gone > 0 && <p className="hint set-intro">{gone === 1 ? '1 disconnected number' : `${gone} disconnected numbers`} kept in the history.</p>}
    </div>
    {connecting && <ConnectDialog networkId={networkId} sendingSystem={sendingSystem} onClose={() => setConnecting(false)} />}
  </section>;
}

/** Connect a number: what to have ready, then Meta's signup window (simulated). No invitation: the admin does it here. */
function ConnectDialog({ networkId, sendingSystem, onClose }: { networkId: string; sendingSystem: string | null; onClose: () => void }) {
  const { me } = useMe(); const api = useApiChannels(networkId, actorOf(me)); const nav = useNavigate();
  const [step, setStep] = useState<1 | 2>(1); const [onApp, setOnApp] = useState(false); const [deleted, setDeleted] = useState(false);
  const [f, setF] = useState({ name: '', branch: '', displayName: '', phone: '' }); const [error, setError] = useState<string | null>(null);
  if (step === 1) return <Dialog title="Connect a WhatsApp Business API number" onClose={onClose}><div className="stack">
    <p className="step-of">Step 1 of 2 · Before you connect <Concept /></p>
    {!sendingSystem && <p className="alert alert-warning"><Icon name="alert" /><span><strong>This network has no sending system.</strong> Agents answer Business API chats in the sending system’s inbox, so the real product will ask for one first (decision 2). The concept lets you continue.</span></p>}
    <ul className="check-list">
      <li>You sign in with a Facebook account that can manage the business on Meta, or create one on the way.</li>
      <li>The number receives an SMS or a call for its verification code.</li>
      <li>The number is used only through 3Dolphins: not in the WhatsApp or WhatsApp Business app.</li>
      <li>3Dolphins creates and keeps the number’s 6-digit PIN for you.</li>
    </ul>
    <label className="check"><input type="checkbox" checked={onApp} onChange={(e) => setOnApp(e.target.checked)} />This number is on WhatsApp or WhatsApp Business today</label>
    {onApp && <><p className="hint hint-warn">Delete the WhatsApp account on that phone first (Settings, Account, Delete account). Its chats stay on the phone and do not move to 3Dolphins.</p>
      <label className="check"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} />The WhatsApp account on the phone is deleted</label></>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={onApp && !deleted} onClick={() => setStep(2)}>Continue with Facebook</button></div>
  </div></Dialog>;
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const finish = (e: React.FormEvent) => { e.preventDefault(); setError(null);
    try { const c = api.connect(f); nav(`/n/${networkId}/channels/${c.id}`); } catch (err) { setError(err instanceof ApiNumError ? err.message : 'Could not connect.'); } };
  return <Dialog title="Connect a WhatsApp Business API number" onClose={onClose}><form className="stack" onSubmit={finish}>
    <p className="step-of">Step 2 of 2 · Meta’s signup window <Concept /></p>
    <p className="hint">In the real flow Meta’s window opens here: business portfolio, WhatsApp Business Account, display name, number, code. These fields stand for what you enter there.</p>
    <div className="field"><label htmlFor="cn-name">Channel name in 3Dolphins</label><input id="cn-name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Shop line" required /></div>
    <div className="field"><label htmlFor="cn-branch">Branch (optional)</label><input id="cn-branch" value={f.branch} onChange={(e) => set('branch', e.target.value)} /></div>
    <div className="field"><label htmlFor="cn-display">Display name</label><input id="cn-display" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} required />
      <p className="hint">What customers see. Meta reviews it, so use the business’s real name.</p></div>
    <div className="field"><label htmlFor="cn-phone">Number</label><input id="cn-phone" type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+62 812 0000 0000" required /></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep(1)}><Icon name="back" />Back</button><button className="btn btn-primary">Simulate: finish Meta signup</button></div>
  </form></Dialog>;
}

// ---- Channel page -------------------------------------------------------------------------------------------------------

const STEPS: { label: string; done: (c: ApiChannel) => boolean }[] = [
  { label: 'Meta signup finished: business portfolio, WhatsApp Business Account, number verified', done: () => true },
  { label: 'Registered on the platform with a PIN 3Dolphins generated', done: (c) => c.state !== 'registering' },
  { label: 'Display name approved by Meta', done: (c) => ['connected', 'restricted'].includes(c.state) },
];

export function ChannelPage() {
  const { networkId, role, network } = useNet(); const { channelId = '' } = useParams(); const { me } = useMe();
  const api = useApiChannels(networkId, actorOf(me)); const cm = useCommerce(networkId);
  const { toast, node } = useToast(); const [renaming, setRenaming] = useState(false); const [confirm, setConfirm] = useState(false);
  const c = api.db.channels.find((x) => x.id === channelId);
  useTitle(c ? `${c.name} · ${network.name} · 3Dolphins` : '3Dolphins');
  if (!c) return <section className="page"><p>This channel is not in {network.name}.</p><Link className="btn btn-secondary" to={`/n/${networkId}/settings#s-api`}>Back to Settings</Link></section>;
  const admin = role === 'admin'; const ok = usable(c); const off = c.state === 'disconnected';
  const run = (fn: () => void, done: string) => { try { fn(); toast(done); } catch (e) { toast(e instanceof ApiNumError ? e.message : 'Something went wrong.'); } };
  const catalogs = cm.db.catalogs.filter((x) => x.status === 'active'); const chats = api.db.conversations.filter((x) => x.channelId === c.id).length;
  return <section className="page">
    <nav className="crumbs"><Link to={`/n/${networkId}/settings#s-api`}>Settings</Link><span aria-hidden="true"> / </span>{c.name}</nav>
    <header className="page-header">
      <div><h1 className="h1">{c.name}</h1><p className="muted row"><span className={CHANNEL_BADGE[c.state]}>{CHANNEL_STATE[c.state]}</span><span className="badge">WhatsApp Business API</span><Concept />
        <span className="mono">{c.phone}</span>{c.branch && <span>· {c.branch}</span>}</p></div>
      <div className="row">{ok && <Link className="btn btn-secondary" to={`/n/${networkId}/conversations?channel=api&ch=${c.id}`}><Icon name="chat" />Conversations{chats ? ` (${chats})` : ''}</Link>}
        {admin && !off && <button className="btn btn-secondary btn-danger" onClick={() => setConfirm(true)}>Disconnect</button>}</div>
    </header>
    {c.state === 'name_declined' && <p className="alert alert-warning"><Icon name="alert" />Meta declined the display name “{c.displayName}”. Customers see the number instead. Change the name and send it again.</p>}
    {c.state === 'restricted' && <p className="alert alert-danger"><Icon name="alert" /><strong>Meta restricted this number.</strong> It cannot send until Meta lifts it. Check the quality rating and the messages that were reported.</p>}
    {c.quality !== 'GREEN' && ok && <p className="alert alert-warning"><Icon name="alert" />Quality rating is {QUALITY_LABEL[c.quality].toLowerCase()}. If it stays low, Meta lowers the messaging limit or restricts the number.</p>}

    <div className="two-col">
      <section className="set-section" aria-labelledby="ch-steps"><header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="check" /></span><h2 id="ch-steps" className="h2">Setup</h2></header>
        <ol className="setup-steps">{STEPS.map((s) => <li key={s.label} className={s.done(c) ? 'done' : ''}><span className="setup-dot" aria-hidden="true">{s.done(c) && <Icon name="tick" size={12} />}</span>
          <span>{s.label}<span className="sr-only">{s.done(c) ? ' (done)' : ' (not yet)'}</span></span></li>)}</ol>
        <p className="hint set-intro">Connected {timeText(c.connectedAt)} by {c.connectedBy}.</p></section>
      <section className="set-section" aria-labelledby="ch-meta"><header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="plug" /></span><h2 id="ch-meta" className="h2">On Meta</h2></header>
        <div className="set-body">
          <Row label="Display name" hint={c.state === 'connected' || c.state === 'restricted' ? 'Approved' : c.state === 'name_declined' ? 'Declined' : 'In review'}>
            <span>{c.displayName}</span>{admin && !off && <button className="btn btn-secondary btn-sm" onClick={() => setRenaming(true)}>Change</button>}</Row>
          <Row label="WhatsApp Business Account" hint={`Business portfolio ${c.businessId} · ${c.businessVerified ? 'verified' : 'not verified'}`}><span className="mono">{c.wabaId}</span></Row>
          <Row label="Phone number ID"><span className="mono">{c.phoneNumberId}</span></Row>
          <Row label="Quality rating" hint="From Meta, based on how customers respond (blocks and reports)"><Quality q={c.quality} /></Row>
          <Row label="Messaging limit" hint={c.businessVerified ? 'Raised by business verification' : 'Business verification raises it'}>{TIER_LABEL[c.tier]}</Row>
          <Row label="Catalog" hint={ok ? 'Connected to the WhatsApp Business Account; products can be sent from this number' : 'Available once the number is registered'}>
            <Select aria-label="Catalog" disabled={!admin || !ok} value={c.catalogId || ''} placeholder="No catalog"
              onChange={(v) => run(() => api.linkCatalog(c.id, v || null), v ? `${catalogs.find((x) => x.id === v)?.name} connected.` : 'Catalog disconnected.')}
              options={[{ value: '', label: 'No catalog' }, ...catalogs.map((x) => ({ value: x.id, label: x.name }))]} /></Row>
          <Row label="Default for commerce" hint="Product messages and checkout use this number unless a branch has its own">
            {c.isDefault ? <span className="badge">Default</span> : admin && !off ? <button className="btn btn-secondary btn-sm" onClick={() => run(() => api.setDefault(c.id), 'Default channel changed.')}>Make default</button> : <span className="muted">No</span>}</Row>
        </div>
      </section>
    </div>

    {admin && !off && <section className="panel concept-panel" aria-labelledby="ch-sim">
      <div className="panel-head"><h2 id="ch-sim" className="h2">Meta’s side</h2><Concept /></div>
      <p className="hint">These buttons stand for what Meta does or sends by webhook in the real flow.</p>
      <div className="row wrap">
        {c.state === 'registering' && <button className="btn btn-secondary" onClick={() => run(() => api.registered(c.id), 'Number registered. Example chats added to its conversations.')}>Simulate: number registered</button>}
        {['name_review', 'name_declined'].includes(c.state) && <><button className="btn btn-secondary" onClick={() => run(() => api.reviewName(c.id, true), 'Display name approved.')}>Simulate: name approved</button>
          <button className="btn btn-secondary" onClick={() => run(() => api.reviewName(c.id, false), 'Display name declined.')}>Simulate: name declined</button></>}
        {!c.businessVerified && <button className="btn btn-secondary" onClick={() => run(() => api.verifyBusiness(c.id), 'Business verified.')}>Simulate: business verified</button>}
        {ok && (['GREEN', 'YELLOW', 'RED'] as Quality[]).filter((q) => q !== c.quality).map((q) =>
          <button key={q} className="btn btn-secondary" onClick={() => run(() => api.setQuality(c.id, q), `Quality rating: ${QUALITY_LABEL[q]}.`)}>Simulate: quality {QUALITY_LABEL[q].toLowerCase()}</button>)}
        {c.state === 'connected' && <button className="btn btn-secondary" onClick={() => run(() => api.restrict(c.id, true), 'Number restricted.')}>Simulate: Meta restricts</button>}
        {c.state === 'restricted' && <button className="btn btn-secondary" onClick={() => run(() => api.restrict(c.id, false), 'Restriction lifted.')}>Simulate: Meta lifts it</button>}
      </div>
    </section>}

    <section className="panel" aria-labelledby="ch-hist"><div className="panel-head"><h2 id="ch-hist" className="h2">History</h2></div>
      <ul className="fig-list">{c.history.map((h, i) => <li className="fig-row" key={i}><span className="fig-label">{h.text}<span className="sub">{timeText(h.at)}</span></span></li>)}</ul></section>

    {renaming && <RenameDialog current={c.displayName} onClose={() => setRenaming(false)} onSave={(v) => { api.renameDisplay(c.id, v); setRenaming(false); toast('Display name sent for review.'); }} />}
    {confirm && <Dialog title={`Disconnect ${c.name}?`} onClose={() => setConfirm(false)}>
      <p>3Dolphins stops sending and receiving on {c.phone}. The number stays in the business’s Meta account until it is deleted there.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirm(false)}>Cancel</button>
        <button className="btn btn-primary btn-danger" onClick={() => { api.disconnect(c.id); setConfirm(false); toast('Disconnected.'); }}>Disconnect</button></div></Dialog>}
    {node}
  </section>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="set-row"><span className="set-text"><span className="set-label">{label}</span>{hint && <span className="hint">{hint}</span>}</span><span className="set-control row">{children}</span></div>;
}

function RenameDialog({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(current); const [error, setError] = useState<string | null>(null);
  return <Dialog title="Change the display name" onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); try { onSave(v); } catch (err) { setError(err instanceof ApiNumError ? err.message : 'Could not save.'); } }}>
    <div className="field"><label htmlFor="dn">Display name</label><input id="dn" value={v} onChange={(e) => setV(e.target.value)} /><p className="hint">Meta reviews the new name again.</p></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary">Send for review</button></div></form></Dialog>;
}

// ---- Conversations on Business API channels ------------------------------------------------------------------------------

const stateOf = (c: ApiConversation, chan: ApiChannel | undefined, me: string) =>
  replyState({ kind: 'business_api', holder: c.holder, holderName: c.holderName, holdUntil: c.holdUntil, me, lastCustomerAt: c.lastCustomerAt, numberOk: !!chan && usable(chan), repliesOn: true, takeovers: true });

type Tab = 'all' | 'needs' | 'held' | 'template';
const TABS: [Tab, string][] = [['all', 'All'], ['needs', 'Needs reply'], ['held', 'Held by agents'], ['template', 'Template only']];

/** The Conversations page body when "Business API" is chosen: tabs, a channel filter, and one reply state per row. */
export function ApiConversationsList({ networkId }: { networkId: string }) {
  const { me } = useMe(); const who = actorOf(me); const api = useApiChannels(networkId, who); const nav = useNavigate();
  const [q, setQ] = useSearchParams(); const tab = (q.get('tab') as Tab) || 'all'; const only = q.get('ch') || '';
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n); };
  const chans = api.db.channels; const byId = new Map(chans.map((c) => [c.id, c]));
  const rows = api.db.conversations.filter((c) => !only || c.channelId === only).map((c) => ({ c, chan: byId.get(c.channelId), s: stateOf(c, byId.get(c.channelId), who) }));
  const inTab = (r: (typeof rows)[number], t: Tab) => t === 'all' || (t === 'needs' && !!r.c.waitingSince) || (t === 'held' && ['other', 'mine'].includes(r.s.key)) || (t === 'template' && r.s.key === 'template');
  const shown = rows.filter((r) => inTab(r, tab)).sort((a, b) => Date.parse(b.c.messages.at(-1)!.at) - Date.parse(a.c.messages.at(-1)!.at));
  if (!chans.some((c) => c.state !== 'disconnected')) return <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name="plug" size={20} /></span>
    <strong>No Business API number yet.</strong><p>An admin connects one in Settings, WhatsApp Business API.</p><Link className="btn btn-secondary" to={`/n/${networkId}/settings#s-api`}>Go to Settings</Link></div>;
  return <section className="panel panel-flush">
    <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
      <div className="seg" role="tablist" aria-label="Show">{TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={`seg-btn${tab === t ? ' is-on' : ''}`} onClick={() => set('tab', t === 'all' ? '' : t)}>
        {l} <span className="seg-count">{rows.filter((r) => inTab(r, t)).length}</span></button>)}</div>
      <Select variant="filter" label="Channel" aria-label="Channel" value={only} onChange={(v) => set('ch', v)} options={[{ value: '', label: 'All channels' }, ...chans.map((c) => ({ value: c.id, label: c.name }))]} />
      <span className="filter-count"><Concept /></span>
    </div>
    {!shown.length ? <div className="empty-state"><strong>{rows.length ? 'Nothing in this tab.' : 'No conversations yet.'}</strong>{!rows.length && <p>Register the number on its channel page to add example chats.</p>}</div> :
      <div className="table-wrap"><table className="table table-flat">
        <thead><tr><th>Customer</th><th>Channel</th><th>Reply state</th><th>Unanswered</th><th><span className="sr-only">Open</span></th></tr></thead>
        <tbody>{shown.map(({ c, chan, s }) => <tr key={c.id} className="row-click" onClick={() => nav(`/n/${networkId}/conversations/api/${c.id}`)}>
          <td><span className="who"><span className="avatar" aria-hidden="true"><Icon name="user" size={14} /></span><span>Customer …{c.customerLast4}<span className="sub">{clock(c.messages.at(-1)!.at)}</span></span></span></td>
          <td><span className="chan-chip"><Icon name="plug" size={12} />{chan?.name || 'Removed channel'}</span></td>
          <td><StatePill s={s} /></td>
          <td>{c.waitingSince ? <span className="badge badge-at_risk">{waited(c.waitingSince)}</span> : <span className="muted">No</span>}</td>
          <td><Link className="btn btn-primary btn-sm" to={`/n/${networkId}/conversations/api/${c.id}`} onClick={(e) => e.stopPropagation()}><Icon name="eye" />Open</Link></td></tr>)}</tbody></table></div>}
    <p className="note panel-note"><Icon name="alert" />Content is hidden in the list. Opening a chat is recorded in the Access log, as for members’ phones (not simulated here).</p>
  </section>;
}
const waited = (iso: string) => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d`; };

/** One Business API conversation: the reply state decides the header pill and the reply box (free text, template, or read-only). */
export function ApiConversationView() {
  const { networkId } = useNet(); const { convId = '' } = useParams(); const { me } = useMe(); const who = actorOf(me);
  const api = useApiChannels(networkId, who); const cm = useCommerce(networkId); const { toast, node } = useToast();
  const [text, setText] = useState(''); const [tpl, setTpl] = useState(''); const [picking, setPicking] = useState(false); const [error, setError] = useState<string | null>(null);
  const c = api.db.conversations.find((x) => x.id === convId); const chan = c && api.db.channels.find((x) => x.id === c.channelId);
  useTitle(c ? `Customer …${c.customerLast4} · 3Dolphins` : '3Dolphins');
  if (!c) return <section className="page"><p>This conversation is not here.</p><Link className="btn btn-secondary" to={`/n/${networkId}/conversations?channel=api`}>Back</Link></section>;
  const s = stateOf(c, chan, who);
  const run = (fn: () => void, done?: string) => { setError(null); try { fn(); if (done) toast(done); return true; } catch (e) { setError(e instanceof ApiNumError ? e.message : 'Not sent.'); return false; } };
  const products = chan?.catalogId ? cm.db.products.filter((p) => p.catalogId === chan.catalogId && !p.archived).slice(0, 8) : [];
  const windowEnds = new Date(Date.parse(c.lastCustomerAt) + 24 * 3600000).toISOString();
  return <section className="chat-page" aria-label={`Conversation with customer ${c.customerLast4}`}>
    <header className="chat-head">
      <Link className="chat-back" to={`/n/${networkId}/conversations?channel=api`} aria-label="Back to conversations"><Icon name="back" size={18} /></Link>
      <span className="chat-avatar" aria-hidden="true"><Icon name="user" size={18} /></span>
      <div className="chat-title"><h1>{c.customerName}</h1><p>…{c.customerLast4}<span aria-hidden="true">·</span><span className="chan-chip"><Icon name="plug" size={12} />{chan?.name}</span><Concept /></p></div>
      <div className="chat-status"><StatePill s={s} /></div>
    </header>
    <div className="chat-body">
      <section className="chat-main" aria-label="Messages">
        <ol className="chat-thread">{c.messages.map((m, i) => {
          if (m.kind === 'event') return <li key={m.id} className="chat-event"><Icon name="pause" size={14} />{clock(m.at)} · {m.text}</li>;
          const label = m.source === 'customer' ? 'Customer' : m.source === 'console' ? `Console · ${m.who}` : m.source === 'agent' ? (m.who || 'Agent') : 'Automation';
          const first = i === 0 || c.messages[i - 1].source !== m.source || c.messages[i - 1].who !== m.who;
          return <li key={m.id} className={`chat-msg ${m.source === 'customer' ? 'chat-customer' : 'chat-platform'}${first ? ' is-first' : ''}`}>
            {first && <span className="chat-label">{label}</span>}
            <div className="chat-bubble">{m.kind === 'product' ? <p className="api-product"><Icon name="tag" size={14} /><strong>{m.text}</strong><span className="sub">Product from the catalog</span></p>
              : m.kind === 'template' ? <p><span className="sub">Template</span><br />{m.text}</p> : <p>{m.text}</p>}
              <time className="chat-time" dateTime={m.at}>{clock(m.at)}{m.tick && <span className="tick"> · {m.tick === 'read' ? 'Read' : m.tick === 'delivered' ? 'Delivered' : m.tick === 'sent' ? 'Sent' : 'Failed'}</span>}</time></div></li>;
        })}</ol>
        <footer className="chat-foot">
          {s.composer === 'readonly' ? <p className="chat-locked"><Icon name="lock" size={14} />{s.reason}</p>
            : s.composer === 'template' ? <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); if (run(() => api.sendTemplate(c.id, tpl, who), 'Template sent.')) setTpl(''); }}>
              <p className="chat-locked"><Icon name="clock" size={14} />{s.reason}</p>
              <div className="row"><Select aria-label="Template" value={tpl} placeholder="Choose a template" onChange={setTpl} options={TEMPLATES.map((t) => ({ value: t, label: t }))} />
                <button className="btn btn-primary" disabled={!tpl}>Send template</button></div>
              {error && <p className="field-error" role="alert">{error}</p>}</form>
            : <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); if (run(() => api.reply(c.id, text, who))) setText(''); }}>
              <div className="chat-input">
                <textarea aria-label="Reply to the customer" placeholder="Write a reply…" value={text} rows={1} onChange={(e) => setText(e.target.value)} />
                <div className="chat-tools">
                  {chan?.catalogId && <button type="button" className="chat-tool" onClick={() => setPicking(true)}><Icon name="tag" size={16} /><span>Send product</span></button>}
                  <button className="chat-send" disabled={!text.trim()} aria-label="Send reply"><Icon name="send" size={16} /></button></div></div>
              {!chan?.catalogId && <p className="chat-hint">Connect a catalog to {chan?.name} to send products.</p>}
              {error && <p className="field-error" role="alert">{error}</p>}</form>}
        </footer>
      </section>
      <aside className="chat-info" aria-label="Details">
        <section><h2>Reply state</h2><p><StatePill s={s} /></p>{s.reason && <p className="sub">{s.reason}</p>}
          {c.holder === 'agent' && c.holdUntil && Date.parse(c.holdUntil) > Date.now() && <button className="btn btn-secondary btn-sm" onClick={() => run(() => api.release(c.id, who), 'Released.')}>Release</button>}</section>
        <dl className="chat-kv"><dt>Channel</dt><dd>{chan?.name} · Business API</dd><dt>Holder</dt><dd>{c.holder === 'agent' && c.holdUntil && Date.parse(c.holdUntil) > Date.now() ? `${c.holderName === who ? 'You' : c.holderName}, until ${clock(c.holdUntil)}` : 'Nobody'}</dd>
          <dt>Window</dt><dd>{Date.parse(windowEnds) > Date.now() ? `Closes ${timeText(windowEnds)}` : 'Closed'}</dd><dt>Unanswered</dt><dd>{c.waitingSince ? waited(c.waitingSince) : 'No'}</dd></dl>
        <section className="concept-panel api-sim"><h2>Simulate <Concept /></h2>
          <div className="stack">
            <button className="btn btn-secondary btn-sm" onClick={() => run(() => api.customerWrites(c.id, 'Hello, any update?'))}>Customer writes</button>
            <button className="btn btn-secondary btn-sm" onClick={() => run(() => api.otherAgentReplies(c.id, 'Budi'))}>Another agent (Budi) replies</button>
            <button className="btn btn-secondary btn-sm" onClick={() => run(() => api.windowCloses(c.id))}>24 hours pass</button></div></section>
      </aside>
    </div>
    {picking && <Dialog title="Send a product" onClose={() => setPicking(false)}><div className="stack">
      {!products.length ? <p>The catalog has no products yet.</p> : <ul className="fig-list">{products.map((p) => <li key={p.id} className="fig-row"><span className="fig-label">{p.title}<span className="sub">{p.sku}</span></span>
        <button className="btn btn-secondary btn-sm" onClick={() => { if (run(() => api.sendProduct(c.id, p.title, who), 'Product sent.')) setPicking(false); }}>Send</button></li>)}</ul>}
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setPicking(false)}>Close</button></div></div></Dialog>}
    {node}
  </section>;
}
