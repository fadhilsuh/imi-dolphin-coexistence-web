// WhatsApp Business API channels: the network's own numbers on the WhatsApp Business Platform only, connected by an admin with
// Meta's real (standard) Embedded Signup. Service: /api/console/networks/:id/channels (lib/coex/channels.js). Members stay
// Coexistence numbers on the Board; only channels can use catalogs (Meta does not support them on Coexistence numbers).
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from '../coex/common';
import { loadSdk, openSignup, type Launch } from '../owner/meta';
import { listMetaCatalogs, type MetaCatalog } from '../commerce/store';
import { WhatsAppMark } from '../components/WhatsAppMark';

export interface Channel {
  id: string; name: string; branch: string | null; state: 'connecting' | 'connected' | 'failed' | 'disconnected'; isDefault: boolean;
  number: string | null; verifiedName: string | null; nameStatus: string | null; quality: string | null; messagingLimit: string | null;
  wabaId: string | null; phoneNumberId: string | null; businessId: string | null; catalogAccess: boolean;
  /** CP-10: a number another partner also uses (joined with its existing PIN); 3Dolphins is one partner on it. */
  shared?: boolean;
  /** Its business's token is kept: as the default for commerce, the network's catalogs are made in that business on Meta. */
  catalogBusiness?: boolean; failedStep: string | null; failedReason: string | null;
  createdBy: string; createdAt: string; connectedAt: string | null; disconnectedAt: string | null; checkedAt: string | null;
}

export const STATE_LABEL: Record<Channel['state'], string> = { connecting: 'Not finished', connected: 'Connected', failed: 'Setup failed', disconnected: 'Disconnected' };
const STATE_BADGE: Record<Channel['state'], string> = { connecting: 'badge badge-syncing', connected: 'badge badge-connected', failed: 'badge badge-disconnected', disconnected: 'badge' };
const NAME_STATUS: Record<string, string> = { APPROVED: 'Approved', AVAILABLE_WITHOUT_REVIEW: 'Approved', PENDING_REVIEW: 'In review', DECLINED: 'Declined', EXPIRED: 'Expired', NONE: 'Not submitted', NON_EXISTS: 'Not submitted' };
const QUALITY: Record<string, string> = { GREEN: 'High', YELLOW: 'Medium', RED: 'Low', UNKNOWN: 'Not rated yet' };
const TIER: Record<string, string> = { TIER_50: '50 customers a day', TIER_250: '250 customers a day', TIER_1K: '1,000 customers a day', TIER_10K: '10,000 customers a day', TIER_100K: '100,000 customers a day', TIER_UNLIMITED: 'Unlimited' };
/** Steps of the service's standard onboarding, in words (failed_step). */
const STEP: Record<string, string> = {
  token_exchanged: 'Meta sign-in', assets_received: 'reading the WhatsApp account', su_assigned: 'giving 3Dolphins access', credit_shared: 'sharing the credit line',
  subscribed: 'subscribing to messages', registered: 'registering the number', callback_set: 'pointing the number’s messages to 3Dolphins',
  callback_on_account: 'pointing 3Dolphins’ messages to 3Dolphins', number_in_use: 'saving the number in 3Dolphins', failed: 'Meta signup',
};
/** Meta's window closed without a code: its own words when it reported an error (Embedded Signup v4 ERROR), else try again. */
const closedText = (reason?: string) => reason ? `Meta stopped the signup: ${reason} Press the button to try again.` : 'Meta’s window closed before the end. Press the button to try again.';
const Quality = ({ q }: { q: string | null }) => q ? <span className={`quality q-${q}`}><span className="dot" aria-hidden="true" />{QUALITY[q] || q}</span> : <span className="muted">Not read yet</span>;

// ---- Settings: WhatsApp Business API -----------------------------------------------------------------------------------

export function ApiChannelsSection({ networkId, admin, sendingSystem, sharedNumbers = false }: { networkId: string; admin: boolean; sendingSystem: string | null; sharedNumbers?: boolean }) {
  const { data, failed, reload } = useLoad<{ rows: Channel[] }>(`/api/console/networks/${networkId}/channels`);
  const [connecting, setConnecting] = useState(false);
  const live = (data?.rows || []).filter((c) => c.state !== 'disconnected'); const gone = (data?.rows.length || 0) - live.length;
  const connect = admin && <button className={`btn ${live.length ? 'btn-secondary btn-sm' : 'btn-primary'}`} onClick={() => setConnecting(true)}><Icon name="plus" />Connect number</button>;
  return <section id="s-api" className="set-section wa-section" aria-labelledby="s-api-t">
    <header className="set-head"><WhatsAppMark size={36} />
      <div className="set-head-text"><h2 id="s-api-t" className="h2">WhatsApp Business API</h2>
        <p className="hint">The network’s own numbers on the WhatsApp Business Platform, answered by agents. Only these numbers can use a catalog.</p></div>
      {live.length > 0 && connect && <div className="set-head-action">{connect}</div>}</header>
    {failed ? <div className="set-body"><LoadError view="the numbers" retry={reload} /></div> : !data ? <div className="set-body"><Loading /></div> : !live.length
      ? <div className="wa-empty"><WhatsAppMark size={48} variant="soft" />
        <strong>Connect a WhatsApp Business API number</strong>
        <p className="muted">A shop or customer-service line for the whole network: sell from catalogs, send product messages, and let agents answer together. Members’ own phones stay on Members.</p>
        {connect || <p className="hint">An admin connects it.</p>}</div>
      : <ul className="wa-list">{live.map((c) => <li key={c.id}>
        <Link className="wa-item" to={`/n/${networkId}/channels/${c.id}`}>
          <WhatsAppMark size={36} variant="soft" />
          <span className="wa-item-main"><span className="wa-item-name">{c.name}{c.isDefault && <span className="role-chip">Default for commerce</span>}{c.shared && <span className="role-chip">Shared</span>}</span>
            <span className="hint">{c.number ? <span className="mono">{c.number}</span> : 'Number not connected yet'}{c.verifiedName && ` · “${c.verifiedName}”`}{c.branch && ` · ${c.branch}`}</span></span>
          {c.state === 'connected' && <span className="wa-item-health"><Quality q={c.quality} /><span className="hint">{c.messagingLimit ? TIER[c.messagingLimit] || c.messagingLimit : ''}</span></span>}
          <span className={STATE_BADGE[c.state]}>{STATE_LABEL[c.state]}</span>
          <Icon name="chevron" size={16} />
        </Link></li>)}</ul>}
    {gone > 0 && <p className="note panel-note"><Icon name="history" />{gone === 1 ? '1 disconnected number' : `${gone} disconnected numbers`} kept in the history.</p>}
    {connecting && <ConnectDialog networkId={networkId} sendingSystem={sendingSystem} sharedNumbers={sharedNumbers} onClose={() => setConnecting(false)} onDone={reload} />}
  </section>;
}

/**
 * Connect (or finish connecting) a number. Step 1 prepares the attempt on the service (the PIN is generated there and never comes
 * here); step 2's button opens Meta's window from the press itself (browsers block a window opened later), then hands Meta's code
 * to POST /api/complete, which registers the number.
 *
 * CP-10, "Another partner already uses this number" (only when the service has it on, `sharedNumbers`): 3Dolphins joins a number
 * another partner keeps using. The admin types the number's existing two-step PIN (registering with it keeps it; it goes to the
 * service once and never comes back). Messages only: a catalog would be connected to the other partner's number too.
 */
export function ConnectDialog({ networkId, sendingSystem, sharedNumbers = false, channel, onClose, onDone }: { networkId: string; sendingSystem: string | null; sharedNumbers?: boolean; channel?: Channel; onClose: () => void; onDone?: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', branch: '' }); const [onApp, setOnApp] = useState(false); const [deleted, setDeleted] = useState(false);
  const [shared, setShared] = useState(!!channel?.shared); const [pin, setPin] = useState('');
  const canShare = sharedNumbers && !channel; // chosen when the number is added; finishing it later keeps the choice
  const pinOk = /^\d{6}$/.test(pin);
  // "Messages and catalog" (the default) or "Messages only": two Embedded Signup configs on the service, both always offered.
  const [plan, setPlan] = useState<'catalog' | 'messages'>(channel && !channel.catalogAccess ? 'messages' : 'catalog');
  const [prepared, setPrepared] = useState<{ channel: Channel; launch: Launch } | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (prepared) loadSdk(prepared.launch).catch(() => {}); }, [prepared]);
  const prepare = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    const catalog = !shared && plan === 'catalog';
    const join = shared ? { shared: true, pin } : {};
    try { setPrepared(await api<{ channel: Channel; launch: Launch }>('POST', `/api/console/networks/${networkId}/channels/launch`, channel ? { channelId: channel.id, catalog, ...join } : { ...f, catalog, ...join })); setPin(''); onDone?.(); }
    catch (err) { setError((err as ApiError).message || 'Could not start. Try again.'); } finally { setBusy(false); }
  };
  const signup = async () => {
    if (!prepared) return; setError(null); setBusy(true);
    const outcome = await openSignup(prepared.launch);
    if (outcome.kind === 'blocked') { setBusy(false); return setError('The browser blocked Meta’s window. Allow pop-ups for this site, then press the button again.'); }
    if (outcome.kind === 'closed') { setBusy(false); return setError(closedText(outcome.reason)); }
    try {
      await api('POST', '/api/complete', { sessionId: prepared.launch.sessionId, code: outcome.code, waba_id: outcome.wabaId, phone_number_id: outcome.phoneNumberId, business_id: outcome.businessId, flow_event: outcome.event, catalog_ids: outcome.catalogIds,
        ...(outcome.messagingAccountId ? { messaging_account_id: outcome.messagingAccountId } : {}) });
    } catch { /* the channel page shows where it stopped */ }
    onDone?.(); nav(`/n/${networkId}/channels/${prepared.channel.id}`);
  };
  const title = channel ? `Finish connecting ${channel.name}` : 'Connect a Business API number';

  if (prepared) return <Dialog title={title} onClose={onClose}><div className="cn">
    {!channel && <p className="step-of">Step 2 of 2</p>}
    {prepared.channel.shared ? <ol className="cn-steps">
      <li>Sign in with Facebook as an admin of the business that owns the number.</li>
      <li>Choose its existing WhatsApp Business Account and the existing number. Don’t create new ones.</li>
    </ol> : <ol className="cn-steps">
      <li>Sign in with Facebook and choose the business.</li>
      <li>Pick or create the WhatsApp Business Account and set the display name.</li>
      <li>Add the number and enter the code Meta sends to it.</li>
      {prepared.channel.catalogAccess && <li>When Meta asks for catalogs, pick the one this number sells from. It is connected to the number for you.</li>}
    </ol>}
    <p className="hint">{prepared.channel.shared ? 'The other partner keeps its messages. ' : ''}Keep this tab open. 3Dolphins finishes the setup when Meta’s window closes.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="cn-foot"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={signup} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Connecting…' : 'Continue with Facebook'}</button></div>
  </div></Dialog>;

  // A plain function, not a component: a component defined here would remount on every render and lose focus.
  const option = ({ value, icon, name, text }: { value: 'catalog' | 'messages'; icon: 'cart' | 'chat'; name: string; text: string }) =>
    <button key={value} type="button" role="radio" aria-checked={plan === value} className={`cn-option${plan === value ? ' is-on' : ''}`} onClick={() => setPlan(value)}>
      <span className="cn-option-icon"><Icon name={icon} size={18} /></span>
      <span className="cn-option-text"><b>{name}</b><span>{text}</span></span>
      <span className="cn-radio" aria-hidden="true" />
    </button>;

  return <Dialog title={title} onClose={onClose}><form className="cn" onSubmit={prepare}>
    {!channel && <p className="step-of">Step 1 of 2</p>}
    {!sendingSystem && <p className="cn-note"><Icon name="alert" size={16} /><span>No sending system yet, so only the console can reply to these chats.</span></p>}
    {!channel && <div className="cn-fields">
      <div className="field"><label htmlFor="cn-name">Channel name</label><input id="cn-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Shop line" maxLength={60} required /></div>
      <div className="field"><label htmlFor="cn-branch">Branch <span className="muted">(optional)</span></label><input id="cn-branch" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} placeholder="Jakarta" maxLength={80} /></div>
    </div>}
    {canShare && <label className="cn-check"><input type="checkbox" checked={shared} disabled={!!channel} onChange={(e) => setShared(e.target.checked)} /><span>Another partner already uses this number</span></label>}
    {shared && <div className="cn-sub">
        <p className="hint">3Dolphins joins as a second partner on the WhatsApp Business Platform. The other partner keeps the number and its messages, and the business decides on Meta which conversations each partner answers. Messages only: a catalog stays with the number’s owner.</p>
        <div className="field"><label htmlFor="cn-pin">Two-step verification PIN</label>
          <input id="cn-pin" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} aria-describedby="cn-pin-hint" required />
          <p id="cn-pin-hint" className="hint">The number’s 6 digits, from its owner. Registering with it keeps it unchanged. 3Dolphins keeps it sealed and never shows it again.</p></div>
      </div>}
    {!shared && <>
      <div className="field"><span id="cn-use">Use this number for</span>
        <div className="cn-options" role="radiogroup" aria-labelledby="cn-use">
          {option({ value: 'catalog', icon: 'cart', name: 'Messages and catalog', text: 'Sell from a catalog and send product messages.' })}
          {option({ value: 'messages', icon: 'chat', name: 'Messages only', text: 'Send and receive messages.' })}
        </div></div>
      <label className="cn-check"><input type="checkbox" checked={onApp} onChange={(e) => setOnApp(e.target.checked)} /><span>This number is on WhatsApp today</span></label>
      {onApp && <div className="cn-sub">
        <p className="hint">Delete the WhatsApp account on that phone first (Settings › Account › Delete account). Its chats stay on the phone.</p>
        <label className="cn-check"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} /><span>I deleted it</span></label></div>}
    </>}
    <p className="hint">{shared ? 'Next, Meta’s window opens. You’ll need a Facebook account that is an admin of the business that owns the number.' : 'Next, Meta’s window opens. You’ll need a Facebook account for the business and the phone, for a code by SMS or call.'}</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="cn-foot"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy || (shared ? !pinOk : onApp && !deleted)} aria-busy={busy || undefined}>Continue</button></div>
  </form></Dialog>;
}

/**
 * "Allow catalogs" on a connected number: the service prepares a Meta window for the same number with the "Messages and catalog"
 * config; its business's token is kept when the admin picks the same WhatsApp account. The number stays connected meanwhile.
 */
function AllowCatalogsDialog({ networkId, channel, onClose, onDone }: { networkId: string; channel: Channel; onClose: () => void; onDone: () => void }) {
  const [launch, setLaunch] = useState<Launch | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api<{ launch: Launch }>('POST', `/api/console/networks/${networkId}/channels/${channel.id}/catalog-access`)
      .then((r) => { if (!live) return; setLaunch(r.launch); loadSdk(r.launch).catch(() => {}); })
      .catch((e) => { if (live) setError((e as ApiError).message || 'Could not start. Try again.'); });
    return () => { live = false; };
  }, [networkId, channel.id]);
  const go = async () => {
    if (!launch) return; setError(null); setBusy(true);
    const outcome = await openSignup(launch);
    if (outcome.kind === 'blocked') { setBusy(false); return setError('The browser blocked Meta’s window. Allow pop-ups for this site, then press the button again.'); }
    if (outcome.kind === 'closed') { setBusy(false); return setError(closedText(outcome.reason)); }
    try {
      await api('POST', '/api/complete', { sessionId: launch.sessionId, code: outcome.code, waba_id: outcome.wabaId, phone_number_id: outcome.phoneNumberId, business_id: outcome.businessId, flow_event: outcome.event, catalog_ids: outcome.catalogIds });
    } catch { /* the number's page says whether catalogs were allowed */ }
    onDone();
  };
  return <Dialog title={`Allow catalogs for ${channel.name}`} onClose={onClose}><div className="cn">
    <p>New catalogs are then created in this number’s business portfolio on Meta, and products are sent from there.</p>
    <ol className="cn-steps">
      <li>Sign in with Facebook and choose the business that owns {channel.number || 'this number'}.</li>
      <li>Pick the same WhatsApp Business Account and number.</li>
      <li>When Meta asks for catalogs, pick the one this number sells from. It is connected to the number for you.</li>
    </ol>
    <p className="hint">The number stays connected. Messages are not interrupted.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="cn-foot"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={go} disabled={busy || !launch} aria-busy={busy || undefined}>{busy ? 'Connecting…' : 'Continue with Facebook'}</button></div>
  </div></Dialog>;
}

// ---- Channel page -----------------------------------------------------------------------------------------------------

export function ChannelPage() {
  const { networkId, role, network } = useNet(); const { channelId = '' } = useParams();
  const path = `/api/console/networks/${networkId}/channels/${channelId}`;
  const { data: c, failed, reload, setData } = useLoad<Channel>(`${path}?refresh=1`);
  const settings = useLoad<{ sendingSystem: string | null; sharedNumbers?: boolean }>(`/api/console/networks/${networkId}/settings`);
  const { toast, node } = useToast(); const [dialog, setDialog] = useState<'connect' | 'rename' | 'branch' | 'disconnect' | 'catalogs' | null>(null);
  useTitle(c ? `${c.name} · ${network.name} · 3Dolphins` : '3Dolphins');
  if (failed) return <LoadError view="the number" retry={reload} />;
  if (!c) return <Loading />;
  const admin = role === 'admin'; const off = c.state === 'disconnected';
  const patch = async (body: Partial<{ name: string; branch: string; isDefault: boolean }>, done: string) => {
    try { setData(await api<Channel>('PATCH', path, body)); toast(done); setDialog(null); } catch (e) { toast((e as ApiError).message || 'Not saved.'); }
  };
  const disconnect = async () => { try { setData(await api<Channel>('POST', `${path}/disconnect`)); toast('Disconnected.'); } catch (e) { toast((e as ApiError).message || 'Not disconnected.'); } setDialog(null); };
  return <section className="page">
    <nav className="crumbs"><Link to={`/n/${networkId}/settings#s-api`}>Settings</Link><span aria-hidden="true"> / </span>{c.name}</nav>
    <header className="page-header">
      <div className="wa-page-title"><WhatsAppMark size={44} /><div><h1 className="h1">{c.name}</h1><p className="muted row"><span className={STATE_BADGE[c.state]}>{STATE_LABEL[c.state]}</span><span className="badge">WhatsApp Business API</span>{c.shared && <span className="badge" title="Another partner also uses this number. The business decides on Meta which conversations 3Dolphins answers.">Shared with another partner</span>}
        {c.number && <span className="mono">{c.number}</span>}{c.branch && <span>· {c.branch}</span>}</p></div></div>
      {admin && !off && <div className="row">
        {c.state !== 'connected' && <button className="btn btn-primary" onClick={() => setDialog('connect')}>{c.state === 'failed' ? 'Try again' : 'Continue connecting'}</button>}
        <button className="btn btn-secondary btn-danger" onClick={() => setDialog('disconnect')}>Disconnect</button></div>}
    </header>
    {c.state === 'connecting' && <p className="alert alert-info"><Icon name="clock" />Connecting is not finished: Meta’s window was closed, or the page was left before the end.</p>}
    {c.state === 'failed' && <p className="alert alert-danger"><Icon name="alert" /><span><strong>Connecting stopped at {STEP[c.failedStep || ''] || c.failedStep}.</strong>{c.failedReason && <> {c.failedStep === 'number_in_use' ? c.failedReason : `Meta said: ${c.failedReason}`}</>}</span></p>}
    {c.state === 'connected' && c.nameStatus === 'DECLINED' && <p className="alert alert-warning"><Icon name="alert" />Meta declined the display name “{c.verifiedName}”. Customers see the number instead. Change it in WhatsApp Manager.</p>}
    {c.state === 'connected' && (c.quality === 'YELLOW' || c.quality === 'RED') && <p className="alert alert-warning"><Icon name="alert" />Quality rating is {QUALITY[c.quality].toLowerCase()}. If it stays low, Meta lowers the messaging limit or restricts the number.</p>}

    <div className="two-col">
      <section className="set-section" aria-labelledby="ch-meta"><header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="plug" /></span><h2 id="ch-meta" className="h2">On Meta</h2>
        {c.phoneNumberId && !off && <div className="set-head-action"><button className="btn btn-secondary btn-sm" onClick={async () => { try { setData(await api<Channel>('GET', `${path}?refresh=1`)); toast('Read from Meta.'); } catch { toast('Meta did not answer. Try again.'); } }}><Icon name="refresh" />Refresh</button></div>}</header>
        <div className="set-body">
          <Row label="Display name" hint={c.nameStatus ? `Review: ${NAME_STATUS[c.nameStatus] || c.nameStatus}` : undefined}>{c.verifiedName || <span className="muted">Not read yet</span>}</Row>
          <Row label="Number">{c.number ? <span className="mono">{c.number}</span> : <span className="muted">None yet</span>}</Row>
          <Row label="Quality rating" hint="From Meta, based on how customers respond (blocks and reports)"><Quality q={c.quality} /></Row>
          <Row label="Messaging limit" hint="Business verification in Meta raises it">{c.messagingLimit ? TIER[c.messagingLimit] || c.messagingLimit : <span className="muted">Not read yet</span>}</Row>
          <Row label="WhatsApp Business Account"><span className="mono">{c.wabaId || 'None yet'}</span></Row>
          <Row label="Phone number ID"><span className="mono">{c.phoneNumberId || 'None yet'}</span></Row>
          <Row label="Business portfolio"><span className="mono">{c.businessId || 'None yet'}</span></Row>
          <p className="hint set-intro">{c.checkedAt ? `Read from Meta ${timeText(c.checkedAt)}.` : 'Not read from Meta yet.'}</p>
        </div>
      </section>
      <section className="set-section" aria-labelledby="ch-3d"><header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="gear" /></span><h2 id="ch-3d" className="h2">In 3Dolphins</h2></header>
        <div className="set-body">
          <Row label="Name">{c.name}{admin && !off && <button className="btn btn-secondary btn-sm" onClick={() => setDialog('rename')}>Change</button>}</Row>
          <Row label="Branch">{c.branch || <span className="muted">None</span>}{admin && !off && <button className="btn btn-secondary btn-sm" onClick={() => setDialog('branch')}>Change</button>}</Row>
          <Row label="Default for commerce" hint="Product messages and checkout use this number unless a branch has its own">
            {c.isDefault ? <span className="badge">Default</span> : admin && c.state === 'connected' ? <button className="btn btn-secondary btn-sm" onClick={() => patch({ isDefault: true }, 'Default number changed.')}>Make default</button> : <span className="muted">No</span>}</Row>
          <Row label="Used for" hint={c.catalogAccess ? 'This number can sell from a catalog and send product messages.' : 'This number sends and receives messages only.'}>
            {c.catalogAccess ? 'Messages and catalog' : 'Messages only'}</Row>
          {c.state === 'connected' && <Row label="Catalogs on Meta" hint={c.catalogBusiness
            ? (c.isDefault ? 'New catalogs are created in this number’s business portfolio.' : 'Made the default for commerce, new catalogs are created in this number’s business portfolio.')
            : 'Allow catalogs so new catalogs are created in this number’s business portfolio, not in 3Dolphins’.'}>
            {c.catalogBusiness ? <span className="badge badge-connected">In its business</span>
              : admin ? <button className="btn btn-secondary btn-sm" onClick={() => setDialog('catalogs')}>Allow catalogs</button> : <span className="muted">Not allowed</span>}</Row>}
          <Row label="Connected">{c.connectedAt ? `${timeText(c.connectedAt)} by ${c.createdBy}` : <span className="muted">Not yet</span>}</Row>
          {off && <Row label="Disconnected">{c.disconnectedAt ? timeText(c.disconnectedAt) : ''}</Row>}
        </div>
      </section>
    </div>
    {!off && <ChannelCatalogSection path={path} networkId={networkId} admin={admin} connected={c.state === 'connected'} wabaId={c.wabaId} toast={toast} />}

    {dialog === 'catalogs' && <AllowCatalogsDialog networkId={networkId} channel={c} onClose={() => setDialog(null)} onDone={async () => {
      setDialog(null);
      try { const fresh = await api<Channel>('GET', `${path}?refresh=1`); setData(fresh);
        toast(fresh.catalogBusiness ? 'Catalogs allowed. New catalogs are created in this number’s business.' : 'Meta did not give catalog access. Choose the same WhatsApp account and allow catalogs.'); }
      catch { reload(); } }} />}
    {dialog === 'connect' && <ConnectDialog networkId={networkId} sendingSystem={settings.data?.sendingSystem ?? null} sharedNumbers={!!settings.data?.sharedNumbers} channel={c} onClose={() => setDialog(null)} onDone={reload} />}
    {(dialog === 'rename' || dialog === 'branch') && <TextDialog title={dialog === 'rename' ? 'Rename the channel' : 'Change the branch'} label={dialog === 'rename' ? 'Name' : 'Branch'}
      current={(dialog === 'rename' ? c.name : c.branch) || ''} required={dialog === 'rename'} onClose={() => setDialog(null)}
      onSave={(v) => patch(dialog === 'rename' ? { name: v } : { branch: v }, 'Saved.')} />}
    {dialog === 'disconnect' && <Dialog title={`Disconnect ${c.name}?`} onClose={() => setDialog(null)}>
      <p>3Dolphins stops using {c.number || 'this number'}. The number stays in the business’s Meta account until it is deleted there, in WhatsApp Manager.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary btn-danger" onClick={disconnect}>Disconnect</button></div></Dialog>}
    {node}
  </section>;
}

// ---- The number's catalog on Meta ------------------------------------------------------------------------------------------

interface LinkedCatalog { catalog: { id: string; name: string | null } | null; wabaId: string }

/**
 * The catalog Meta has connected to the number's WhatsApp Business Account: product messages and Share products in chats use it.
 * Admins connect, change or remove it here (GET/PUT/DELETE …/channels/:id/catalog), instead of in WhatsApp Manager.
 */
export function ChannelCatalogSection({ path, networkId, admin, connected, wabaId, toast }: { path: string; networkId: string; admin: boolean; connected: boolean; wabaId: string | null; toast: (t: string) => void }) {
  const { data, failed, reload, setData } = useLoad<LinkedCatalog>(connected ? `${path}/catalog` : null);
  const [dialog, setDialog] = useState<'pick' | 'remove' | null>(null);
  const [busy, setBusy] = useState(false);
  const linked = data?.catalog || null;
  const remove = async () => {
    setBusy(true);
    try { setData(await api<LinkedCatalog>('DELETE', `${path}/catalog`)); toast('Catalog removed from the number.'); setDialog(null); }
    catch (e) { toast((e as ApiError).message || 'Not removed.'); } finally { setBusy(false); }
  };
  return <section className="set-section" aria-labelledby="ch-cat">
    <header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="cart" /></span>
      <div className="set-head-text"><h2 id="ch-cat" className="h2">Catalog</h2>
        <p className="hint">Products sent from this number’s chats come from this catalog on Meta.</p></div>
      {admin && connected && data && <div className="set-head-action"><button className={`btn ${linked ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}`} onClick={() => setDialog('pick')}>{linked ? 'Change' : 'Connect catalog'}</button></div>}</header>
    <div className="set-body">
      {!connected ? <p className="muted">Connect the number first, then a catalog can be connected to it.</p>
        : failed ? <LoadError view="the catalog" retry={reload} />
        : !data ? <Loading />
        : linked ? <Row label={linked.name || 'Catalog'} hint="Connected on Meta"><span className="mono">{linked.id}</span>{admin && <button className="btn btn-secondary btn-sm" onClick={() => setDialog('remove')}>Remove</button>}</Row>
        : <p className="muted">No catalog is connected, so products can’t be sent from this number yet.{!admin && ' An admin connects one.'}</p>}
      {connected && wabaId && <p className="hint set-intro">Meta allows one catalog per WhatsApp Business Account: every number in account <span className="mono">{wabaId}</span> uses it.</p>}
    </div>
    {dialog === 'pick' && <PickCatalogDialog networkId={networkId} current={linked?.id || null} onClose={() => setDialog(null)}
      onSave={async (catalogId) => {
        // A refusal can leave the account without a catalog (catalog_lost: the old one could not be put back): read it again, so the
        // page never shows a catalog Meta no longer has connected.
        try { const out = await api<LinkedCatalog>('PUT', `${path}/catalog`, { catalogId }); setData(out); toast(`${out.catalog?.name || 'The catalog'} is connected.`); setDialog(null); }
        catch (e) { reload(); throw e; } }} />}
    {dialog === 'remove' && linked && <Dialog title={`Remove ${linked.name || 'the catalog'}?`} onClose={() => setDialog(null)}>
      <p>Numbers in this WhatsApp account stop sending products from it. The catalog and its products stay on Meta.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
        <button className="btn btn-primary btn-danger" onClick={remove} disabled={busy} aria-busy={busy || undefined}>Remove</button></div></Dialog>}
  </section>;
}

function PickCatalogDialog({ networkId, current, onClose, onSave }: { networkId: string; current: string | null; onClose: () => void; onSave: (catalogId: string) => Promise<void> }) {
  const [rows, setRows] = useState<MetaCatalog[] | null>(null); const [loadError, setLoadError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(current); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listMetaCatalogs(networkId).then((r) => { if (live) setRows(r.rows); }).catch((e) => { if (live) setLoadError((e as ApiError).message || 'Couldn’t read the catalogs from Meta.'); });
    return () => { live = false; };
  }, [networkId]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!pick) return; setError(null); setBusy(true);
    try { await onSave(pick); } catch (err) { setError((err as ApiError).message || 'Not connected. Try again.'); setBusy(false); }
  };
  return <Dialog title={current ? 'Change the catalog' : 'Connect a catalog'} onClose={onClose}><form className="cn" onSubmit={save}>
    {loadError ? <p className="field-error" role="alert">{loadError}</p>
      : !rows ? <Loading />
      : !rows.length ? <p className="muted">There are no catalogs on Meta yet. <Link to={`/n/${networkId}/commerce/catalogs`}>Create one in Catalogs</Link>, then connect it here.</p>
      : <div className="cn-options" role="radiogroup" aria-label="Catalog">{rows.map((c) => {
        // In 3Dolphins' business (made there for this network): Meta does not connect it to the number's WhatsApp account
        const off = !!c.hosted && c.id !== current;
        return <button key={c.id} type="button" role="radio" aria-checked={pick === c.id} disabled={off} className={`cn-option${pick === c.id ? ' is-on' : ''}`} onClick={() => setPick(c.id)}>
          <span className="cn-option-icon"><Icon name="grid" size={18} /></span>
          <span className="cn-option-text"><b>{c.name}</b><span>{c.productCount === 1 ? '1 product' : `${c.productCount.toLocaleString('en-US')} products`}{c.sharedBy && ` · shared by ${c.sharedBy}`}{c.id === current && ' · connected now'}</span>
            {off && <span>In 3Dolphins’ business: Meta doesn’t connect it to this number’s WhatsApp account</span>}</span>
          <span className="cn-radio" aria-hidden="true" />
        </button>; })}</div>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="cn-foot"><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" disabled={busy || !pick || pick === current} aria-busy={busy || undefined}>{busy ? 'Connecting…' : 'Connect'}</button></div>
  </form></Dialog>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="set-row"><span className="set-text"><span className="set-label">{label}</span>{hint && <span className="hint">{hint}</span>}</span><span className="set-control row">{children}</span></div>;
}

function TextDialog({ title, label, current, required, onClose, onSave }: { title: string; label: string; current: string; required: boolean; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(current);
  return <Dialog title={title} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
    <div className="field"><label htmlFor="td">{label}</label><input id="td" value={v} onChange={(e) => setV(e.target.value)} required={required} maxLength={80} /></div>
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div></form></Dialog>;
}
