// WhatsApp Business API channels: the network's own numbers on the WhatsApp Business Platform only, connected by an admin with
// Meta's real (standard) Embedded Signup. Service: /api/console/networks/:id/channels (lib/coex/channels.js). Members stay
// Coexistence numbers on the Board; only channels can use catalogs (Meta does not support them on Coexistence numbers).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from '../coex/common';
import { loadSdk, openSignup, type Launch } from '../owner/meta';
import { WhatsAppMark } from '../components/WhatsAppMark';

export interface Channel {
  id: string; name: string; branch: string | null; state: 'connecting' | 'connected' | 'failed' | 'disconnected'; isDefault: boolean;
  number: string | null; verifiedName: string | null; nameStatus: string | null; quality: string | null; messagingLimit: string | null;
  wabaId: string | null; phoneNumberId: string | null; businessId: string | null; catalogAccess: boolean; failedStep: string | null; failedReason: string | null;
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
  subscribed: 'subscribing to messages', registered: 'registering the number', callback_set: 'pointing the number’s messages to 3Dolphins', failed: 'Meta signup',
};
const Quality = ({ q }: { q: string | null }) => q ? <span className={`quality q-${q}`}><span className="dot" aria-hidden="true" />{QUALITY[q] || q}</span> : <span className="muted">Not read yet</span>;

// ---- Settings: WhatsApp Business API -----------------------------------------------------------------------------------

export function ApiChannelsSection({ networkId, admin, sendingSystem }: { networkId: string; admin: boolean; sendingSystem: string | null }) {
  const { data, failed, reload } = useLoad<{ rows: Channel[]; catalogOption?: boolean }>(`/api/console/networks/${networkId}/channels`);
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
          <span className="wa-item-main"><span className="wa-item-name">{c.name}{c.isDefault && <span className="role-chip">Default for commerce</span>}</span>
            <span className="hint">{c.number ? <span className="mono">{c.number}</span> : 'Number not connected yet'}{c.verifiedName && ` · “${c.verifiedName}”`}{c.branch && ` · ${c.branch}`}</span></span>
          {c.state === 'connected' && <span className="wa-item-health"><Quality q={c.quality} /><span className="hint">{c.messagingLimit ? TIER[c.messagingLimit] || c.messagingLimit : ''}</span></span>}
          <span className={STATE_BADGE[c.state]}>{STATE_LABEL[c.state]}</span>
          <Icon name="chevron" size={16} />
        </Link></li>)}</ul>}
    {gone > 0 && <p className="note panel-note"><Icon name="history" />{gone === 1 ? '1 disconnected number' : `${gone} disconnected numbers`} kept in the history.</p>}
    {connecting && <ConnectDialog networkId={networkId} sendingSystem={sendingSystem} catalogOption={!!data?.catalogOption} onClose={() => setConnecting(false)} onDone={reload} />}
  </section>;
}

/**
 * Connect (or finish connecting) a number. Step 1 prepares the attempt on the service (the PIN is generated there and never comes
 * here); step 2's button opens Meta's window from the press itself (browsers block a window opened later), then hands Meta's code
 * to POST /api/complete, which registers the number.
 */
export function ConnectDialog({ networkId, sendingSystem, catalogOption, channel, onClose, onDone }: { networkId: string; sendingSystem: string | null; catalogOption: boolean; channel?: Channel; onClose: () => void; onDone?: () => void }) {
  const nav = useNavigate();
  const withCatalog = useRef(false); // which of the two connect buttons submitted the form
  const [f, setF] = useState({ name: '', branch: '' }); const [onApp, setOnApp] = useState(false); const [deleted, setDeleted] = useState(false);
  const [prepared, setPrepared] = useState<{ channel: Channel; launch: Launch } | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (prepared) loadSdk(prepared.launch).catch(() => {}); }, [prepared]);
  const prepare = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    const catalog = withCatalog.current;
    try { setPrepared(await api<{ channel: Channel; launch: Launch }>('POST', `/api/console/networks/${networkId}/channels/launch`, channel ? { channelId: channel.id, catalog } : { ...f, catalog })); onDone?.(); }
    catch (err) { setError((err as ApiError).message || 'Could not start. Try again.'); } finally { setBusy(false); }
  };
  const signup = async () => {
    if (!prepared) return; setError(null); setBusy(true);
    const outcome = await openSignup(prepared.launch);
    if (outcome.kind === 'blocked') { setBusy(false); return setError('The browser blocked Meta’s window. Allow pop-ups for this site, then press the button again.'); }
    if (outcome.kind === 'closed') { setBusy(false); return setError('Meta’s window closed before the end. Press the button to try again.'); }
    try {
      await api('POST', '/api/complete', { sessionId: prepared.launch.sessionId, code: outcome.code, waba_id: outcome.wabaId, phone_number_id: outcome.phoneNumberId, business_id: outcome.businessId, flow_event: outcome.event });
    } catch { /* the channel page shows where it stopped */ }
    onDone?.(); nav(`/n/${networkId}/channels/${prepared.channel.id}`);
  };
  const title = channel ? `Finish connecting ${channel.name}` : 'Connect a WhatsApp Business API number';
  if (prepared) return <Dialog title={title} onClose={onClose}><div className="stack">
    <p className="step-of">{channel ? 'Meta’s signup' : 'Step 2 of 2 · Meta’s signup'}</p>
    <p>Meta’s window opens next. In it you choose the business portfolio, create or pick the WhatsApp Business Account, enter the display name customers will see, add the number and type the code Meta sends to it.</p>
    <p className="hint">{prepared.channel.catalogAccess ? 'Meta also asks the business to let 3Dolphins manage its catalogs. Allow it, so this number can sell from a catalog.' : 'Without catalog permission: this number sends and receives messages only.'}</p>
    <p className="hint">When it closes, 3Dolphins registers the number with its PIN and points its messages here. Keep this tab open until the number’s page shows.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={signup} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Connecting…' : 'Continue with Facebook'}</button></div>
  </div></Dialog>;
  return <Dialog title={title} onClose={onClose}><form className="stack" onSubmit={prepare}>
    {!channel && <p className="step-of">Step 1 of 2 · Before you connect</p>}
    {!sendingSystem && <p className="alert alert-warning"><Icon name="alert" /><span><strong>This network has no sending system.</strong> Agents answer Business API chats in the sending system’s inbox; until one is set, only the console can reply.</span></p>}
    <ul className="check-list">
      <li>You sign in with a Facebook account that can manage the business on Meta, or create one on the way.</li>
      <li>The number receives an SMS or a call for its verification code.</li>
      <li>The number is used only through 3Dolphins, not in the WhatsApp or WhatsApp Business app.</li>
      <li>3Dolphins creates and keeps the number’s 6-digit PIN.</li>
    </ul>
    <label className="check"><input type="checkbox" checked={onApp} onChange={(e) => setOnApp(e.target.checked)} />This number is on WhatsApp or WhatsApp Business today</label>
    {onApp && <><p className="hint hint-warn">Delete the WhatsApp account on that phone first (Settings, Account, Delete account). Its chats stay on the phone and do not move to 3Dolphins.</p>
      <label className="check"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} />The WhatsApp account on the phone is deleted</label></>}
    {!channel && <>
      <div className="field"><label htmlFor="cn-name">Channel name in 3Dolphins</label><input id="cn-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Shop line" maxLength={60} required /></div>
      <div className="field"><label htmlFor="cn-branch">Branch (optional)</label><input id="cn-branch" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} maxLength={80} /></div></>}
    <div className="connect-choice">
      <p className="label">Catalog permission</p>
      <p className="hint"><b>With catalog permission</b>, Meta also asks the business to let 3Dolphins manage its catalogs, so this number can sell from a catalog and send product messages. <b>Without it</b>, the number sends and receives messages only.</p>
      {!catalogOption && <p className="hint hint-warn">Connecting with catalog permission is not set up yet. Ask 3Dolphins support to turn it on.</p>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-secondary" disabled={busy || (onApp && !deleted)} aria-busy={busy || undefined} onClick={() => { withCatalog.current = false; }}>Connect without catalog permission</button>
      <button className="btn btn-primary" disabled={busy || (onApp && !deleted) || !catalogOption} aria-busy={busy || undefined} onClick={() => { withCatalog.current = true; }}>Connect with catalog permission</button></div>
  </form></Dialog>;
}

// ---- Channel page -----------------------------------------------------------------------------------------------------

export function ChannelPage() {
  const { networkId, role, network } = useNet(); const { channelId = '' } = useParams();
  const path = `/api/console/networks/${networkId}/channels/${channelId}`;
  const { data: c, failed, reload, setData } = useLoad<Channel>(`${path}?refresh=1`);
  const settings = useLoad<{ sendingSystem: string | null }>(`/api/console/networks/${networkId}/settings`);
  const { toast, node } = useToast(); const [dialog, setDialog] = useState<'connect' | 'rename' | 'branch' | 'disconnect' | null>(null);
  const options = useLoad<{ catalogOption?: boolean }>(dialog === 'connect' ? `/api/console/networks/${networkId}/channels` : null); // is "with catalog permission" set up?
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
      <div className="wa-page-title"><WhatsAppMark size={44} /><div><h1 className="h1">{c.name}</h1><p className="muted row"><span className={STATE_BADGE[c.state]}>{STATE_LABEL[c.state]}</span><span className="badge">WhatsApp Business API</span>
        {c.number && <span className="mono">{c.number}</span>}{c.branch && <span>· {c.branch}</span>}</p></div></div>
      {admin && !off && <div className="row">
        {c.state !== 'connected' && <button className="btn btn-primary" onClick={() => setDialog('connect')}>{c.state === 'failed' ? 'Try again' : 'Continue connecting'}</button>}
        <button className="btn btn-secondary btn-danger" onClick={() => setDialog('disconnect')}>Disconnect</button></div>}
    </header>
    {c.state === 'connecting' && <p className="alert alert-info"><Icon name="clock" />Connecting is not finished: Meta’s window was closed, or the page was left before the end.</p>}
    {c.state === 'failed' && <p className="alert alert-danger"><Icon name="alert" /><span><strong>Connecting stopped at {STEP[c.failedStep || ''] || c.failedStep}.</strong>{c.failedReason && <> Meta said: {c.failedReason}</>}</span></p>}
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
          <Row label="Catalog permission" hint={c.catalogAccess ? 'Meta was asked to let 3Dolphins manage the business’s catalogs, so this number can sell from one.' : 'Connected for messages only. Selling from a catalog needs catalog permission.'}>
            {c.catalogAccess ? <span className="badge badge-connected">Included</span> : <span className="muted">Not included</span>}</Row>
          <Row label="Connected">{c.connectedAt ? `${timeText(c.connectedAt)} by ${c.createdBy}` : <span className="muted">Not yet</span>}</Row>
          {off && <Row label="Disconnected">{c.disconnectedAt ? timeText(c.disconnectedAt) : ''}</Row>}
        </div>
      </section>
    </div>

    {dialog === 'connect' && <ConnectDialog networkId={networkId} sendingSystem={settings.data?.sendingSystem ?? null} catalogOption={!!options.data?.catalogOption} channel={c} onClose={() => setDialog(null)} onDone={reload} />}
    {(dialog === 'rename' || dialog === 'branch') && <TextDialog title={dialog === 'rename' ? 'Rename the channel' : 'Change the branch'} label={dialog === 'rename' ? 'Name' : 'Branch'}
      current={(dialog === 'rename' ? c.name : c.branch) || ''} required={dialog === 'rename'} onClose={() => setDialog(null)}
      onSave={(v) => patch(dialog === 'rename' ? { name: v } : { branch: v }, 'Saved.')} />}
    {dialog === 'disconnect' && <Dialog title={`Disconnect ${c.name}?`} onClose={() => setDialog(null)}>
      <p>3Dolphins stops using {c.number || 'this number'}. The number stays in the business’s Meta account until it is deleted there, in WhatsApp Manager.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary btn-danger" onClick={disconnect}>Disconnect</button></div></Dialog>}
    {node}
  </section>;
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
