// WhatsApp Business API numbers (concept): the Board panel, the number's page, and a preview of what the owner goes through.
// Simulated in the browser (store.ts); the Meta steps are buttons marked "Simulate".
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { Dialog } from '../shell/Shell';
import { useMe } from '../auth/session';
import { timeText } from '../lib/time';
import { useNet, useTitle, useToast } from '../coex/common';
import { useCommerce } from '../commerce/store';
import { API_BADGE, API_STATE, ApiNumError, QUALITY_LABEL, TIER_LABEL, useApiNumbers, type ApiMember, type Quality } from './store';

const actorOf = (me: { account: { name: string | null; email: string } }) => me.account.name || me.account.email;
const Concept = () => <span className="badge badge-concept" title="Simulated in this browser: nothing is sent to Meta or to the owner.">Concept</span>;

/** Board: the network's WhatsApp Business API numbers, under the Coexistence members. */
export function ApiNumbersPanel({ networkId }: { networkId: string }) {
  const { me } = useMe(); const { db } = useApiNumbers(networkId, actorOf(me)); const nav = useNavigate();
  const rows = db.members.filter((m) => m.state !== 'removed');
  if (!db.allowed.api && !rows.length) return null;
  return <section className="panel panel-flush" aria-labelledby="api-panel">
    <div className="panel-head panel-toolbar"><h2 id="api-panel" className="h2">WhatsApp Business API numbers</h2><Concept />
      <span className="filter-count">{rows.length === 1 ? '1 number' : `${rows.length} numbers`}</span></div>
    {!rows.length ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name="plug" size={20} /></span><strong>No API numbers yet.</strong>
      <p>Choose “WhatsApp Business API” in Add member for a number that needs catalogs and product messages.</p></div>
      : <div className="table-wrap"><table className="table table-flat">
        <thead><tr><th>Owner</th><th>Number</th><th>State</th><th>Quality</th><th>Messaging limit</th><th>Catalog</th></tr></thead>
        <tbody>{rows.map((m) => <tr key={m.id} className="row-click" onClick={() => nav(`/n/${networkId}/api-numbers/${m.id}`)}>
          <td><Link className="owner-link" to={`/n/${networkId}/api-numbers/${m.id}`}>{m.ownerName}</Link><span className="sub">{m.displayName}{m.branch ? ` · ${m.branch}` : ''}</span></td>
          <td className="nowrap">{m.phone ? <span className="mono">{m.phone}</span> : <span className="muted">None</span>}</td>
          <td><span className={API_BADGE[m.state]}>{API_STATE[m.state]}</span></td>
          <td>{m.phoneNumberId ? <span className={`quality q-${m.quality}`}><span className="dot" aria-hidden="true" />{QUALITY_LABEL[m.quality]}</span> : <span className="muted">None</span>}</td>
          <td>{m.phoneNumberId ? TIER_LABEL[m.tier] : <span className="muted">None</span>}</td>
          <td>{m.catalogId ? 'Connected' : <span className="muted">None</span>}</td></tr>)}</tbody></table></div>}
  </section>;
}

const STEPS: { key: string; label: string; done: (m: ApiMember) => boolean }[] = [
  { key: 'invited', label: 'Owner invited', done: () => true },
  { key: 'signup', label: 'Meta signup finished: business portfolio, WhatsApp Business Account, number verified', done: (m) => !!m.phoneNumberId },
  { key: 'pin', label: 'Number registered with a two-step verification PIN', done: (m) => m.pinSet },
  { key: 'name', label: 'Display name approved by Meta', done: (m) => m.state === 'connected' },
];

/** The API number's page: setup progress, Meta details, catalog, and concept controls for Meta's side. */
export function ApiMemberPage() {
  const { networkId, role, network } = useNet(); const { memberId = '' } = useParams(); const { me } = useMe();
  const api = useApiNumbers(networkId, actorOf(me)); const cm = useCommerce(networkId);
  const { toast, node } = useToast(); const nav = useNavigate(); const [renaming, setRenaming] = useState(false); const [confirmRemove, setConfirmRemove] = useState(false);
  const m = api.db.members.find((x) => x.id === memberId);
  useTitle(m ? `${m.ownerName} · ${network.name} · 3Dolphins` : '3Dolphins');
  if (!m) return <section className="page"><p>This number is not in {network.name}.</p><Link className="btn btn-secondary" to={`/n/${networkId}/board`}>Back to the board</Link></section>;
  const admin = role === 'admin';
  const run = (fn: () => void, done: string) => { try { fn(); toast(done); } catch (e) { toast(e instanceof ApiNumError ? e.message : 'Something went wrong.'); } };
  const catalogs = cm.db.catalogs.filter((c) => c.status === 'active'); const live = ['name_review', 'connected', 'name_declined'].includes(m.state);
  return <section className="page">
    <nav className="crumbs"><Link to={`/n/${networkId}/board`}>Board</Link><span aria-hidden="true"> / </span>{m.ownerName}</nav>
    <header className="page-header">
      <div className="who who-lg"><span className="avatar" aria-hidden="true">{m.ownerName[0]}</span>
        <div><h1 className="h1">{m.ownerName}</h1><p className="muted"><span className={API_BADGE[m.state]}>{API_STATE[m.state]}</span> <span className="badge">WhatsApp Business API</span> <Concept />
          {m.phone && <> <span className="nowrap">{m.phone}</span></>}{m.branch && ` · ${m.branch}`} · {m.ownerEmail}</p></div></div>
      {admin && m.state !== 'removed' && <div className="row">
        {['invited', 'registering', 'failed'].includes(m.state) && <Link className="btn btn-secondary" to={`/n/${networkId}/api-numbers/${m.id}/owner`}><Icon name="eye" />Preview owner page</Link>}
        <button className="btn btn-secondary btn-danger" onClick={() => setConfirmRemove(true)}>Remove member</button></div>}
    </header>
    {m.state === 'name_declined' && <p className="alert alert-warning"><Icon name="alert" />Meta declined the display name “{m.displayName}”. Customers see the number instead. Change the name and send it again.</p>}
    {m.state === 'failed' && <p className="alert alert-danger"><Icon name="alert" />Setup failed: {m.failedReason}. Send the owner the link again.</p>}

    <div className="two-col">
      <section className="set-section" aria-labelledby="api-progress">
        <header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="check" /></span><h2 id="api-progress" className="h2">Setup</h2></header>
        <ol className="setup-steps">{STEPS.map((s) => <li key={s.key} className={s.done(m) ? 'done' : ''}><span className="setup-dot" aria-hidden="true">{s.done(m) && <Icon name="tick" size={12} />}</span>
          <span>{s.label}<span className="sr-only">{s.done(m) ? ' (done)' : ' (not yet)'}</span></span></li>)}</ol>
      </section>
      <section className="set-section" aria-labelledby="api-meta">
        <header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name="plug" /></span><h2 id="api-meta" className="h2">On Meta</h2></header>
        <div className="set-body">
          <Row label="Display name" hint={m.phoneNumberId ? (m.state === 'connected' ? 'Approved' : m.state === 'name_declined' ? 'Declined' : 'In review') : 'Sent for review after the number is registered'}>
            <span>{m.displayName}</span>{admin && live && <button className="btn btn-secondary btn-sm" onClick={() => setRenaming(true)}>Change</button>}</Row>
          <Row label="WhatsApp Business Account" hint={m.businessId ? `Business portfolio ${m.businessId} · ${m.businessVerified ? 'verified' : 'not verified'}` : 'Created when the owner finishes Meta’s signup'}><span className="mono">{m.wabaId || 'None'}</span></Row>
          <Row label="Phone number ID"><span className="mono">{m.phoneNumberId || 'None'}</span></Row>
          <Row label="Quality rating" hint="From Meta, based on how customers respond (blocks and reports)">{m.phoneNumberId ? <span className={`quality q-${m.quality}`}><span className="dot" aria-hidden="true" />{QUALITY_LABEL[m.quality]}</span> : <span className="muted">None</span>}</Row>
          <Row label="Messaging limit" hint={m.businessVerified ? 'Raised by business verification' : 'Business verification raises it'}>{m.phoneNumberId ? TIER_LABEL[m.tier] : <span className="muted">None</span>}</Row>
          <Row label="Catalog" hint={live ? 'Connected to the WhatsApp Business Account; products can be sent from this number' : 'Available once the number is registered'}>
            <Select aria-label="Catalog" disabled={!admin || !live} value={m.catalogId || ''} placeholder="No catalog"
              onChange={(v) => run(() => api.linkCatalog(m.id, v || null), v ? `${catalogs.find((c) => c.id === v)?.name} connected.` : 'Catalog disconnected.')}
              options={[{ value: '', label: 'No catalog' }, ...catalogs.map((c) => ({ value: c.id, label: c.name }))]} /></Row>
        </div>
      </section>
    </div>

    {admin && m.state !== 'removed' && <section className="panel concept-panel" aria-labelledby="api-sim">
      <div className="panel-head"><h2 id="api-sim" className="h2">Meta’s side</h2><Concept /></div>
      <p className="hint">These buttons stand for what Meta does or sends by webhook in the real flow.</p>
      <div className="row wrap">
        {m.state === 'invited' && <Link className="btn btn-secondary" to={`/n/${networkId}/api-numbers/${m.id}/owner`}>Simulate: the owner connects</Link>}
        {['name_review', 'name_declined'].includes(m.state) && <><button className="btn btn-secondary" onClick={() => run(() => api.reviewName(m.id, true), 'Display name approved.')}>Simulate: name approved</button>
          <button className="btn btn-secondary" onClick={() => run(() => api.reviewName(m.id, false), 'Display name declined.')}>Simulate: name declined</button></>}
        {m.phoneNumberId && !m.businessVerified && <button className="btn btn-secondary" onClick={() => run(() => api.verifyBusiness(m.id), 'Business verified.')}>Simulate: business verified</button>}
        {m.phoneNumberId && (['GREEN', 'YELLOW', 'RED'] as Quality[]).filter((q) => q !== m.quality).map((q) =>
          <button key={q} className="btn btn-secondary" onClick={() => run(() => api.setQuality(m.id, q), `Quality rating: ${QUALITY_LABEL[q]}.`)}>Simulate: quality {QUALITY_LABEL[q].toLowerCase()}</button>)}
        {['invited', 'registering'].includes(m.state) && <button className="btn btn-secondary" onClick={() => run(() => api.fail(m.id, 'the number is still registered on the WhatsApp app'), 'Setup failed.')}>Simulate: setup fails</button>}
      </div>
    </section>}

    <section className="panel" aria-labelledby="api-hist"><div className="panel-head"><h2 id="api-hist" className="h2">History</h2></div>
      <ul className="fig-list">{m.history.map((h, i) => <li className="fig-row" key={i}><span className="fig-label">{h.text}<span className="sub">{timeText(h.at)}</span></span></li>)}</ul></section>

    {renaming && <RenameDialog current={m.displayName} onClose={() => setRenaming(false)} onSave={(v) => { api.renameDisplay(m.id, v); setRenaming(false); toast('Display name sent for review.'); }} />}
    {confirmRemove && <Dialog title={`Remove ${m.ownerName}?`} onClose={() => setConfirmRemove(false)}>
      <p>The number leaves {network.name}. In the real flow 3Dolphins stops receiving its messages; the number stays on the WhatsApp Business Platform in the owner’s Meta business portfolio until they move it.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirmRemove(false)}>Cancel</button>
        <button className="btn btn-primary btn-danger" onClick={() => { api.remove(m.id); setConfirmRemove(false); nav(`/n/${networkId}/board`); }}>Remove</button></div></Dialog>}
    {node}
  </section>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="set-row"><span className="set-text"><span className="set-label">{label}</span>{hint && <span className="hint">{hint}</span>}</span><span className="set-control">{children}</span></div>;
}

function RenameDialog({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(current); const [error, setError] = useState<string | null>(null);
  return <Dialog title="Change the display name" onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); try { onSave(v); } catch (err) { setError(err instanceof ApiNumError ? err.message : 'Could not save.'); } }}>
    <div className="field"><label htmlFor="dn">Display name</label><input id="dn" value={v} onChange={(e) => setV(e.target.value)} /><p className="hint">Meta reviews the new name again.</p></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary">Send for review</button></div></form></Dialog>;
}

/**
 * What the owner sees on their invitation link for an API number (concept preview inside the console). The real page is the
 * public /i/:token page with Meta's standard Embedded Signup (no Coexistence feature type).
 */
export function ApiOwnerPreview() {
  const { networkId, network } = useNet(); const { memberId = '' } = useParams(); const { me } = useMe();
  const api = useApiNumbers(networkId, actorOf(me)); const nav = useNavigate();
  const m = api.db.members.find((x) => x.id === memberId);
  const [step, setStep] = useState(m && m.state === 'registering' ? 4 : 1); const [agree, setAgree] = useState(false); const [deleted, setDeleted] = useState(false);
  const [phone, setPhone] = useState(m?.phone || ''); const [pin, setPin] = useState(''); const [pin2, setPin2] = useState(''); const [error, setError] = useState<string | null>(null);
  useTitle(`Owner page preview · ${network.name} · 3Dolphins`);
  if (!m) return <section className="page"><p>This number is not in {network.name}.</p></section>;
  const back = `/n/${networkId}/api-numbers/${m.id}`;
  const fromApp = m.numberSource === 'from_app';
  return <section className="page owner-preview">
    <nav className="crumbs"><Link to={back}>{m.ownerName}</Link><span aria-hidden="true"> / </span>Owner page preview</nav>
    <p className="alert alert-info"><Icon name="eye" />Preview of the page {m.ownerEmail} opens from the invitation. <Concept /></p>
    <div className="owner-card">
      <p className="step-of">Step {Math.min(step, 4)} of 4</p>
      {step === 1 && <>
        <h1 className="h1">Connect {m.displayName} to {network.name}</h1>
        <p>Your number will run on the WhatsApp Business Platform, and {network.name} answers your customers through 3Dolphins. Have these ready:</p>
        <ul className="check-list">
          <li>A Facebook account that can manage your business on Meta, or create one on the way.</li>
          <li>The phone with {m.phone || 'the number'} nearby, to receive the verification code by SMS or call.</li>
          <li>A 6-digit PIN you choose, to protect the number.</li>
        </ul>
        {fromApp && <div className="alert alert-warning"><Icon name="alert" /><span>This number is on WhatsApp today. Before you continue, delete the WhatsApp account on your phone: Settings, Account, Delete account. Your chats stay on the phone and do not move.</span></div>}
        {fromApp && <label className="check"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} />I deleted the WhatsApp account on my phone.</label>}
        <div className="row-end"><button className="btn btn-primary" disabled={fromApp && !deleted} onClick={() => setStep(2)}>Continue</button></div>
      </>}
      {step === 2 && <>
        <h1 className="h1">Before you connect</h1>
        <ul className="check-list">
          <li>{network.name} and 3Dolphins can read and answer the messages of this number.</li>
          <li>The number is used only through 3Dolphins; the WhatsApp Business app cannot use it at the same time.</li>
          <li>Messages are charged at Meta’s WhatsApp Business Platform prices.</li>
        </ul>
        <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />I agree to connect my number.</label>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setStep(1)}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={!agree} onClick={() => setStep(3)}>Continue with Facebook</button></div>
      </>}
      {step === 3 && <>
        <h1 className="h1">Meta’s signup window</h1>
        <p className="muted">In the real flow Meta’s window opens here. The owner:</p>
        <ol className="check-list">
          <li>Signs in with Facebook and chooses or creates the business portfolio.</li>
          <li>Creates the WhatsApp Business Account and its display name (“{m.displayName}”).</li>
          <li>Adds the number and enters the code Meta sends to it.</li>
        </ol>
        <div className="field"><label htmlFor="op-phone">Number the owner adds</label><input id="op-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+62 812 0000 0000" /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setStep(2)}><Icon name="back" />Back</button>
          <button className="btn btn-primary" onClick={() => { setError(null); if (!phone.replace(/\D/g, '')) return setError('Enter the number.'); try { api.ownerSignedUp(m.id, phone); setStep(4); } catch (e) { setError(e instanceof ApiNumError ? e.message : 'Could not continue.'); } }}>Simulate: finish Meta signup</button></div>
      </>}
      {step === 4 && <form onSubmit={(e) => { e.preventDefault(); setError(null);
        if (pin !== pin2) return setError('The two PINs are not the same.');
        try { api.setPin(m.id, pin); setStep(5); } catch (err) { setError(err instanceof ApiNumError ? err.message : 'Could not register the number.'); } }}>
        <h1 className="h1">Choose your PIN</h1>
        <p>Six digits that protect your number on WhatsApp (two-step verification). Keep it somewhere safe; Meta asks for it if the number is registered again.</p>
        <div className="grid-2"><div className="field"><label htmlFor="op-pin">PIN</label><input id="op-pin" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></div>
          <div className="field"><label htmlFor="op-pin2">PIN again</label><input id="op-pin2" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} /></div></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="row-end"><button className="btn btn-primary" disabled={pin.length !== 6}>Connect the number</button></div>
      </form>}
      {step === 5 && <>
        <h1 className="h1">Your number is connected</h1>
        <p>{network.name} can now answer your customers. Meta is reviewing the display name “{m.displayName}”; until then customers see the number.</p>
        <div className="row-end"><button className="btn btn-primary" onClick={() => nav(back)}>Back to {m.ownerName}</button></div>
      </>}
    </div>
  </section>;
}
