// C10 Settings with People and History (AC-NET-14, -22 to -25, -28 to -32, -37 to -42; AC-PRV-24, -48; DT-12 rows 2 to 7, 17 to 20).
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Dialog } from '../shell/Shell';
import { timeText } from '../lib/time';
import { LoadError, Loading, useLoad, useNet, useTitle, useToast } from './common';
import { Icon, type IconName } from '../components/icons';
import { useMe } from '../auth/session';
import { ApiNumError, useApiNumbers } from '../apinum/store';
import { Select } from '../components/Select';
import { CopyLink } from '../components/CopyLink';

/** What each "Message content" choice means for admins and managers. Every opening is recorded in the Access log either way. */
const CONTENT_HELP: Record<string, string> = {
  with_reason: 'Admins and managers choose a reason and write a note before reading a conversation. Each opening is recorded in the Access log.',
  without_reason: 'Admins and managers open a conversation with one press, without a reason or note. Each opening is still recorded in the Access log.',
  never: 'Admins and managers will not be able to open any conversation. Events to the sending system continue.',
};
interface S { name: string; sendingSystem: string | null; support: string; language: string; holdMinutes: number; sendRule: boolean; takeovers: boolean; unansweredHours: number; contentAccess: string; consoleReplies: boolean; canEdit: boolean }
type Editable = Omit<S, 'name' | 'sendingSystem' | 'support' | 'canEdit'>;

const SECTIONS: { id: string; label: string; icon: IconName; adminOnly?: boolean }[] = [
  { id: 's-gen', label: 'General', icon: 'gear' }, { id: 's-auto', label: 'Automation', icon: 'bot' }, { id: 's-fu', label: 'Follow-up', icon: 'clock' },
  { id: 's-pr', label: 'Privacy', icon: 'shield' }, { id: 's-conn', label: 'Connection types', icon: 'plug' }, { id: 's-people', label: 'People', icon: 'user', adminOnly: true }, { id: 's-hist', label: 'History', icon: 'history', adminOnly: true },
];

/** One settings card: an icon, a title and its rows (or a table for People and History). */
function Section({ id, icon, title, action, flush, children }: { id: string; icon: IconName; title: string; action?: React.ReactNode; flush?: boolean; children: React.ReactNode }) {
  return <section id={id} className="set-section" aria-labelledby={`${id}-t`}>
    <header className="set-head"><span className="set-head-icon" aria-hidden="true"><Icon name={icon} /></span><h2 id={`${id}-t`} className="h2">{title}</h2>{action && <div className="set-head-action">{action}</div>}</header>
    <div className={flush ? 'set-body-flush' : 'set-body'}>{children}</div>
  </section>;
}
/* Kept outside Settings so an input keeps its focus while the draft changes (a component defined in render remounts every keystroke). */
function Row({ id, label, help, children }: { id?: string; label: string; help?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="set-text"><label className="set-label" htmlFor={id}>{label}</label>{help && <div className="hint">{help}</div>}</div><div className="set-control">{children}</div></div>;
}
function Toggle({ id, label, help, locked, checked, disabled, onChange }: { id: string; label: string; help?: string; locked?: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return <Row id={id} label={label} help={help || locked ? <>{help}{locked && <p className="reason">{locked}</p>}</> : undefined}>
    <label className="toggle"><input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled || !!locked} onChange={(e) => onChange(e.target.checked)} /><span aria-hidden="true" /></label>
  </Row>; // AC-NET-25: the reason keeps full colour, only the control dims
}
function NumberField({ id, value, min, max, unit, disabled, onChange }: { id: string; value: number; min: number; max: number; unit: string; disabled: boolean; onChange: (v: number) => void }) {
  const bad = value < min || value > max;
  return <span className={`num-field${bad ? ' num-field-bad' : ''}`}><input id={id} className="num-input" type="number" min={min} max={max} disabled={disabled} value={value} aria-invalid={bad || undefined} onChange={(e) => onChange(Number(e.target.value))} /><span className="num-unit">{unit}</span></span>;
}

/** The section in view, for the side menu (no scroll handler: an IntersectionObserver on the cards). */
function useInView(ids: string[]) {
  const [current, setCurrent] = useState(ids[0]);
  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target.id, e.isIntersecting));
      const first = ids.find((i) => seen.get(i)); if (first) setCurrent(first);
    }, { rootMargin: '-15% 0px -55% 0px' });
    ids.forEach((i) => { const el = document.getElementById(i); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return [current, setCurrent] as const;
}

export function Settings() {
  const { networkId, network, role } = useNet(); useTitle(`${network.name} · Settings · 3Dolphins`);
  const { data, failed, reload } = useLoad<S>(`/api/console/networks/${networkId}/settings`);
  const [draft, setDraft] = useState<Editable | null>(null); const { toast, node } = useToast();
  const sections = SECTIONS.filter((x) => !x.adminOnly || role === 'admin');
  const [current, setCurrent] = useInView(sections.map((x) => x.id));
  const original = (d: S): Editable => { const { name: _n, sendingSystem: _s, support: _p, canEdit: _c, ...rest } = d; return rest; };
  useEffect(() => { if (data) setDraft(original(data)); }, [data]);
  if (failed) return <LoadError view="settings" retry={reload} />;
  if (!data || !draft) return <Loading />;
  const ro = !data.canEdit;
  const dirty = (Object.keys(draft) as (keyof Editable)[]).some((k) => draft[k] !== data[k]); // AC-NET-41
  const invalid = draft.holdMinutes < 15 || draft.holdMinutes > 1440 || draft.unansweredHours < 1 || draft.unansweredHours > 72;
  const save = async () => { try { await api('PATCH', `/api/console/networks/${networkId}/settings`, draft); toast('Settings saved.'); reload(); } catch { toast('Settings were not saved. Try again.'); } };
  const set = <K extends keyof Editable>(k: K, v: Editable[K]) => setDraft({ ...draft, [k]: v });
  const go = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); setCurrent(id); document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  return (
    <section className="page settings-page">
      <header className="page-header"><div><h1 className="h1">Settings</h1><p className="muted">{data.name}</p></div></header>
      {ro && <p className="alert alert-info"><Icon name="alert" />Only an admin can change these settings.</p>}
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((x) => <a key={x.id} href={`#${x.id}`} aria-current={current === x.id ? 'true' : undefined} onClick={go(x.id)}><Icon name={x.icon} />{x.label}</a>)}
        </nav>
        <div className="settings-main">
          <Section id="s-gen" icon="gear" title="General">
            <Row id="lang" label="Language for owners and the daily email"><Select id="lang" disabled={ro} value={draft.language} onChange={(v) => set('language', v)} options={[{ value: 'id', label: 'Bahasa Indonesia' }, { value: 'en', label: 'English' }]} /></Row>
            <Row label="Sending system" help={role === 'admin' ? `Set by 3Dolphins. To change it, contact ${data.support}.` : undefined}><span className={`badge${data.sendingSystem ? ' badge-syncing' : ''}`}>{data.sendingSystem || 'None'}</span></Row>
          </Section>
          <Section id="s-auto" icon="bot" title="Automation">
            <Toggle id="sendRule" label="Hold automation while a person has the conversation" checked={draft.sendRule} disabled={ro} onChange={(v) => set('sendRule', v)} />
            <Toggle id="takeovers" label="Agents may take over from the owner" locked={!draft.sendRule ? 'Takeovers apply only while automation is held.' : undefined} checked={draft.takeovers} disabled={ro} onChange={(v) => set('takeovers', v)} />
            <Row id="hold" label="Hold for" help={(draft.holdMinutes < 15 || draft.holdMinutes > 1440) ? <span className="field-error">Enter a number from 15 to 1,440.</span> : undefined}>
              <NumberField id="hold" value={draft.holdMinutes} min={15} max={1440} unit="minutes" disabled={ro} onChange={(v) => set('holdMinutes', v)} /></Row>
            <Toggle id="consoleReplies" label="Admins and managers may reply from the console" help="Admins and managers who opened a chat with a reason can reply inside WhatsApp's 24-hour window. A reply holds automation like an agent's, and the salesperson's phone still wins." checked={draft.consoleReplies} disabled={ro} onChange={(v) => set('consoleReplies', v)} />
          </Section>
          <Section id="s-fu" icon="clock" title="Follow-up">
            <Row id="un" label="Unanswered after" help={(draft.unansweredHours < 1 || draft.unansweredHours > 72) ? <span className="field-error">Enter a number from 1 to 72.</span> : undefined}>
              <NumberField id="un" value={draft.unansweredHours} min={1} max={72} unit="hours" disabled={ro} onChange={(v) => set('unansweredHours', v)} /></Row>
          </Section>
          <Section id="s-pr" icon="shield" title="Privacy">
            <Row id="ca" label="Message content" help={CONTENT_HELP[draft.contentAccess]}>
              <Select id="ca" disabled={ro} value={draft.contentAccess} onChange={(v) => set('contentAccess', v)}
                options={[{ value: 'with_reason', label: 'Open with a reason' }, { value: 'without_reason', label: 'Open without a reason' }, { value: 'never', label: 'Never' }]} /></Row>
          </Section>
          <ConnectionTypes networkId={networkId} admin={role === 'admin'} toast={toast} />
          {role === 'admin' && <People networkId={networkId} network={network.name} toast={toast} />}
          {role === 'admin' && <History networkId={networkId} />}
        </div>
      </div>
      {!ro && dirty && <div className="save-bar" role="region" aria-label="Unsaved changes">
        <span className="save-bar-text"><Icon name="alert" />Unsaved changes</span>
        <button className="btn btn-ghost" onClick={() => setDraft(original(data))}>Discard</button>
        <button className="btn btn-on-dark" disabled={invalid} onClick={save}>Save changes</button>
      </div>}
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
  return <Section id="s-people" icon="user" title="People" flush action={<>{data && <span className="count-pill">{data.rows.length}</span>}<button className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}><Icon name="plus" />Add person</button></>}>
    {!data ? <Loading /> : <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{data.rows.map((p) => <tr key={p.id}><td><span className="who"><span className="avatar sm" aria-hidden="true">{(p.name || p.email)[0].toUpperCase()}</span><span>{p.name && <span className="block">{p.name}</span>}<span className={p.name ? 'sub' : ''}>{p.email}</span></span></span></td><td><span className={`role-pill role-${p.role}`}>{p.role === 'admin' ? 'Admin' : 'Manager'}</span></td><td><span className={`badge ${p.status === 'active' ? 'badge-connected' : ''}`}>{p.status === 'active' ? 'Active' : 'Invited'}</span></td>
        <td className="row">{p.status === 'invited' && showLinks && <button className="btn btn-secondary btn-sm" onClick={() => setLinkFor(p)}><Icon name="link" />Copy link</button>}{p.status === 'invited' && <button className="btn btn-secondary btn-sm" onClick={async () => { await api('POST', `/api/console/networks/${networkId}/people/${p.id}/resend`).then(() => toast(`New invitation sent to ${p.email}. The earlier link no longer works.`), (e) => toast((e as ApiError).message)); }}>Resend invitation</button>}
          <button className="btn btn-secondary btn-sm" aria-disabled={p.onlyActiveAdmin || undefined} title={p.onlyActiveAdmin ? `You are the only admin of ${network}. Add another admin before you remove yourself.` : undefined}
            onClick={() => !p.onlyActiveAdmin && setRemoving(p)}>Remove</button>{p.onlyActiveAdmin && <span className="reason">You are the only admin of {network}. Add another admin before you remove yourself.</span>}</td></tr>)}</tbody></table></div>}
    {adding && <Dialog title="Add person" onClose={() => setAdding(false)}><form className="stack" onSubmit={add}>
      <div className="field"><label htmlFor="pe">Email</label><input id="pe" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div className="field"><label htmlFor="pr">Role</label><Select id="pr" placeholder="Choose a role" value={role} onChange={setRole} options={[{ value: 'admin', label: 'Admin' }, { value: 'manager', label: 'Manager' }]} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={!role}>Add and send invitation</button></div></form></Dialog>}
    {linkFor && <Dialog title={`Invitation link for ${linkFor.email}`} onClose={() => setLinkFor(null)}>
      <p>Anyone with this link can set this person's password, so send it only to {linkFor.email}.</p>
      <CopyLink path={`/api/console/networks/${networkId}/people/${linkFor.id}/link`} label="Show and copy link" />
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setLinkFor(null)}>Done</button></div></Dialog>}
    {removing && <Dialog title="Remove" onClose={() => setRemoving(null)}><p>Remove {removing.email} as {removing.role === 'admin' ? 'an admin' : 'a manager'} of {network}? They lose access at once.</p>
      <div className="row-end"><button className="btn btn-secondary" onClick={() => setRemoving(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={async () => { await api('DELETE', `/api/console/networks/${networkId}/people/${removing.id}`).catch((e) => toast((e as ApiError).message)); setRemoving(null); reload(); }}>Remove</button></div></Dialog>}
  </Section>;
}

function History({ networkId }: { networkId: string }) {
  const { data, failed, reload } = useLoad<{ rows: { at: string; who: string; what: string; before: string | null; after: string | null }[] }>(`/api/console/networks/${networkId}/history`);
  if (failed) return <LoadError view="settings" retry={reload} />;
  return <Section id="s-hist" icon="history" title="History" flush>{!data ? <Loading /> : data.rows.length === 0
    ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><Icon name="history" size={20} /></span><strong>No changes yet.</strong></div> :
    <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Time</th><th>Who</th><th>Change</th><th>Before</th><th>After</th></tr></thead>
      <tbody>{data.rows.map((r, i) => <tr key={i}><td className="nowrap muted">{timeText(r.at)}</td><td>{r.who}</td><td className="hist-what">{r.what}</td>
        <td><span className="val val-before">{r.before ?? 'None'}</span></td><td><span className="val val-after">{r.after ?? 'None'}</span></td></tr>)}</tbody></table></div>}</Section>;
}

/** Concept: which connection types admins may choose in Add member. Saved at once, in this browser only (no backend yet). */
function ConnectionTypes({ networkId, admin, toast }: { networkId: string; admin: boolean; toast: (t: string) => void }) {
  const { me } = useMe(); const api = useApiNumbers(networkId, me.account.name || me.account.email); const a = api.db.allowed;
  const flip = (k: 'coexistence' | 'api', v: boolean) => { try { api.setAllowed(k, v); toast('Connection types saved (concept).'); } catch (e) { toast(e instanceof ApiNumError ? e.message : 'Not saved.'); } };
  return <Section id="s-conn" icon="plug" title="Connection types" action={<span className="badge badge-concept">Concept</span>}>
    <Toggle id="ct-coex" label="WhatsApp Business app (Coexistence)" help="The owner keeps the app on the phone. No catalogs or product messages: Meta does not support them for these numbers." checked={a.coexistence} disabled={!admin} onChange={(v) => flip('coexistence', v)} />
    <Toggle id="ct-api" label="WhatsApp Business API" help="The number runs on the WhatsApp Business Platform only, through 3Dolphins. Needed for catalogs and product messages." checked={a.api} disabled={!admin} onChange={(v) => flip('api', v)} />
  </Section>;
}
