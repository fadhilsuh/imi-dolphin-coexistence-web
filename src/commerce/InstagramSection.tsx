// Settings → Instagram: the network's Instagram professional account. Agents answer its DMs, and Commerce sends products from
// it. Concept: kept in the simulated commerce store (this browser only), so Commerce sees the same account. The real build is the
// Instagram API with Instagram Login (instagram_business_basic, instagram_business_manage_messages), the account's messages
// webhook, and Meta App Review for messaging.
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/icons';
import { Dialog } from '../shell/Shell';
import { igLink } from './rules';
import { CommerceError, useCommerce } from './store';
import { ago } from './ui';

/** The Instagram glyph on a gradient tile (`solid`, for headers) or a light tile (`soft`, for rows). Decorative: name Instagram beside it. */
export function InstagramMark({ size = 36, variant = 'solid' }: { size?: number; variant?: 'solid' | 'soft' }) {
  return <span className={`ig-tile ig-tile-${variant}`} style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }} aria-hidden="true">
    <Icon name="ig" size={Math.round(size * 0.56)} /></span>;
}

const PERMS = ['instagram_business_basic', 'instagram_business_manage_messages'];
const followers = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString('en', { maximumFractionDigits: 1 })}K followers` : `${n} followers`);

export function InstagramSection({ networkId, admin, toast }: { networkId: string; admin: boolean; toast: (m: string) => void }) {
  const cm = useCommerce(networkId); const { db } = cm;
  const asset = db.connection.assets.instagram; const link = igLink(db.connection);
  const catalog = asset?.catalogId ? db.catalogs.find((c) => c.id === asset.catalogId) : null;
  const [connecting, setConnecting] = useState(false); const [leaving, setLeaving] = useState(false); const [busy, setBusy] = useState<string | null>(null);
  const act = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try { await fn(); toast(done); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Something went wrong. Try again.'); } finally { setBusy(null); }
  };
  const connect = admin && <button className="btn btn-primary" onClick={() => setConnecting(true)}><Icon name="plus" />Connect Instagram</button>;
  return <section id="s-ig" className="set-section" aria-labelledby="s-ig-t">
    <header className="set-head"><InstagramMark />
      <div className="set-head-text"><h2 id="s-ig-t" className="h2">Instagram</h2>
        <p className="hint">The network’s Instagram professional account. Agents answer its DMs, and Commerce sends products from it.</p></div></header>
    {!asset || !link ? <div className="wa-empty"><InstagramMark size={48} variant="soft" />
      <strong>Connect an Instagram account</strong>
      <p className="muted">Answer the network’s Instagram DMs with agents and send products from its catalog. It must be a professional account (Business or Creator).</p>
      {connect || <p className="hint">An admin connects it.</p>}</div>
      : <>
        <div className="wa-list"><div className="wa-item">
          <InstagramMark size={36} variant="soft" />
          <span className="wa-item-main"><span className="wa-item-name">{asset.handle}</span>
            <span className="hint">{link.accountType === 'business' ? 'Business account' : 'Creator account'}{link.followers ? ` · ${followers(link.followers)}` : ''}{link.connectedBy && ` · Connected ${ago(link.connectedAt).toLowerCase()} by ${link.connectedBy}`}</span></span>
          <span className="badge badge-connected">Connected</span>
        </div></div>
        <div className="set-body">
          <div className="set-row"><div className="set-text"><label className="set-label" htmlFor="ig-dms">Answer DMs in Conversations</label>
            <div className="hint">New DMs and story replies come in for agents. Agents can reply within 24 hours of the customer’s last message, or up to 7 days with Meta’s Human Agent tag.</div></div>
            <div className="set-control"><label className="toggle"><input id="ig-dms" type="checkbox" role="switch" checked={link.dms} disabled={!admin || busy === 'dms'}
              onChange={(e) => { const v = e.target.checked; act('dms', () => cm.setInstagram({ dms: v }), v ? 'Instagram DMs now come into Conversations.' : 'Instagram DMs no longer come into Conversations.'); }} /><span aria-hidden="true" /></label></div></div>
          <div className="set-row"><div className="set-text"><label className="set-label" htmlFor="ig-products">Send products from this account</label>
            <div className="hint">{catalog ? `Uses the ${catalog.name} catalog. Up to 10 products in one message.` : 'No catalog is linked yet, so products cannot be sent.'}{' '}
              <Link to={`/n/${networkId}/commerce/connection`}>{catalog ? 'Change the catalog' : 'Choose a catalog'}</Link></div></div>
            <div className="set-control"><label className="toggle"><input id="ig-products" type="checkbox" role="switch" checked={link.products} disabled={!admin || busy === 'products'}
              onChange={(e) => { const v = e.target.checked; act('products', () => cm.setInstagram({ products: v }), v ? 'Products can be sent from Instagram.' : 'Products can no longer be sent from Instagram.'); }} /><span aria-hidden="true" /></label></div></div>
          {admin && <div className="set-row"><div className="set-text"><span className="set-label">Disconnect</span>
            <div className="hint">3Dolphins stops receiving DMs and cannot send products from {asset.handle}. Past conversations stay.</div></div>
            <div className="set-control"><button className="btn btn-secondary" onClick={() => setLeaving(true)}>Disconnect</button></div></div>}
        </div>
      </>}
    {connecting && <ConnectInstagram onClose={() => setConnecting(false)} onConnect={async () => { await act('connect', () => cm.connectInstagram(), 'Instagram connected: @prima.otomotif.'); setConnecting(false); }} />}
    {leaving && asset && <Dialog title={`Disconnect ${asset.handle}?`} onClose={() => setLeaving(false)}>
      <p>Agents stop receiving its DMs, and Commerce can no longer send products from it. Past conversations and messages stay. You can connect it again later.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setLeaving(false)}>Cancel</button>
        <button className="btn btn-danger" disabled={busy === 'disconnect'} aria-busy={busy === 'disconnect' || undefined}
          onClick={async () => { await act('disconnect', () => cm.disconnectInstagram(), `${asset.handle} disconnected.`); setLeaving(false); }}>Disconnect</button></div>
    </Dialog>}
  </section>;
}

function ConnectInstagram({ onClose, onConnect }: { onClose: () => void; onConnect: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <Dialog title="Connect Instagram" onClose={onClose}>
    <div className="stack">
      <p className="label">Before you start</p>
      <ul className="perm-list">
        <li><Icon name="tick" size={14} /><span>The account is a professional account (Business or Creator).</span></li>
        <li><Icon name="tick" size={14} /><span>In the Instagram app, <b>Allow access to messages</b> is on: Settings, Messages and story replies, Message controls, Connected tools.</span></li>
      </ul>
      <div className="meta-pop"><p className="meta-pop-head"><Icon name="ig" />Instagram Login (simulated)</p>
        <p className="label">3Dolphins asks for</p><ul className="perm-list">{PERMS.map((p) => <li key={p}><Icon name="tick" size={14} /><span className="mono">{p}</span></li>)}</ul>
        <p className="hint">The account owner signs in to Instagram and allows access. 3Dolphins stores the token encrypted and never shows it.</p></div>
    </div>
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={async () => { setBusy(true); await onConnect(); }}>Continue with Instagram</button></div>
  </Dialog>;
}
