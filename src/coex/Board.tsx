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
import { downloadCsv, LoadError, Loading, STATE, useLoad, useNet, useTitle, useToast } from './common';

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
  if (!['syncing', 'connected'].includes(r.state)) return <span className="muted" aria-label="None">—</span>;
  if (r.contacts_state === 'not_started') return <span className="sub">{syncText(r)}</span>;
  return <div className="sync-cell">
    <span className="sync-line"><Icon name="user" size={12} />Contacts {r.contacts_count}</span>
    {r.history_declined ? <span className="sync-line muted">History declined</span>
      : <span className="sync-line"><span className="mini-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, r.history_progress))}%` }} /></span>History {r.history_progress}%</span>}
  </div>;
}

export function Board() {
  const { networkId, role, network } = useNet();
  useTitle(`${network.name} · Members · 3Dolphins`);
  const [q, setQ] = useSearchParams(); const nav = useNavigate();
  // `needs` and `find` filter in the page; the rest go to the service (AC-PRV-56: filters live in the address).
  const server = new URLSearchParams(q); server.delete('needs'); server.delete('find');
  const qs = server.toString();
  const { data, failed, reload } = useLoad<BoardData>(`/api/console/networks/${networkId}/board${qs ? `?${qs}` : ''}`);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<{ owner: string; id: string } | null>(null);
  const showLinks = !!useLoad<{ showLinks: boolean }>('/api/console/config').data?.showLinks;
  const { toast, node } = useToast();
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setQ(n); };
  /** One summary segment at a time: choosing one clears the others (they are alternative views of the same list). */
  const only = (k: string, v: string) => { const n = new URLSearchParams(); const keep = q.get('find'); if (keep) n.set('find', keep); if (q.get(k) !== v) n.set(k, v); setQ(n); };
  if (failed) return <LoadError view="the members" retry={reload} />;
  if (!data) return <Loading />;
  const s = data.statusLine;
  const find = (q.get('find') || '').trim().toLowerCase();
  const rows = data.rows.filter((r) => (q.get('needs') !== '1' || r.needs_action)
    && (!find || [r.owner_name, r.owner_email, r.branch || '', r.number || ''].some((v) => v.toLowerCase().includes(find))));
  const filtered = !!q.toString();
  const pct = s.total ? Math.round((s.connected / s.total) * 100) : 0;
  const seg = (k: string, v: string, label: string, value: number | string, tone: string, extra?: React.ReactNode) =>
    <button type="button" className={`sum-seg sum-${tone}`} aria-pressed={q.get(k) === v} onClick={() => only(k, v)}>
      <span className="sum-label"><span className="sum-dot" aria-hidden="true" />{label}</span><span className="sum-value">{value}</span>{extra}</button>;
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Members</h1><p className="muted">Salespeople and branches whose WhatsApp Business app is connected to {network.name}.</p></div>
        <div className="row">
          <button className="btn btn-secondary" onClick={() => downloadCsv(`/api/console/networks/${networkId}/board.csv?${qs}`, 'board.csv')}><Icon name="download" />Export</button>
          {role === 'admin' && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add member</button>}
        </div>
      </header>
      {s.total > 0 && <div className="summary" role="group" aria-label="Summary: choose one to filter the list">
        {seg('state', 'connected', 'Connected', `${s.connected} of ${s.total}`, 'ok',
          <span className="sum-bar" role="img" aria-label={`${pct}% connected`}><span style={{ width: `${pct}%` }} /></span>)}
        {s.needsAction !== undefined && seg('needs', '1', 'Need your action', s.needsAction, 'bad')}
        {seg('risk', 'at_risk', 'At risk', data.counts.byRisk.at_risk || 0, 'warn')}
        {seg('risk', 'critical', 'Critical', data.counts.byRisk.critical || 0, 'bad')}
        {seg('state', 'invited', 'Invited', data.counts.byState.invited || 0, 'info')}
      </div>}
      <section className="panel panel-flush">
        <div className="filter-bar panel-toolbar" role="group" aria-label="Filters">
          <label className="search-field"><Icon name="search" /><span className="sr-only">Search members</span>
            <input type="search" placeholder="Search name, email, number or branch" value={q.get('find') || ''} onChange={(e) => set('find', e.target.value)} /></label>
          <Select variant="filter" label="State" aria-label="State" value={q.get('state') || ''} onChange={(v) => set('state', v)}
            options={[{ value: '', label: 'All states' }, ...Object.entries(STATE).map(([k, v]) => ({ value: k, label: v, meta: data.counts.byState[k] || 0 }))]} />
          <Select variant="filter" label="Risk" aria-label="Risk" value={q.get('risk') || ''} onChange={(v) => set('risk', v)}
            options={[{ value: '', label: 'Any risk' }, { value: 'at_risk', label: 'At risk', meta: data.counts.byRisk.at_risk || 0 }, { value: 'critical', label: 'Critical', meta: data.counts.byRisk.critical || 0 }]} />
          {data.branches.length > 0 && <Select variant="filter" label="Branch" aria-label="Branch" value={q.get('branch') || ''} onChange={(v) => set('branch', v)}
            options={[{ value: '', label: 'All branches' }, ...data.branches.map((b) => ({ value: b, label: b })), { value: '__none', label: 'No branch' }]} />}
          {filtered && <button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear</button>}
          <span className="filter-count" aria-live="polite">{rows.length === 1 ? '1 member' : `${rows.length} members`}</span>
        </div>
        {rows.length === 0 ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name={filtered ? 'filter' : 'user'} size={20} /></span>
          {filtered ? <><strong>No members match.</strong><button className="btn-link" onClick={() => setQ(new URLSearchParams())}>Clear filters</button></>
            : <><strong>No members yet.</strong><p>{role === 'admin' ? 'Add a salesperson or branch to connect their WhatsApp Business app.' : "The network's admins add them."}</p>
              {role === 'admin' && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add member</button>}</>}</div> : (
          <div className="table-wrap"><table className="table table-flat board-table">
            <thead><tr><th>Member</th><th>Number</th><th>State</th><th>Contacts and history</th><th>Phone activity</th><th>Risk</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={`row-click${r.needs_action ? ' row-attention' : ''}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) nav(`/n/${networkId}/members/${r.id}`); }}>
                <td><span className="who"><span className={`avatar initials ${tone(r.id)}`} aria-hidden="true">{initials(r.owner_name)}</span>
                  <span className="who-text"><Link className="owner-link" to={`/n/${networkId}/members/${r.id}`}>{r.owner_name}</Link><span className="sub">{r.branch || 'No branch'}</span></span></span></td>
                <td className="nowrap">{r.number ? <span className="mono">{r.number}</span> : <span className="muted" aria-label="None">—</span>}</td>
                <td><span className={`badge badge-${r.state}`}>{STATE[r.state]}</span>
                  {r.state === 'invited' && <span className="sub">{`Invited ${daysAgo(r.last_invited_at).toLowerCase()}${r.reminders_sent ? ` · ${r.reminders_sent === 1 ? '1 reminder' : `${r.reminders_sent} reminders`}` : ''}`}</span>}
                  {r.number_not_found && <span className="sub">Number not found</span>}{r.state === 'sync_missed' && <span className="sub">Must disconnect and connect again</span>}</td>
                <td><SyncCell r={r} /></td>
                <td>{r.state === 'connected' ? <span className={`activity activity-${r.risk}`}><span className="dot" aria-hidden="true" />{daysAgo(r.phone_activity)}</span> : <span className="muted" aria-label="None">—</span>}</td>
                <td>{r.risk !== 'none' && r.state === 'connected' ? <><span className={`badge badge-${r.risk}`}>{r.risk === 'critical' ? 'Critical' : 'At risk'}</span>
                  {r.at_risk_email_at && <span className="sub">Owner emailed {timeText(r.at_risk_email_at)}</span>}</> : <span className="muted" aria-label="None">—</span>}</td>
                <td className="row-go" aria-hidden="true"><Icon name="chevron" size={16} /></td>
              </tr>))}</tbody></table></div>)}
        <p className="note panel-note"><Icon name="alert" />Risk is an estimate: 3Dolphins sees messages sent from the phone, not whether the app was opened.</p>
      </section>
      {adding && <AddMember networkId={networkId} onClose={() => setAdding(false)} onAdded={(owner, id) => {
        setAdding(false); toast(`${owner} added and invited.`); reload(); if (showLinks) setAdded({ owner, id }); }} />}
      {added && <Dialog title={`${added.owner} added and invited.`} onClose={() => setAdded(null)}>
        <p>The invitation email is on its way. You can also send this link yourself, for example by WhatsApp.</p>
        <CopyLink path={`/api/console/networks/${networkId}/members/${added.id}/link`} />
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setAdded(null)}>Done</button></div></Dialog>}
      {node}
    </section>
  );
}

export function AddMember({ networkId, onClose, onAdded }: { networkId: string; onClose: () => void; onAdded: (owner: string, id: string) => void }) {
  const [f, setF] = useState({ ownerName: '', ownerEmail: '', branch: '', phone: '' }); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'capabilities' | 'details'>('capabilities'); // what connecting means comes first, then who to invite
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await api<{ id: string }>('POST', `/api/console/networks/${networkId}/members`, f); onAdded(f.ownerName.trim(), r.id); }
    catch (err) { const x = err as ApiError; setError(x.code === 'invite_limit' ? x.message : x.message); } finally { setBusy(false); }
  };
  if (step === 'capabilities') return <Dialog title="Add member" wide onClose={onClose}>
    <p className="step-of">Step 1 of 2 · What the member's WhatsApp gets</p>
    <Capabilities />
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => setStep('details')}>Continue</button></div>
  </Dialog>;
  return <Dialog title="Add member" onClose={onClose}><form className="stack" onSubmit={submit}>
    <p className="step-of">Step 2 of 2 · Owner details</p>
    {(['ownerName:Owner name', 'ownerEmail:Owner email', 'branch:Branch (optional)', 'phone:WhatsApp Business number (optional)'] as const).map((x) => { const [k, l] = x.split(':') as [keyof typeof f, string];
      return <div className="field" key={k}><label htmlFor={k}>{l}</label><input id={k} type={k === 'ownerEmail' ? 'email' : 'text'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required={k === 'ownerName' || k === 'ownerEmail'} /></div>; })}
    <p className="hint">The owner receives the invitation email right away.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setStep('capabilities')}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>Add and invite</button></div>
  </form></Dialog>;
}

/** What removing a member did on Meta (lib/coex/members.js unlinkOnMeta). */
interface MetaUnlink { at: string; state: 'done' | 'partial' | 'skipped'; reason?: 'never_connected' | 'account_in_use'; steps: { name: string; ok: boolean; error?: string }[] }
const OWNER_STEPS = 'Only the owner can end the number’s own link: in WhatsApp Business, Settings, Account, Business Platform, Disconnect Account.';
const unlinkText = (u: MetaUnlink) => u.state === 'done' ? 'InMotion’s access to this number’s WhatsApp account on Meta has ended: its messages no longer come to 3Dolphins.'
  : u.reason === 'account_in_use' ? 'Access on Meta is kept: another number in 3Dolphins uses the same WhatsApp account.'
  : u.reason === 'never_connected' ? 'The number never connected to Meta, so there is nothing to end there.'
  : 'Meta did not complete every step, so InMotion may still have access on Meta.';
const STEP_NAME = (n: string) => (n === 'webhooks_stopped' ? 'Stop messages to 3Dolphins' : n.startsWith('access_removed') ? 'Remove InMotion’s access' : n);

interface MemberData { member: Row & { disconnectReasonText: string | null; failed_step: string | null; phone_activity_at: string | null; connected_at: string | null; meta_unlink: MetaUnlink | null; meta_unlinked_at: string | null }; history: { at: string; kind: string; before: string | null; after: string | null; reason: string | null }[]; link: { created_at: string; expires_at: string; replaced_at: string | null } | null }

export function Member() {
  const { networkId, role, network } = useNet(); const { memberId = '' } = useParams();
  const { data, failed, reload } = useLoad<MemberData>(`/api/console/networks/${networkId}/members/${memberId}`);
  const [confirm, setConfirm] = useState<'resend' | 'remove' | null>(null); const [removedText, setRemovedText] = useState<string | null>(null); const [retrying, setRetrying] = useState(false);
  const showLinks = !!useLoad<{ showLinks: boolean }>('/api/console/config').data?.showLinks;
  const { toast, node } = useToast();
  useTitle(data ? `${data.member.owner_name} · ${network.name} · 3Dolphins` : '3Dolphins');
  if (failed) return <LoadError view="the member" retry={reload} />;
  if (!data) return <Loading />;
  const m = data.member; const num = m.number || 'their number';
  const act = async () => {
    if (confirm === 'remove') { await api('DELETE', `/api/console/networks/${networkId}/members/${m.id}`); setRemovedText(`${num} is removed from ${network.name}.`); } // MSG-30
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
      <nav className="crumbs"><Link to={`/n/${networkId}/board`}>Members</Link><span aria-hidden="true"> / </span>{m.owner_name}</nav>
      <header className="page-header">
        <div className="who who-lg"><span className="avatar" aria-hidden="true">{m.owner_name[0]}</span>
          <div><h1 className="h1">{m.owner_name}</h1><p className="muted"><span className={`badge badge-${m.state}`}>{STATE[m.state]}</span> {m.number && <span className="nowrap">{m.number}</span>}{m.branch && ` · ${m.branch}`} · {m.owner_email}</p></div></div>
        {role === 'admin' && m.state !== 'removed' && <div className="row">
          <Link className="btn btn-secondary" to={`/n/${networkId}/conversations?member=${m.id}`}><Icon name="chat" />Conversations</Link>
          {['invited', 'sync_missed', 'disconnected'].includes(m.state) && <button className="btn btn-secondary" onClick={() => setConfirm('resend')}><Icon name="link" />{m.state === 'disconnected' ? 'Send reconnect link' : 'Resend invitation'}</button>}
          <button className="btn btn-secondary btn-danger" onClick={() => setConfirm('remove')}>Remove member</button></div>}
      </header>
      {removedText && <p className="alert alert-info" role="status">{removedText}</p>}
      {m.state === 'removed' && m.meta_unlink && <section className={`alert ${m.meta_unlink.state === 'partial' ? 'alert-warning' : 'alert-info'} meta-unlink`} aria-label="On Meta">
        <strong>{unlinkText(m.meta_unlink)}</strong>
        {m.meta_unlink.state === 'partial' && <ul className="unlink-steps">{m.meta_unlink.steps.map((x, i) => <li key={i}>{x.ok ? '✓' : '✗'} {STEP_NAME(x.name)}{x.error ? `: ${x.error}` : ''}</li>)}</ul>}
        {m.meta_unlink.reason !== 'never_connected' && <span>{OWNER_STEPS}</span>}
        {m.meta_unlink.state === 'partial' && role === 'admin' && <button className="btn btn-secondary btn-sm" disabled={retrying}
          onClick={async () => { setRetrying(true); try { const u = await api<MetaUnlink>('POST', `/api/console/networks/${networkId}/members/${m.id}/meta-unlink`); toast(u.state === 'done' ? 'Access on Meta ended.' : 'Meta still did not complete every step.'); } catch { toast('Not done. Try again.'); } setRetrying(false); reload(); }}>Try again</button>}
      </section>}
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
        <p>{confirm === 'remove' ? `Remove ${m.owner_name} (${num}) from ${network.name}? From now on no messages are stored for this number, and InMotion’s access to its WhatsApp account on Meta ends. This cannot be undone. ${OWNER_STEPS}`
          : m.state === 'disconnected' ? `Send ${m.owner_name} a new link to reconnect ${num}? The current link stops working.` : `Send a new invitation to ${m.owner_name}? The current link stops working.`}</p>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={act}>{confirm === 'remove' ? 'Remove member' : m.state === 'disconnected' ? 'Send reconnect link' : 'Send new invitation'}</button></div></Dialog>}
      {node}
    </section>
  );
}
