// C10 Settings with People and History (AC-NET-14, -22 to -25, -28 to -32, -37 to -42; AC-PRV-24, -48; DT-12 rows 2 to 7, 17 to 20).
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from './common';
import { Icon } from '../components/icons';
import { CopyLink } from '../components/CopyLink';

interface S { name: string; sendingSystem: string | null; support: string; language: string; holdMinutes: number; sendRule: boolean; takeovers: boolean; unansweredHours: number; contentAccess: string; consoleReplies: boolean; canEdit: boolean }
type Editable = Omit<S, 'name' | 'sendingSystem' | 'support' | 'canEdit'>;

export function Settings() {
  const { networkId, network, role } = useNet(); useTitle(`${network.name} · Settings · 3Dolphins`);
  const { data, failed, reload } = useLoad<S>(`/api/console/networks/${networkId}/settings`);
  const [draft, setDraft] = useState<Editable | null>(null); const { toast, node } = useToast();
  useEffect(() => { if (data) { const { name: _n, sendingSystem: _s, support: _p, canEdit: _c, ...rest } = data; setDraft(rest); } }, [data]);
  if (failed) return <LoadError view="settings" retry={reload} />;
  if (!data || !draft) return <Loading />;
  const ro = !data.canEdit;
  const dirty = (Object.keys(draft) as (keyof Editable)[]).some((k) => draft[k] !== data[k]); // AC-NET-41
  const save = async () => { try { await api('PATCH', `/api/console/networks/${networkId}/settings`, draft); toast('Settings saved.'); reload(); } catch { toast('Settings were not saved. Try again.'); } };
  const set = <K extends keyof Editable>(k: K, v: Editable[K]) => setDraft({ ...draft, [k]: v });
  const Row = ({ id, label, help, children }: { id?: string; label: string; help?: React.ReactNode; children: React.ReactNode }) => (
    <div className="set-row"><div className="set-text"><label className="set-label" htmlFor={id}>{label}</label>{help && <div className="hint">{help}</div>}</div><div className="set-control">{children}</div></div>);
  const Switch = ({ k, label, help, locked }: { k: 'sendRule' | 'takeovers' | 'consoleReplies'; label: string; help?: string; locked?: string }) => (
    <Row id={k} label={label} help={<>{help}{locked && <p className="reason">{locked}</p>}</>}>
      <label className="toggle"><input id={k} type="checkbox" role="switch" checked={draft[k]} disabled={ro || !!locked} onChange={(e) => set(k, e.target.checked)} /><span aria-hidden="true" /></label>
    </Row>); // AC-NET-25: the reason keeps full colour, only the control dims
  return (
    <section className="page">
      <header className="page-header"><div><h1 className="h1">Settings</h1><p className="muted">{data.name}</p></div>
        {!ro && <div className="row">{dirty && <span className="unsaved">Unsaved changes</span>}<button className="btn btn-primary btn-lg" disabled={!dirty} onClick={save}>Save changes</button></div>}</header>
      {ro && <p className="alert alert-info"><Icon name="alert" />Only an admin can change these settings.</p>}
      <section className="panel" aria-labelledby="s-gen"><h2 id="s-gen" className="h2">General</h2>
        <Row id="lang" label="Language for owners and the daily email"><select id="lang" disabled={ro} value={draft.language} onChange={(e) => set('language', e.target.value)}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select></Row>
        <Row label="Sending system" help={role === 'admin' ? `Set by 3Dolphins. To change it, contact ${data.support}.` : undefined}><span className="badge">{data.sendingSystem || 'None'}</span></Row>
      </section>
      <section className="panel" aria-labelledby="s-auto"><h2 id="s-auto" className="h2">Automation</h2>
        <Switch k="sendRule" label="Hold automation while a person has the conversation" />
        <Switch k="takeovers" label="Agents may take over from the owner" locked={!draft.sendRule ? 'Takeovers apply only while automation is held.' : undefined} />
        <Row id="hold" label="Hold for" help={(draft.holdMinutes < 15 || draft.holdMinutes > 1440) ? <span className="field-error">Enter a number from 15 to 1,440.</span> : 'Minutes'}>
          <input id="hold" className="num-input" type="number" min={15} max={1440} disabled={ro} value={draft.holdMinutes} onChange={(e) => set('holdMinutes', Number(e.target.value))} /></Row>
        <Switch k="consoleReplies" label="Admins and managers may reply from the console" help="Admins and managers who opened a chat with a reason can reply inside WhatsApp's 24-hour window. A reply holds automation like an agent's, and the salesperson's phone still wins." />
      </section>
      <section className="panel" aria-labelledby="s-fu"><h2 id="s-fu" className="h2">Follow-up</h2>
        <Row id="un" label="Unanswered after" help={(draft.unansweredHours < 1 || draft.unansweredHours > 72) ? <span className="field-error">Enter a number from 1 to 72.</span> : 'Hours'}>
          <input id="un" className="num-input" type="number" min={1} max={72} disabled={ro} value={draft.unansweredHours} onChange={(e) => set('unansweredHours', Number(e.target.value))} /></Row>
      </section>
      <section className="panel" aria-labelledby="s-pr"><h2 id="s-pr" className="h2">Privacy</h2>
        <Row id="ca" label="Message content" help={draft.contentAccess === 'never' ? 'Admins and managers will not be able to open any conversation. Events to the sending system continue.' : undefined}>
          <select id="ca" disabled={ro} value={draft.contentAccess} onChange={(e) => set('contentAccess', e.target.value)}><option value="with_reason">Open with a reason</option><option value="never">Never</option></select></Row>
      </section>
      {role === 'admin' && <People networkId={networkId} network={network.name} toast={toast} />}
      {role === 'admin' && <History networkId={networkId} />}
      {node}
    </section>
  );
}

function People({ networkId, network, toast }: { networkId: string; network: string; toast: (m: string) => void }) {
  const { data, reload } = useLoad<{ rows: { id: number; email: string; name: string | null; role: string; status: string; onlyActiveAdmin: boolean }[] }>(`/api/console/networks/${networkId}/people`);
  const [adding, setAdding] = useState(false); const [email, setEmail] = useState(''); const [role, setRole] = useState(''); const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: number; email: string; role: string } | null>(null);
  const [linkFor, setLinkFor] = useState<{ id: number; email: string } | null>(null);
  const showLinks = !!useLoad<{ showLinks: boolean }>('/api/console/config').data?.showLinks;
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    try { await api('POST', `/api/console/networks/${networkId}/people`, { email, role }); toast(`Invitation sent to ${email}.`); setAdding(false); setEmail(''); setRole(''); reload(); }
    catch (err) { const x = err as ApiError; setError(x.code === 'invalid_email' ? 'Enter a valid email address.' : x.message); }
  };
  return <section className="panel panel-flush"><div className="row-between panel-pad"><h2 className="h2">People</h2><button className="btn btn-secondary" onClick={() => setAdding(true)}><Icon name="plus" />Add person</button></div>
    {!data ? <Loading /> : <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{data.rows.map((p) => <tr key={p.id}><td><span className="who"><span className="avatar sm" aria-hidden="true">{(p.name || p.email)[0].toUpperCase()}</span><span>{p.name && <span className="block">{p.name}</span>}<span className={p.name ? 'sub' : ''}>{p.email}</span></span></span></td><td>{p.role === 'admin' ? 'Admin' : 'Manager'}</td><td><span className={`badge ${p.status === 'active' ? 'badge-connected' : ''}`}>{p.status === 'active' ? 'Active' : 'Invited'}</span></td>
        <td className="row">{p.status === 'invited' && showLinks && <button className="btn btn-secondary btn-sm" onClick={() => setLinkFor(p)}><Icon name="link" />Copy link</button>}{p.status === 'invited' && <button className="btn btn-secondary btn-sm" onClick={async () => { await api('POST', `/api/console/networks/${networkId}/people/${p.id}/resend`).then(() => toast(`New invitation sent to ${p.email}. The earlier link no longer works.`), (e) => toast((e as ApiError).message)); }}>Resend invitation</button>}
          <button className="btn btn-secondary btn-sm" aria-disabled={p.onlyActiveAdmin || undefined} title={p.onlyActiveAdmin ? `You are the only admin of ${network}. Add another admin before you remove yourself.` : undefined}
            onClick={() => !p.onlyActiveAdmin && setRemoving(p)}>Remove</button>{p.onlyActiveAdmin && <span className="reason">You are the only admin of {network}. Add another admin before you remove yourself.</span>}</td></tr>)}</tbody></table></div>}
    {adding && <Dialog title="Add person" onClose={() => setAdding(false)}><form className="stack" onSubmit={add}>
      <div className="field"><label htmlFor="pe">Email</label><input id="pe" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div className="field"><label htmlFor="pr">Role</label><select id="pr" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Choose a role</option><option value="admin">Admin</option><option value="manager">Manager</option></select></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={!role}>Add and send invitation</button></div></form></Dialog>}
    {linkFor && <Dialog title={`Invitation link for ${linkFor.email}`} onClose={() => setLinkFor(null)}>
      <p>Anyone with this link can set this person's password, so send it only to {linkFor.email}.</p>
      <CopyLink path={`/api/console/networks/${networkId}/people/${linkFor.id}/link`} label="Show and copy link" />
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setLinkFor(null)}>Done</button></div></Dialog>}
    {removing && <Dialog title="Remove" onClose={() => setRemoving(null)}><p>Remove {removing.email} as {removing.role === 'admin' ? 'an admin' : 'a manager'} of {network}? They lose access at once.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setRemoving(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={async () => { await api('DELETE', `/api/console/networks/${networkId}/people/${removing.id}`).catch((e) => toast((e as ApiError).message)); setRemoving(null); reload(); }}>Remove</button></div></Dialog>}
  </section>;
}

function History({ networkId }: { networkId: string }) {
  const { data, failed, reload } = useLoad<{ rows: { at: string; who: string; what: string; before: string | null; after: string | null }[] }>(`/api/console/networks/${networkId}/history`);
  if (failed) return <LoadError view="settings" retry={reload} />;
  return <section className="panel panel-flush"><div className="panel-pad"><h2 className="h2">History</h2></div>{!data ? <Loading /> : data.rows.length === 0 ? <p className="empty">No changes yet.</p> :
    <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Time</th><th>Who</th><th>Change</th><th>Before</th><th>After</th></tr></thead>
      <tbody>{data.rows.map((r, i) => <tr key={i}><td>{timeText(r.at)}</td><td>{r.who}</td><td>{r.what}</td><td>{r.before ?? 'None'}</td><td>{r.after ?? 'None'}</td></tr>)}</tbody></table></div>}</section>;
}
