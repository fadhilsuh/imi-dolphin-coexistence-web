// Commerce → Meta business: the network's own business on Meta, connected by an admin with Meta Business Extension (MBE). Service:
// /api/console/networks/:id/commerce/meta-connection (lib/coex/mbe.js). Until a network connects, Commerce reads 3Dolphins' partner
// business; once connected, its catalogs come from the client's own business. No Meta token reaches this page.
import { useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from '../coex/common';
import { loadSdk, openBusinessLogin, type MbeLaunch } from '../owner/meta';

export interface MetaConnection {
  state: 'none' | 'connecting' | 'connected' | 'failed' | 'disconnected'; enabled: boolean; externalBusinessId?: string;
  business?: { id: string; name: string | null } | null;
  /** The install's Facebook Page and Instagram account as Meta last described them (names are null when Meta did not say). */
  page?: { id: string; name: string | null; username: string | null; link: string } | null;
  instagram?: { id: string; username: string | null; name: string | null; followers: number | null; link: string | null } | null;
  assets?: { catalogId: string | null; pageId: string | null; igProfileId: string | null; pixelId: string | null; commerceMerchantSettingsId: string | null };
  features?: { name: string | null; type: string | null; instanceId: string | null }[];
  failedReason?: string | null; connectedBy?: string | null; connectedAt?: string | null; disconnectedAt?: string | null; checkedAt?: string | null; manageUrl?: string | null;
}

const path = (networkId: string) => `/api/console/networks/${networkId}/commerce/meta-connection`;
const FEATURE: Record<string, string> = { catalog: 'Catalog', fb_shop: 'Facebook Shop', ig_shopping: 'Instagram Shopping', messenger_chat: 'Messenger chat', messaging: 'Messaging',
  page_cta: 'Page button', ig_cta: 'Instagram button', messenger_menu: 'Messenger menu', pixel: 'Meta Pixel', ads: 'Ads' };
const Id = ({ v }: { v: string | null | undefined }) => (v ? <span className="mono">{v}</span> : <span className="muted">Not connected</span>);

export function MetaBusiness() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Meta business · 3Dolphins`);
  const { data, failed, reload, setData } = useLoad<MetaConnection>(`${path(networkId)}?refresh=1`);
  const [launch, setLaunch] = useState<MbeLaunch | null>(null); const [starting, setStarting] = useState(false); const [leaving, setLeaving] = useState(false);
  const { toast, node } = useToast();
  const admin = role === 'admin';
  const c = data;
  // The attempt is prepared from the press (one launch per press, the nonce comes from the service), then the dialog's own button opens
  // Meta's window from a second press: a window opened after a network call would be blocked by the browser.
  const start = async () => {
    setStarting(true);
    try { const r = await api<{ launch: MbeLaunch }>('POST', `${path(networkId)}/launch`); if (!r.launch.simulated) loadSdk(r.launch).catch(() => {}); setLaunch(r.launch); }
    catch (e) { toast((e as ApiError).message || 'Could not start. Try again.'); } finally { setStarting(false); }
  };

  return <section className="page">
    <header className="page-header"><div><h1 className="h1">Meta business</h1>
      <p className="muted">Connect your own business on Meta with Meta Business Extension. 3Dolphins then works with your catalog, Facebook Page and Instagram account instead of 3Dolphins’ shared one.</p></div></header>

    {failed ? <LoadError view="the Meta connection" retry={reload} /> : !c ? <Loading /> : c.state === 'connected' ? <section className="panel stack">
      <div className="panel-head"><h2 className="h2">{c.business?.name || 'Your business'}</h2><span className="badge badge-connected">Connected</span></div>
      <dl className="kv">
        <dt>Business ID</dt><dd><Id v={c.business?.id} /></dd>
        <dt>Catalog</dt><dd>{c.assets?.catalogId ? <span className="row"><Id v={c.assets.catalogId} /><Link className="owner-link" to={`/n/${networkId}/commerce/catalogs`}>Import it in Catalogs</Link></span> : <span className="muted">None chosen on Meta</span>}</dd>
        <dt>Facebook Page</dt><dd>{c.page?.name ? <span className="row">{c.page.name}<Id v={c.page.id} /></span> : <Id v={c.assets?.pageId} />}</dd>
        <dt>Instagram</dt><dd>{c.instagram?.username ? <span className="row">@{c.instagram.username}<Id v={c.instagram.id} /></span> : <Id v={c.assets?.igProfileId} />}</dd>
        <dt>Meta Pixel</dt><dd><Id v={c.assets?.pixelId} /></dd>
        <dt>Features</dt><dd>{c.features?.length ? c.features.map((f) => FEATURE[f.name || ''] || f.name).join(', ') : <span className="muted">None reported</span>}</dd>
        <dt>Connected</dt><dd>{c.connectedAt ? `${timeText(c.connectedAt)}${c.connectedBy ? ` by ${c.connectedBy}` : ''}` : ''}</dd>
      </dl>
      {c.checkedAt && <p className="hint">Checked with Meta {timeText(c.checkedAt)}.</p>}
      <div className="row">
        {c.manageUrl && <a className="btn btn-secondary" href={c.manageUrl} target="_blank" rel="noopener noreferrer"><Icon name="link" />Manage on Meta</a>}
        {admin && <button className="btn btn-secondary" onClick={() => setLeaving(true)}>Disconnect</button>}
      </div>
    </section> : <section className="panel"><div className="empty-state">
      <span className="empty-icon"><Icon name="plug" size={20} /></span>
      <strong>{c.state === 'connecting' ? 'Connecting was not finished' : 'No Meta business connected'}</strong>
      {c.state === 'failed' && c.failedReason && <div className="alert alert-danger" role="alert"><strong>{c.failedReason}</strong></div>}
      {c.state === 'disconnected' && c.disconnectedAt && <p className="muted">Disconnected {timeText(c.disconnectedAt)}{c.business?.name ? ` (${c.business.name})` : ''}.</p>}
      <p>Sign in with Facebook, choose or create your business, catalog and Page, and allow 3Dolphins to manage your catalog.</p>
      {!c.enabled ? <div className="alert alert-info" role="status"><strong>Meta Business Extension is not available yet.</strong><span>3Dolphins is waiting for Meta to approve it. Until then, Commerce uses 3Dolphins’ shared business.</span></div>
        : admin ? <button className="btn btn-primary" onClick={start} disabled={starting} aria-busy={starting || undefined}><Icon name="plug" />{c.state === 'connecting' || c.state === 'failed' ? 'Try again' : 'Connect Meta business'}</button>
        : <p className="hint">An admin connects it.</p>}
    </div></section>}

    {launch && <ConnectDialog networkId={networkId} launch={launch} onClose={() => setLaunch(null)} onDone={(v) => { setLaunch(null); setData(v); toast(v.state === 'connected' ? `${v.business?.name || 'Your business'} is connected.` : 'Not connected. See the reason on the page.'); }} />}
    {leaving && c && <DisconnectDialog networkId={networkId} name={c.business?.name || 'this business'} onClose={() => setLeaving(false)} onDone={(v) => { setLeaving(false); setData(v); toast('Disconnected.'); }} />}
    {node}
  </section>;
}

/** Opens Meta's window from the press itself, then hands Meta's code and the attempt's nonce to the service. Also used by Settings. */
export function ConnectDialog({ networkId, launch, onClose, onDone }: { networkId: string; launch: MbeLaunch; onClose: () => void; onDone: (v: MetaConnection) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null); setBusy(true);
    const out = await openBusinessLogin(launch);
    if (out.kind === 'blocked') { setBusy(false); return setError('The browser blocked Meta’s window. Allow pop-ups for this site, then press the button again.'); }
    if (out.kind === 'closed') { setBusy(false); return setError('Meta’s window closed before the end. Press the button to try again.'); }
    try { onDone(await api<MetaConnection>('POST', `${path(networkId)}/complete`, { code: out.code, nonce: launch.nonce })); }
    catch (e) { setBusy(false); setError((e as ApiError).message || 'Could not finish. Try again.'); }
  };
  return <Dialog title="Connect your Meta business" onClose={onClose}><div className="cn">
    <ol className="cn-steps">
      <li>Sign in with Facebook.</li>
      <li>Choose or create the business, its catalog and its Facebook Page.</li>
      <li>Allow 3Dolphins to manage the catalog.</li>
    </ol>
    {launch.simulated && <p className="cn-note"><Icon name="flask" size={16} /><span>Simulated service: Meta’s window is skipped.</span></p>}
    <p className="hint">Keep this tab open. 3Dolphins finishes the setup when Meta’s window closes.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="cn-foot"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={go} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Connecting…' : 'Continue with Facebook'}</button></div>
  </div></Dialog>;
}

function DisconnectDialog({ networkId, name, onClose, onDone }: { networkId: string; name: string; onClose: () => void; onDone: (v: MetaConnection) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try { onDone(await api<MetaConnection>('POST', `${path(networkId)}/disconnect`)); } catch (e) { setBusy(false); setError((e as ApiError).message || 'Could not disconnect. Try again.'); }
  };
  return <Dialog title={`Disconnect ${name}?`} onClose={onClose}><div className="stack">
    <p>3Dolphins is removed from the business on Meta and stops using its catalog. Catalogs already imported stay in 3Dolphins. You can connect again later.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-danger" onClick={go} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Disconnecting…' : 'Disconnect'}</button></div>
  </div></Dialog>;
}
