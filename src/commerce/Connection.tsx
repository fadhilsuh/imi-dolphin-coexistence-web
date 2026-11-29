// Meta connection (FR-INT-01 to -03, FR-OPS-03, -07, -08): authorization and token, business portfolio, which catalog each channel
// account uses (WhatsApp: one catalog per WhatsApp Business Account), webhook health, recent API errors and the audit log.
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { clock } from '../lib/time';
import { useNet, useTitle, useToast } from '../coex/common';
import { CommerceError, useCommerce, useNow } from './store';
import type { Channel } from './types';
import { CHANNEL_LABEL } from './types';
import { ago, ChannelMark } from './ui';

const days = (iso: string | null) => (iso ? Math.ceil((Date.parse(iso) - Date.now()) / 86400000) : 0);

export function Connection() {
  const { networkId, role, network } = useNet(); useTitle(`${network.name} · Meta connection · 3Dolphins`);
  const cm = useCommerce(networkId); const { db } = cm; useNow();
  const [authing, setAuthing] = useState(false); const [confirmReset, setConfirmReset] = useState(false); const { toast, node } = useToast();
  const conn = db.connection; const admin = role === 'admin'; const d = days(conn.tokenExpiresAt);
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); toast(done); } catch (e) { toast(e instanceof CommerceError ? e.message : 'Something went wrong.'); } };
  const catalogs = db.catalogs.filter((c) => c.status === 'active');
  return <section className="page">
    <header className="page-header"><div><div className="row"><h1 className="h1">Meta connection</h1></div>
      <p className="muted">The Meta business portfolio, catalogs and channel accounts this network publishes and sends through.</p></div></header>

    {conn.status === 'token_expired' && <div className="alert alert-danger"><Icon name="alert" /><strong>Meta access has expired.</strong><span>Publishing, syncing and sending are paused until an admin re-authorizes.</span>
      {admin && <button className="btn btn-primary btn-sm" onClick={() => setAuthing(true)}>Re-authorize</button>}</div>}
    {conn.status === 'connected' && d <= 14 && <div className="alert alert-warning"><Icon name="clock" /><strong>Meta access expires in {d === 1 ? '1 day' : `${d} days`}.</strong>
      <span>Re-authorize before then so publishing and sending keep working.</span>{admin && <button className="btn btn-secondary btn-sm" onClick={() => setAuthing(true)}>Re-authorize now</button>}</div>}

    <div className="two-col">
      <section className="set-section">
        <div className="set-head"><span className="set-head-icon"><Icon name="plug" /></span><div><h2 className="h2">Authorization</h2><p className="sub">Facebook Login for Business</p></div>
          <span className="set-head-action"><span className={`status-chip ${conn.status === 'connected' ? 'status-ok' : 'status-ended'}`}><span className="dot" />{conn.status === 'connected' ? 'Connected' : conn.status === 'token_expired' ? 'Expired' : 'Not connected'}</span></span></div>
        <div className="set-body">
          {conn.business ? <>
            <div className="set-row"><span className="set-text"><span className="set-label">Business portfolio</span><span className="hint">{conn.business.name} · <span className="mono">{conn.business.id}</span></span></span></div>
            <div className="set-row"><span className="set-text"><span className="set-label">Access token</span><span className="hint">{conn.status === 'connected' ? `Valid for ${d} more ${d === 1 ? 'day' : 'days'} · stored encrypted, never shown` : 'Expired'}</span></span>
              {admin && <button className="btn btn-secondary" onClick={() => setAuthing(true)}>Re-authorize</button>}</div>
            <div className="set-row"><span className="set-text"><span className="set-label">Connected</span><span className="hint">{conn.connectedAt ? `${ago(conn.connectedAt)} by ${conn.connectedBy}` : '—'}</span></span>
              {admin && conn.status !== 'not_connected' && <button className="btn btn-secondary btn-danger" onClick={() => act(cm.disconnect, 'Meta disconnected.')}>Disconnect</button>}</div>
          </> : <div className="set-row"><span className="set-text"><span className="set-label">Not connected</span><span className="hint">Authorize 3Dolphins on your Meta business portfolio to publish catalogs and send product messages.</span></span>
            {admin && <button className="btn btn-primary" onClick={() => setAuthing(true)}>Connect Meta</button>}</div>}
          <div className="set-row"><span className="set-text"><span className="set-label">Webhooks</span><span className="hint">Delivery status and catalog events from Meta · signature verified</span></span>
            <span className={`status-chip ${conn.webhook === 'ok' ? 'status-ok' : 'status-ended'}`}><span className="dot" />{conn.webhook === 'ok' ? 'Receiving' : 'Failing'}</span></div>
          <div className="set-row"><span className="set-text"><span className="set-label">Meta Business Extension</span><span className="hint">{conn.mbeEligible ? 'Available as a catalog source.' : 'Not available: Meta offers it to approved partners only (Q-10). Catalog API is the fallback.'}</span></span></div>
        </div>
      </section>

      <section className="set-section">
        <div className="set-head"><span className="set-head-icon"><Icon name="link" /></span><div><h2 className="h2">Channel accounts and catalogs</h2><p className="sub">Which catalog each account can send products from</p></div></div>
        <div className="set-body">{(['whatsapp', 'messenger', 'instagram'] as Channel[]).map((ch) => { const a = conn.assets[ch];
          return <div className="set-row" key={ch}><span className="set-text"><span className="set-label row"><ChannelMark channel={ch} /></span>
            <span className="hint">{a ? `${a.name} · ${a.handle}` : `No ${CHANNEL_LABEL[ch]} account linked`}</span>
            {a && <span className="hint">{ch === 'whatsapp' ? 'One catalog per WhatsApp Business Account; every number on it uses the same catalog.' : 'Products must belong to the catalog of the Page that sends.'}</span>}
            {ch === 'whatsapp' && <span className="hint">Only WhatsApp Business API numbers can use a catalog; members’ phones (Coexistence) cannot (Meta). Connect one in Settings, WhatsApp Business API.</span>}</span>
            <span className="set-control">{a ? <Select aria-label={`Catalog for ${CHANNEL_LABEL[ch]}`} disabled={!admin} value={a.catalogId || ''} placeholder="No catalog"
              onChange={(v) => act(() => cm.linkCatalog(ch, v || null), v ? `${CHANNEL_LABEL[ch]} now uses ${catalogs.find((c) => c.id === v)?.name}.` : `Catalog unlinked from ${CHANNEL_LABEL[ch]}.`)}
              options={[{ value: '', label: 'No catalog' }, ...catalogs.map((c) => ({ value: c.id, label: c.name }))]} />
              : ch === 'instagram' ? <Link className="btn btn-secondary" to={`/n/${networkId}/settings#s-ig`}>Connect in Settings</Link>
              : admin && conn.status === 'connected' && <button className="btn btn-secondary" onClick={() => act(() => cm.addAsset(ch), `${CHANNEL_LABEL[ch]} account added.`)}><Icon name="plus" />Add account</button>}</span></div>; })}
        </div>
      </section>
    </div>

    <div className="two-col">
      <section className="panel"><div className="panel-head"><h2 className="h2">Recent API errors</h2><span className="muted">{db.apiErrors.length}</span></div>
        <ul className="fig-list">{db.apiErrors.slice(0, 8).map((e) => <li className="fig-row" key={e.id}><span className={`fig-icon ${e.transient ? 'fig-warn' : 'fig-bad'}`}><Icon name="alert" /></span>
          <span className="fig-label">{e.message}<span className="sub">{e.area} · code <span className="mono">{e.code}</span> · {e.transient ? 'temporary, retried' : 'permanent'} · {ago(e.at).toLowerCase()}</span></span></li>)}
          {!db.apiErrors.length && <li className="empty">No errors.</li>}</ul></section>
      <section className="panel"><div className="panel-head"><h2 className="h2">Audit log</h2><span className="muted">Key actions on commerce</span></div>
        <ul className="timeline">{db.audit.slice(0, 10).map((a) => <li key={a.id}><span className="tl-dot" /><span><b>{a.action}</b> · {a.actor}<span className="sub">{a.detail} · {ago(a.at).toLowerCase()}, {clock(a.at)} WIB</span></span></li>)}</ul></section>
    </div>

    {admin && <section className="dev-box"><p className="row"><Icon name="flask" /><b>Test controls</b><span className="muted">Show what happens when Meta misbehaves.</span></p>
      <div className="row">
        <button className="btn btn-secondary btn-sm" onClick={() => { cm.demo.tokenSoon(); toast('Token now expires in 2 days.'); }}>Token expires soon</button>
        <button className="btn btn-secondary btn-sm" onClick={() => { cm.demo.expireToken(); toast('Token expired.'); }}>Expire the token</button>
        <button className="btn btn-secondary btn-sm" onClick={() => { cm.demo.webhook(conn.webhook !== 'ok'); toast(conn.webhook === 'ok' ? 'Webhooks failing.' : 'Webhooks receiving.'); }}>{conn.webhook === 'ok' ? 'Break webhooks' : 'Fix webhooks'}</button>
        <button className="btn btn-secondary btn-sm" onClick={() => cm.demo.mbe(!conn.mbeEligible)}>{conn.mbeEligible ? 'Withdraw' : 'Grant'} Meta Business Extension</button>
        <button className="btn btn-secondary btn-sm btn-danger" onClick={() => setConfirmReset(true)}>Reset demo data</button>
      </div></section>}

    {authing && <Authorize onClose={() => setAuthing(false)} onDone={(name) => { setAuthing(false); toast(`Connected to ${name}. Access is valid for 60 days.`); }} />}
    {confirmReset && <Dialog title="Reset the demo data?" onClose={() => setConfirmReset(false)}><p>Catalogs, products, messages and checkouts go back to the starting demo. This only affects this browser.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirmReset(false)}>Cancel</button><button className="btn btn-primary" onClick={() => { cm.demo.reset(); setConfirmReset(false); toast('Demo data reset.'); }}>Reset</button></div></Dialog>}
    {node}
  </section>;
}

const PERMS = ['catalog_management', 'business_management', 'whatsapp_business_messaging', 'whatsapp_business_management', 'pages_messaging', 'instagram_manage_messages'];
function Authorize({ onClose, onDone }: { onClose: () => void; onDone: (name: string) => void }) {
  const { networkId } = useNet(); const cm = useCommerce(networkId);
  const [biz, setBiz] = useState(cm.db.connection.business?.id || '1029384756'); const [busy, setBusy] = useState(false);
  const list = [{ id: '1029384756', name: 'PT Prima Otomotif' }, { id: '1029384757', name: 'Prima Otomotif Surabaya' }];
  return <Dialog title="Connect Meta" onClose={onClose}>
    <div className="meta-pop"><p className="meta-pop-head"><Icon name="plug" />Facebook Login for Business (simulated)</p>
      <div className="field"><label htmlFor="bz">Business portfolio</label><Select id="bz" value={biz} onChange={setBiz} options={list.map((b) => ({ value: b.id, label: b.name }))} /></div>
      <p className="label">3Dolphins asks for</p><ul className="perm-list">{PERMS.map((p) => <li key={p}><Icon name="tick" size={14} /><span className="mono">{p}</span></li>)}</ul>
      <p className="hint">The portfolio owner grants access. 3Dolphins stores the token encrypted and never shows it.</p></div>
    <div className="row-end"><button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={async () => { setBusy(true); const b = list.find((x) => x.id === biz)!; await cm.connect(b); onDone(b.name); }}>Continue with Meta</button></div>
  </Dialog>;
}
