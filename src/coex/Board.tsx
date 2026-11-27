// C02 Board and C03 Member page (AC-HLT-01 to -31, AC-NET-03, -10, -12, -13, -16; DT-12 rows 12 to 16, 21 to 23). Filters live in the
// page address (AC-PRV-56).
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { StatCard } from '../components/ui/stat-card-clean';
import { Icon } from '../components/icons';
import { Select } from '../components/Select';
import { CopyLink } from '../components/CopyLink';
import { Capabilities } from './Capabilities';
import { ApiCapabilities, ApiDetails, TypeChoice, type ConnectionType } from '../apinum/choice';
import { useApiNumbers } from '../apinum/store';
import { ApiNumbersPanel } from '../apinum/pages';
import { downloadCsv, LoadError, Loading, STATE, useLoad, useNet, useTitle, useToast } from './common';
import { useMe } from '../auth/session';

interface Row { id: string; owner_name: string; owner_email: string; branch: string | null; number: string | null; state: string; risk: string; phone_activity: string | null;
  reminders_sent: number; last_invited_at: string; contacts_state: string; contacts_count: number; history_state: string; history_progress: number; history_declined: boolean;
  number_not_found: boolean; at_risk_email_at: string | null; needs_action: boolean }
interface BoardData { rows: Row[]; counts: { byState: Record<string, number>; byRisk: Record<string, number> }; statusLine: { total: number; connected: number; needsAction?: number }; branches: string[] }

const daysAgo = (iso: string | null) => { if (!iso) return ''; const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`; };
const syncText = (r: Row) => (r.contacts_state === 'not_started' ? 'Contacts requested · History not started' : `Contacts ${r.contacts_count} · ${r.history_declined ? 'History declined' : `History ${r.history_progress}%`}`);

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
const tone = (id: string) => `tone-${[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 4}`;

/** Contacts and history of a syncing or connected member, as a count and a small progress bar. */
function SyncCell({ r }: { r: Row }) {
  if (!['syncing', 'connected'].includes(r.state)) return <span className="muted">None</span>;
  if (r.contacts_state === 'not_started') return <span className="sub">{syncText(r)}</span>;
  return <div className="sync-cell">
    <span className="sync-line"><Icon name="user" size={12} />Contacts {r.contacts_count}</span>
    {r.history_declined ? <span className="sync-line muted">History declined</span>
      : <span className="sync-line"><span className="mini-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, r.history_progress))}%` }} /></span>History {r.history_progress}%</span>}
  </div>;
}

export function Board() {
  const { networkId, role, network } = useNet(); const { me } = useMe();
  useTitle(`${network.name} · Board · 3Dolphins`);
  const [q, setQ] = useSearchParams(); const nav = useNavigate();
  const qs = q.toString();
  const { data, failed, reload } = useLoad<BoardData>(`/api/console/networks/${networkId}/board${qs ? `?${qs}` : ''}`);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<{ owner: string; id: string } | null>(null);
  const showLinks = !!useLoad<{ showLinks: boolean }>('/api/console/config').data?.showLinks;
  const { toast, node } = useToast();
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n); };
  if (failed) return <LoadError view="the board" retry={reload} />;
  if (!data) return <Loading />;
  const s = data.statusLine;
  const line = s.total ? `${s.connected} of ${s.total} ${s.total === 1 ? 'member' : 'members'} connected${s.needsAction ? ` · ${s.needsAction === 1 ? '1 needs your action' : `${s.needsAction} need your action`}` : ''}` : null; // MSG-120
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Board</h1>{line ? <div className="status-wrap"><p className="status-line">{line}</p>
          <span className="progress" role="img" aria-label={`${Math.round((s.connected / s.total) * 100)}%`}><span style={{ width: `${(s.connected / s.total) * 100}%` }} /></span></div> : null}</div>
        <div className="row">
          <button className="btn btn-secondary" onClick={() => downloadCsv(`/api/console/networks/${networkId}/board.csv?${qs}`, 'board.csv')}><Icon name="download" />Export CSV</button>
          {role === 'admin' && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add member</button>}
        </div>
      </header>
      {s.total > 0 && <div className={`kpis ${s.needsAction !== undefined ? 'kpis-5' : 'kpis-4'}`}>
        <StatCard label="Connected" icon={<Icon name="check" />} value={`${s.connected} of ${s.total}`} onClick={() => set('state', 'connected')} selected={q.get('state') ? q.get('state') === 'connected' : undefined} />
        {s.needsAction !== undefined && <StatCard label="Need your action" icon={<Icon name="alert" />} value={s.needsAction} footer="Sync missed, disconnected, or invitation not used" />}
        <StatCard label="At risk" icon={<Icon name="clock" />} value={data.counts.byRisk.at_risk} onClick={() => set('risk', 'at_risk')} selected={q.get('risk') ? q.get('risk') === 'at_risk' : undefined} />
        <StatCard label="Critical" icon={<Icon name="alert" />} value={data.counts.byRisk.critical} onClick={() => set('risk', 'critical')} selected={q.get('risk') ? q.get('risk') === 'critical' : undefined} />
        <StatCard label="Invited" icon={<Icon name="link" />} value={data.counts.byState.invited || 0} onClick={() => set('state', 'invited')} selected={q.get('state') ? q.get('state') === 'invited' : undefined} />
      </div>}
      <section className="panel panel-flush">
      <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
        <span className="filter-icon" aria-hidden="true"><Icon name="filter" /></span>
        <Select variant="filter" label="State" aria-label="State" value={q.get('state') || ''} onChange={(v) => set('state', v)}
          options={[{ value: '', label: 'All states' }, ...Object.entries(STATE).map(([k, v]) => ({ value: k, label: v, meta: data.counts.byState[k] || 0 }))]} />
        <Select variant="filter" label="Risk" aria-label="Risk" value={q.get('risk') || ''} onChange={(v) => set('risk', v)}
          options={[{ value: '', label: 'Any risk' }, { value: 'at_risk', label: 'At risk', meta: data.counts.byRisk.at_risk || 0 }, { value: 'critical', label: 'Critical', meta: data.counts.byRisk.critical || 0 }]} />
        <Select variant="filter" label="Branch" aria-label="Branch" value={q.get('branch') || ''} onChange={(v) => set('branch', v)}
          options={[{ value: '', label: 'All branches' }, ...data.branches.map((b) => ({ value: b, label: b })), { value: '__none', label: 'No branch' }]} />
        {q.toString() && <button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button>}
        <span className="filter-count" aria-live="polite">{data.rows.length === 1 ? '1 member' : `${data.rows.length} members`}</span>
      </div>
      {data.rows.length === 0 ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name={q.toString() ? 'filter' : 'user'} size={20} /></span>
        {q.toString() ? <><strong>No members match these filters.</strong><button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button></>
          : <><strong>No members yet.</strong><p>{role === 'admin' ? 'Add members one by one.' : "The network's admins add them."}</p></>}</div> : (
        <div className="table-wrap"><table className="table table-flat board-table">
          <thead><tr><th>Owner</th><th>Number</th><th>State</th><th>Sync</th><th>Phone activity</th><th>Risk</th></tr></thead>
          <tbody>{data.rows.map((r) => (
            <tr key={r.id} className={`row-click${r.needs_action ? ' row-attention' : ''}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) nav(`/n/${networkId}/members/${r.id}`); }}>
              <td><span className="who"><span className={`avatar initials ${tone(r.id)}`} aria-hidden="true">{initials(r.owner_name)}</span>
                <span><Link className="owner-link" to={`/n/${networkId}/members/${r.id}`}>{r.owner_name}</Link><span className="sub">{r.branch || 'No branch'}</span></span></span></td>
              <td className="nowrap">{r.number ? <span className="mono">{r.number}</span> : <span className="muted">None</span>}</td>
              <td><span className={`badge badge-${r.state}`}>{STATE[r.state]}</span>
                {r.state === 'invited' && <div className="sub">{`Invited ${daysAgo(r.last_invited_at).toLowerCase()}${r.reminders_sent ? ` · ${r.reminders_sent === 1 ? '1 reminder sent' : `${r.reminders_sent} reminders sent`}` : ''}`}</div>}
                {r.number_not_found && <div className="sub">Number not found</div>}{r.state === 'sync_missed' && <div className="sub">Owner must disconnect and connect again</div>}</td>
              <td><SyncCell r={r} /></td>
              <td>{r.state === 'connected' ? <span className={`activity activity-${r.risk}`}><span className="dot" aria-hidden="true" />{daysAgo(r.phone_activity)}</span> : <span className="muted">None</span>}</td>
              <td>{r.risk !== 'none' && r.state === 'connected' ? <><span className={`badge badge-${r.risk}`}>{r.risk === 'critical' ? 'Critical' : 'At risk'}</span>
                {r.at_risk_email_at && <div className="sub">Owner asked to open the app · {timeText(r.at_risk_email_at)}</div>}</> : <span className="muted">None</span>}</td>
            </tr>))}</tbody></table></div>)}
        <p className="note panel-note"><Icon name="alert" />Risk flags are an estimate. We can see messages sent from the phone, not whether the app was opened.</p>
      </section>
      <ApiNumbersPanel networkId={networkId} />
      {adding && <AddMember networkId={networkId} actor={me.account.name || me.account.email} onClose={() => setAdding(false)} onAdded={(owner, id) => {
        setAdding(false); toast(`${owner} added and invited.`); reload(); if (showLinks) setAdded({ owner, id }); }}
        onAddedApi={(owner, id) => { setAdding(false); toast(`${owner} added and invited (concept).`); nav(`/n/${networkId}/api-numbers/${id}`); }} />}
      {added && <Dialog title={`${added.owner} added and invited.`} onClose={() => setAdded(null)}>
        <p>The invitation email is on its way. You can also send this link yourself, for example by WhatsApp.</p>
        <CopyLink path={`/api/console/networks/${networkId}/members/${added.id}/link`} />
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setAdded(null)}>Done</button></div></Dialog>}
      {node}
    </section>
  );
}

export function AddMember({ networkId, onClose, onAdded, onAddedApi, actor = 'An admin' }: { networkId: string; onClose: () => void; onAdded: (owner: string, id: string) => void;
  onAddedApi?: (owner: string, id: string) => void; actor?: string }) {
  const [f, setF] = useState({ ownerName: '', ownerEmail: '', branch: '', phone: '' }); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  // Concept: how the number connects comes first when the network allows both types (WhatsApp Business app or Business API)
  const apinum = useApiNumbers(networkId, actor); const allowed = apinum.db.allowed; const both = allowed.coexistence && allowed.api;
  const [type, setType] = useState<ConnectionType>(allowed.coexistence ? 'coexistence' : 'api');
  const [step, setStep] = useState<'type' | 'capabilities' | 'details' | 'api-caps' | 'api-details'>(both ? 'type' : allowed.coexistence ? 'capabilities' : 'api-caps'); // what connecting means comes first, then who to invite
  const total = both ? 3 : 2; const n = (i: number) => `Step ${both ? i + 1 : i} of ${total}`;
  if (step === 'type') return <Dialog title="Add member" wide onClose={onClose}>
    <p className="step-of">Step 1 of 3 · How the number connects</p>
    <TypeChoice value={type} onChange={setType} allowed={allowed} />
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => setStep(type === 'api' ? 'api-caps' : 'capabilities')}>Continue</button></div>
  </Dialog>;
  if (step === 'api-caps') return <Dialog title="Add member" wide onClose={onClose}>
    <p className="step-of">{n(1)} · What a WhatsApp Business API number gets <span className="badge badge-concept">Concept</span></p>
    <ApiCapabilities />
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={both ? () => setStep('type') : onClose}>{both ? <><Icon name="back" />Back</> : 'Cancel'}</button>
      <button type="button" className="btn btn-primary" onClick={() => setStep('api-details')}>Continue</button></div>
  </Dialog>;
  if (step === 'api-details') return <Dialog title="Add member" onClose={onClose}>
    <p className="step-of">{n(2)} · Owner details <span className="badge badge-concept">Concept</span></p>
    <ApiDetails onBack={() => setStep('api-caps')} onAdd={(m) => { const r = apinum.add(m); (onAddedApi || onAdded)(r.ownerName, r.id); }} />
  </Dialog>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await api<{ id: string }>('POST', `/api/console/networks/${networkId}/members`, f); onAdded(f.ownerName.trim(), r.id); }
    catch (err) { const x = err as ApiError; setError(x.code === 'invite_limit' ? x.message : x.message); } finally { setBusy(false); }
  };
  if (step === 'capabilities') return <Dialog title="Add member" wide onClose={onClose}>
    <p className="step-of">{n(1)} · What the member's WhatsApp gets</p>
    <Capabilities />
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={both ? () => setStep('type') : onClose}>{both ? <><Icon name="back" />Back</> : 'Cancel'}</button><button type="button" className="btn btn-primary" onClick={() => setStep('details')}>Continue</button></div>
  </Dialog>;
  return <Dialog title="Add member" onClose={onClose}><form className="stack" onSubmit={submit}>
    <p className="step-of">{n(2)} · Owner details</p>
    {(['ownerName:Owner name', 'ownerEmail:Owner email', 'branch:Branch (optional)', 'phone:WhatsApp Business number (optional)'] as const).map((x) => { const [k, l] = x.split(':') as [keyof typeof f, string];
      return <div className="field" key={k}><label htmlFor={k}>{l}</label><input id={k} type={k === 'ownerEmail' ? 'email' : 'text'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required={k === 'ownerName' || k === 'ownerEmail'} /></div>; })}
    <p className="hint">The owner receives the invitation email right away.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep('capabilities')}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>Add and invite</button></div>
  </form></Dialog>;
}

interface MemberData { member: Row & { disconnectReasonText: string | null; failed_step: string | null; phone_activity_at: string | null; connected_at: string | null }; history: { at: string; kind: string; before: string | null; after: string | null; reason: string | null }[]; link: { created_at: string; expires_at: string; replaced_at: string | null } | null }

export function Member() {
  const { networkId, role, network } = useNet(); const { memberId = '' } = useParams();
  const { data, failed, reload } = useLoad<MemberData>(`/api/console/networks/${networkId}/members/${memberId}`);
  const [confirm, setConfirm] = useState<'resend' | 'remove' | null>(null); const [removedText, setRemovedText] = useState<string | null>(null);
  const showLinks = !!useLoad<{ showLinks: boolean }>('/api/console/config').data?.showLinks;
  const { toast, node } = useToast();
  useTitle(data ? `${data.member.owner_name} · ${network.name} · 3Dolphins` : '3Dolphins');
  if (failed) return <LoadError view="the member" retry={reload} />;
  if (!data) return <Loading />;
  const m = data.member; const num = m.number || 'their number';
  const act = async () => {
    if (confirm === 'remove') { await api('DELETE', `/api/console/networks/${networkId}/members/${m.id}`); setRemovedText(`${num} is removed from ${network.name}. To end the connection, the owner opens WhatsApp Business, Settings, Account, Business Platform, and chooses Disconnect Account.`); } // MSG-30
    else { await api('POST', `/api/console/networks/${networkId}/members/${m.id}/resend`); toast(m.state === 'disconnected' ? `Reconnect link sent to ${m.owner_email}.` : `New invitation sent to ${m.owner_email}.`); }
    setConfirm(null); reload();
  };
  const emails = data.history.filter((x) => x.kind === 'email');
  const syncState = (k: 'contacts' | 'history') => k === 'contacts'
    ? (m.contacts_state === 'received' ? `Received · ${m.contacts_count}` : m.contacts_state === 'requested' ? 'Requested' : 'Not started')
    : (m.history_state === 'declined' ? 'Declined' : m.history_state === 'complete' ? 'Complete' : m.history_state === 'in_progress' ? `In progress · ${m.history_progress}%` : m.history_state === 'requested' ? 'Requested' : 'Not started');
  const KIND: Record<string, string> = { 'MSG-01': 'Invitation', 'MSG-05': 'Invitation reminder', 'MSG-08': 'Sync missed', 'MSG-09': 'Open the app', 'MSG-10': 'Reconnect steps', 'MSG-11': 'Follow-up reminder' };
  return (
    <section className="page">
      <nav className="crumbs"><Link to={`/n/${networkId}/board`}>Board</Link><span aria-hidden="true"> / </span>{m.owner_name}</nav>
      <header className="page-header">
        <div className="who who-lg"><span className="avatar" aria-hidden="true">{m.owner_name[0]}</span>
          <div><h1 className="h1">{m.owner_name}</h1><p className="muted"><span className={`badge badge-${m.state}`}>{STATE[m.state]}</span> {m.number && <span className="nowrap">{m.number}</span>}{m.branch && ` · ${m.branch}`} · {m.owner_email}</p></div></div>
        {role === 'admin' && m.state !== 'removed' && <div className="row">
          <Link className="btn btn-secondary" to={`/n/${networkId}/conversations?member=${m.id}`}><Icon name="chat" />Conversations</Link>
          {['invited', 'sync_missed', 'disconnected'].includes(m.state) && <button className="btn btn-secondary" onClick={() => setConfirm('resend')}><Icon name="link" />{m.state === 'disconnected' ? 'Send reconnect link' : 'Resend invitation'}</button>}
          <button className="btn btn-secondary btn-danger" onClick={() => setConfirm('remove')}>Remove member</button></div>}
      </header>
      {removedText && <p className="alert alert-info" role="status">{removedText}</p>}
      {showLinks && role === 'admin' && ['invited', 'disconnected'].includes(m.state) && <section className="panel link-panel" aria-labelledby="m-link">
        <div><h2 id="m-link" className="h2">{m.state === 'disconnected' ? 'Reconnect link' : 'Invitation link'}</h2>
          <p className="hint">The same link as in the email to {m.owner_email}. Anyone with it can connect this member's number, so send it only to the owner.</p></div>
        <CopyLink key={data.link?.created_at} path={`/api/console/networks/${networkId}/members/${m.id}/link`} label="Show and copy link" /></section>}
      {(m.disconnectReasonText || m.failed_step || m.history_declined) && <div className="alert alert-warning">
        {m.disconnectReasonText && <strong>Reason: {m.disconnectReasonText}</strong>}{m.failed_step && <strong>Failed step: {m.failed_step}</strong>}
        {m.history_declined && <span>The owner chose not to share past chats. Only new messages appear. Past chats can be added only by disconnecting the number in WhatsApp Business and connecting it again.</span>}</div>}
      <div className="kpis kpis-4">
        <StatCard label="Contacts" icon={<Icon name="user" />} value={syncState('contacts')} />
        <StatCard label="History" icon={<Icon name="clock" />} value={syncState('history')} />
        <StatCard label="Phone activity" icon={<Icon name="phone" />} value={m.state === 'connected' ? daysAgo(m.phone_activity_at || m.connected_at) || 'None' : 'None'} />
        <StatCard label="Risk" icon={<Icon name="alert" />} value={m.risk === 'critical' ? 'Critical' : m.risk === 'at_risk' ? 'At risk' : 'None'} />
      </div>
      <div className="dash-grid">
        <section className="panel" aria-labelledby="m-states"><h2 id="m-states" className="h2">State changes</h2>
          <ol className="timeline">{data.history.filter((x) => x.kind === 'state' || x.kind === 'flag').map((x, i) => <li key={i}>
            <span className="tl-dot" aria-hidden="true" /><span><b>{x.before ? `${STATE[x.before] || x.before} to ${STATE[x.after || ''] || x.after}` : `Added: ${STATE[x.after || ''] || x.after}`}</b>
              <span className="sub">{timeText(x.at)}{x.reason ? ` · ${x.reason}` : ''}</span></span></li>)}</ol></section>
        <div className="stack">
          <section className="panel" aria-labelledby="m-inv"><h2 id="m-inv" className="h2">Invitation</h2>
            {data.link ? <p>{new Date(data.link.expires_at) < new Date() ? `Expired ${timeText(data.link.expires_at)}` : `Sent ${timeText(data.link.created_at)} · valid until ${timeText(data.link.expires_at)}${m.reminders_sent ? ` · ${m.reminders_sent === 1 ? '1 reminder sent' : `${m.reminders_sent} reminders sent`}` : ''}`}</p> : <p className="muted">None</p>}</section>
          <section className="panel" aria-labelledby="m-mail"><h2 id="m-mail" className="h2">Emails to the owner</h2>
            {emails.length === 0 ? <p className="muted">None</p> : <ul className="mail-list">{emails.map((e, i) => <li key={i}><span>{KIND[e.reason || ''] || e.reason}<span className="sub">{timeText(e.at)}</span></span>
              <span className={`badge ${e.after === 'sent' ? 'badge-connected' : 'badge-disconnected'}`}>{e.after === 'sent' ? 'Sent' : 'Not delivered'}</span></li>)}</ul>}</section>
        </div>
      </div>
      {confirm && <Dialog title={confirm === 'remove' ? 'Remove member' : m.state === 'disconnected' ? 'Send reconnect link' : 'Send new invitation'} onClose={() => setConfirm(null)}>
        <p>{confirm === 'remove' ? `Remove ${m.owner_name} (${num}) from ${network.name}? From now on no messages are stored for this number. This cannot be undone.`
          : m.state === 'disconnected' ? `Send ${m.owner_name} a new link to reconnect ${num}? The current link stops working.` : `Send a new invitation to ${m.owner_name}? The current link stops working.`}</p>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={act}>{confirm === 'remove' ? 'Remove member' : m.state === 'disconnected' ? 'Send reconnect link' : 'Send new invitation'}</button></div></Dialog>}
      {node}
    </section>
  );
}
