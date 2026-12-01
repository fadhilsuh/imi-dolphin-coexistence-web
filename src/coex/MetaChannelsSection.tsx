// Settings → Facebook & Instagram: the network's Facebook Page and Instagram account. They come with the network's own business on
// Meta, connected by an admin with Meta Business Extension (MBE); the same connection as Commerce → Meta business, read from
// /api/console/networks/:id/commerce/meta-connection (lib/coex/mbe.js). The Page and account are chosen, changed or removed in Meta's
// own MBE window, so this section shows them and links there. No Meta token reaches this page.
import { useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';
import { LoadError, Loading, useLoad } from './common';
import { ConnectDialog, type MetaConnection } from '../commerce/MetaBusiness';
import { loadSdk, type MbeLaunch } from '../owner/meta';

const path = (networkId: string) => `/api/console/networks/${networkId}/commerce/meta-connection`;
const count = (n: number) => `${new Intl.NumberFormat('en').format(n)} ${n === 1 ? 'follower' : 'followers'}`;

export function MetaChannelsSection({ networkId, admin, toast }: { networkId: string; admin: boolean; toast: (m: string) => void }) {
  const { data: c, failed, reload, setData } = useLoad<MetaConnection>(`${path(networkId)}?refresh=1`);
  const [launch, setLaunch] = useState<MbeLaunch | null>(null); const [starting, setStarting] = useState(false);
  const connected = c?.state === 'connected';
  // One launch per press; the dialog's own button then opens Meta's window (a window opened after a network call is blocked).
  const start = async () => {
    setStarting(true);
    try { const r = await api<{ launch: MbeLaunch }>('POST', `${path(networkId)}/launch`); if (!r.launch.simulated) loadSdk(r.launch).catch(() => {}); setLaunch(r.launch); }
    catch (e) { toast((e as ApiError).message || 'Could not start. Try again.'); } finally { setStarting(false); }
  };
  const change = admin && c?.manageUrl ? <a className="btn btn-secondary btn-sm" href={c.manageUrl} target="_blank" rel="noopener noreferrer"><Icon name="link" />Change on Meta</a> : null;

  return <section id="s-meta" className="set-section" aria-labelledby="s-meta-t">
    <header className="set-head"><div className="set-head-text"><h2 id="s-meta-t" className="h2">Facebook &amp; Instagram</h2>
      <p className="hint">The network’s Facebook Page and Instagram account. They come with its business on Meta, which Commerce also uses for the catalog.</p></div>
      {connected && <div className="set-head-action"><span className="badge badge-connected">Connected</span></div>}</header>

    {failed ? <div className="set-body"><LoadError view="the Facebook Page and Instagram account" retry={reload} /></div> : !c ? <div className="set-body"><Loading /></div> : connected ? <>
      <ul className="wa-list">
        <li>{c.page ? <a className="wa-item" href={c.page.link} target="_blank" rel="noopener noreferrer">
          <span className="meta-mark" aria-hidden="true"><Icon name="fb" size={18} /></span>
          <span className="wa-item-main"><span className="wa-item-name">{c.page.name || 'Facebook Page'}</span>
            <span className="hint">Facebook Page · {c.page.username ? `facebook.com/${c.page.username}` : <span className="mono">{c.page.id}</span>}</span></span>
          <span className="hint">Open<span className="sr-only"> on Facebook (new tab)</span></span></a>
          : <div className="wa-item"><span className="meta-mark" aria-hidden="true"><Icon name="fb" size={18} /></span>
            <span className="wa-item-main"><span className="wa-item-name">No Facebook Page</span><span className="hint">No Page was chosen on Meta. {admin ? 'Choose one with Change on Meta.' : 'An admin chooses it.'}</span></span></div>}</li>
        <li>{c.instagram ? (c.instagram.link ? <a className="wa-item" href={c.instagram.link} target="_blank" rel="noopener noreferrer">
          <span className="meta-mark" aria-hidden="true"><Icon name="ig" size={18} /></span>
          <IgText ig={c.instagram} />
          <span className="hint">Open<span className="sr-only"> on Instagram (new tab)</span></span></a>
          : <div className="wa-item"><span className="meta-mark" aria-hidden="true"><Icon name="ig" size={18} /></span><IgText ig={c.instagram} /></div>)
          : <div className="wa-item"><span className="meta-mark" aria-hidden="true"><Icon name="ig" size={18} /></span>
            <span className="wa-item-main"><span className="wa-item-name">No Instagram account</span><span className="hint">No Instagram account was chosen on Meta. {admin ? 'Add one with Change on Meta.' : 'An admin adds it.'}</span></span></div>}</li>
      </ul>
      <div className="set-body"><div className="set-row">
        <div className="set-text"><span className="set-label">Business on Meta</span><span className="hint">{c.business?.name || 'Your business'}: the Page and the Instagram account are chosen, changed or removed on Meta.</span></div>
        <div className="set-control row">{change}<Link className="btn btn-secondary btn-sm" to={`/n/${networkId}/commerce/meta-business`}>Meta business</Link></div>
      </div></div>
    </> : <div className="wa-empty">
      <span className="row" aria-hidden="true"><span className="meta-mark"><Icon name="fb" size={18} /></span><span className="meta-mark"><Icon name="ig" size={18} /></span></span>
      <strong>{c.state === 'connecting' ? 'Connecting was not finished' : 'Connect your Facebook Page and Instagram account'}</strong>
      {c.state === 'failed' && c.failedReason && <div className="alert alert-danger" role="alert"><strong>{c.failedReason}</strong></div>}
      <p className="muted">Sign in with Facebook and choose the network’s business, its Facebook Page and its Instagram account. The same connection gives Commerce the business’s catalog.</p>
      {!c.enabled ? <div className="alert alert-info" role="status"><strong>Meta Business Extension is not available yet.</strong><span>3Dolphins is waiting for Meta to approve it.</span></div>
        : admin ? <button className="btn btn-primary" onClick={start} disabled={starting} aria-busy={starting || undefined}><Icon name="plug" />{c.state === 'connecting' || c.state === 'failed' ? 'Try again' : 'Connect with Facebook'}</button>
        : <p className="hint">An admin connects it.</p>}
    </div>}

    {launch && <ConnectDialog networkId={networkId} launch={launch} onClose={() => setLaunch(null)} onDone={(v) => { setLaunch(null); setData(v);
      toast(v.state === 'connected' ? `${v.business?.name || 'Your business'} is connected.` : 'Not connected. See the reason in Settings.'); }} />}
  </section>;
}

function IgText({ ig }: { ig: NonNullable<MetaConnection['instagram']> }) {
  return <span className="wa-item-main"><span className="wa-item-name">{ig.username ? `@${ig.username}` : 'Instagram account'}</span>
    <span className="hint">Instagram{ig.name ? ` · ${ig.name}` : ''}{ig.followers !== null ? ` · ${count(ig.followers)}` : ''}{!ig.username && <> · <span className="mono">{ig.id}</span></>}</span></span>;
}
