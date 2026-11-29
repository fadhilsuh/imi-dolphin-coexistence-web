// The console's frame, shared with CP-9 (OQ-16 d): skip link, side navigation (Menu on a phone), network switch, account menu.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { api } from '../api/client';
import { displayName, useMe } from '../auth/session';
import { Icon, type IconName } from '../components/icons';
import { Select } from '../components/Select';
import { useLoad } from '../coex/common';
import { useLive } from '../coex/live';

type Item = [string, string, IconName];
/** The side navigation, grouped by job (PRODUCT.md, decided 28 Nov 2026). Settings sits apart, at the bottom, with the account. */
const GROUPS: [string, Item[]][] = [
  ['Network', [['board', 'Members', 'board']]],
  ['Inbox', [['conversations', 'Conversations', 'chat'], ['follow-up', 'Follow-up', 'clock']]],
  ['Insights', [['dashboard', 'Dashboard', 'chart'], ['access-log', 'Access log', 'shield']]],
  // 3Dolphins Commerce concept (BRD v0.2): Quality Catalog, Product Messaging, Partner Checkout Router, Conversion Operations.
  ['Commerce', [['commerce', 'Overview', 'grid'], ['commerce/catalogs', 'Catalogs', 'box'], ['commerce/send', 'Send products', 'send'],
    ['commerce/messages', 'Product messages', 'history'], ['commerce/checkout', 'Checkout', 'cart'], ['commerce/connection', 'Meta connection', 'plug']]],
];

/** Where the page sits in the navigation ("Inbox / Conversations"), from the longest matching item; Settings stands alone. */
function crumbOf(pathname: string, networkId: string): [string, string] | null {
  const rest = pathname.replace(`/n/${networkId}/`, '');
  if (rest.startsWith('settings') || rest.startsWith('channels/')) return ['Workspace', 'Settings'];
  let best: [string, string] | null = null; let len = -1;
  for (const [group, items] of GROUPS) for (const [to, label] of items) {
    if ((rest === to || rest.startsWith(`${to}/`)) && to.length > len) { best = [group, label]; len = to.length; }
  }
  if (!best && rest.startsWith('members/')) best = ['Network', 'Members'];
  return best;
}

/** Closes a popover on a press outside it or on Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, close]);
  return ref;
}

interface WaitingRow { id: string; conversation: string; customer: string; startedAt: string; member: { id: string; owner: string; kind?: 'member' | 'channel' } }
interface BoardRow { id: string; owner_name: string; state: string; needs_action: boolean }
const waitedFor = (iso: string) => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
const NEEDS: Record<string, string> = { invited: 'Invitation not used yet', sync_missed: 'Sync missed: must connect again', disconnected: 'Disconnected from the app' };

/**
 * Notifications: what needs a person now, from the service's own lists (no separate feed): customers waiting past the follow-up
 * time (Follow-up), and, for admins, members who need action (Members). Refreshed live and whenever the panel opens.
 */
function Notifications({ networkId, admin }: { networkId: string; admin: boolean }) {
  const [open, setOpen] = useState(false); const close = useCallback(() => setOpen(false), []); const ref = useDismiss(open, close);
  const waiting = useLoad<{ rows: WaitingRow[] }>(`/api/console/networks/${networkId}/follow-up`);
  const board = useLoad<{ rows: BoardRow[] }>(admin ? `/api/console/networks/${networkId}/board` : null);
  useLive(networkId, () => { waiting.reload(); });
  const w = waiting.data?.rows || []; const m = (board.data?.rows || []).filter((r) => r.needs_action);
  const total = w.length + m.length;
  const toggle = () => { if (!open) { waiting.reload(); if (admin) board.reload(); } setOpen(!open); };
  return <div className="pop" ref={ref}>
    <button type="button" className="appbar-btn" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}
      aria-label={total ? `Notifications, ${total} need attention` : 'Notifications'}><Icon name="bell" size={18} />{total > 0 && <span className="badge-count" aria-hidden="true">{total > 9 ? '9+' : total}</span>}</button>
    {open && <div className="pop-panel notif" role="dialog" aria-label="Notifications">
      <header className="notif-head"><h2>Notifications</h2>{total > 0 && <span className="muted">{total} need attention</span>}</header>
      {!total ? <div className="notif-empty"><span className="notif-ok" aria-hidden="true"><Icon name="check" size={18} /></span><strong>You’re all caught up</strong><span className="muted">No customer is waiting and no member needs you.</span></div> : <>
        {w.length > 0 && <section><h3>Customers waiting</h3><ul>{w.slice(0, 5).map((r) => <li key={r.id}><Link to={`/n/${networkId}/follow-up`} onClick={close} className="notif-item">
          <span className="notif-icon is-wait" aria-hidden="true"><Icon name="clock" size={14} /></span>
          <span className="notif-text"><span>Customer {r.customer} is waiting</span><span className="muted">{r.member.kind === 'channel' ? `${r.member.owner} (Business API)` : `${r.member.owner}’s phone`} · {waitedFor(r.startedAt)}</span></span></Link></li>)}</ul>
          {w.length > 5 && <Link className="notif-more" to={`/n/${networkId}/follow-up`} onClick={close}>See all {w.length} in Follow-up</Link>}</section>}
        {m.length > 0 && <section><h3>Members need you</h3><ul>{m.slice(0, 5).map((r) => <li key={r.id}><Link to={`/n/${networkId}/members/${r.id}`} onClick={close} className="notif-item">
          <span className="notif-icon is-member" aria-hidden="true"><Icon name="alert" size={14} /></span>
          <span className="notif-text"><span>{r.owner_name}</span><span className="muted">{NEEDS[r.state] || 'Needs your action'}</span></span></Link></li>)}</ul>
          {m.length > 5 && <Link className="notif-more" to={`/n/${networkId}/board`} onClick={close}>See all {m.length} in Members</Link>}</section>}
      </>}
    </div>}
  </div>;
}

/** The signed-in person: name, email and role, with their own actions. */
function Profile({ role, onRename, onSignOut, settingsTo }: { role: string; onRename: () => void; onSignOut: () => void; settingsTo: string }) {
  const { me } = useMe(); const [open, setOpen] = useState(false); const close = useCallback(() => setOpen(false), []); const ref = useDismiss(open, close);
  const initial = (me.account.name || me.account.email)[0].toUpperCase();
  return <div className="pop" ref={ref}>
    <button type="button" className="profile-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="avatar" aria-hidden="true">{initial}</span><span className="profile-name">{displayName(me)}</span><Icon name="chevron" size={14} /></button>
    {open && <div className="pop-panel profile-menu" role="menu">
      <div className="profile-head"><span className="avatar avatar-lg" aria-hidden="true">{initial}</span>
        <span className="profile-text"><strong>{displayName(me)}</strong><span className="muted">{me.account.email}</span><span className="role-chip">{role === 'admin' ? 'Admin' : 'Manager'}</span></span></div>
      <button role="menuitem" type="button" className="menu-item" onClick={() => { close(); onRename(); }}><Icon name="user" />Change your name</button>
      <Link role="menuitem" className="menu-item" to={settingsTo} onClick={close}><Icon name="gear" />Settings</Link>
      <hr className="menu-sep" />
      <button role="menuitem" type="button" className="menu-item" onClick={onSignOut}><Icon name="out" />Sign out</button>
    </div>}
  </div>;
}

export function NetworkShell() {
  const { networkId = '' } = useParams();
  const { me, reload, setMe } = useMe();
  const nav = useNavigate();
  const [open, setOpen] = useState(false); const [renaming, setRenaming] = useState(false);
  const net = me.networks.find((n) => n.id === networkId);
  const { pathname } = useLocation();
  const crumb = crumbOf(pathname, networkId);
  useEffect(() => { if (!net) nav('/no-access', { replace: true }); }, [net, nav]);
  if (!net) return null;
  const signOut = async () => { await api('POST', '/api/console/auth/sign-out').catch(() => {}); nav('/sign-in?out=1', { replace: true }); };
  return (
    <div className="frame">
      <a className="skip" href="#main">Skip to main content</a>
      <nav className={`side${open ? ' is-open' : ''}`} aria-label="Main">
        <div className="side-top">
          <span className="brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
        </div>
        <div className="net-card">
          <span className="net-avatar" aria-hidden="true">{net.name.slice(0, 1).toUpperCase()}</span>
          <span className="net-text"><span className="net-name">{net.name}</span><span className="net-role">{net.role === 'admin' ? 'Admin' : 'Manager'}</span></span>
          {me.networks.length > 1 && (
            <span className="net-switch"><Select aria-label="Switch network" trigger={<Icon name="swap" />} value={networkId}
              onChange={(v) => nav(v === '__all' ? '/' : `/n/${v}/board`)}
              options={[...me.networks.map((n) => ({ value: n.id, label: n.name })), { value: '__all', label: 'Your networks' }]} /></span>)}
        </div>
        <div className="side-groups">{GROUPS.map(([group, items]) => <section key={group} className="side-group" aria-labelledby={`nav-${group}`}>
          <h2 id={`nav-${group}`} className="side-label">{group}</h2>
          <ul>{items.map(([to, label, icon]) => <li key={to}><NavLink end={to === 'commerce'} to={`/n/${networkId}/${to}`} onClick={() => setOpen(false)}><Icon name={icon} size={18} />{label}</NavLink></li>)}</ul>
        </section>)}</div>
        <div className="side-foot">
          <NavLink className="side-settings" to={`/n/${networkId}/settings`} onClick={() => setOpen(false)}><Icon name="gear" size={18} />Settings</NavLink>
        </div>
      </nav>
      <div className="col">
        <header className="appbar">
          <button type="button" className="appbar-menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Icon name="menu" size={18} /></button>
          <span className="brand appbar-brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
          {crumb && <p className="appbar-crumb"><span>{crumb[0]}</span><Icon name="chevron" size={14} /><strong>{crumb[1]}</strong></p>}
          <div className="appbar-actions">
            <Notifications networkId={networkId} admin={net.role === 'admin'} />
            <Profile role={net.role} onRename={() => setRenaming(true)} onSignOut={signOut} settingsTo={`/n/${networkId}/settings`} />
          </div>
        </header>
        <main id="main" className="content" tabIndex={-1}><Suspense fallback={null}><Outlet context={{ role: net.role, network: net }} /></Suspense></main>
      </div>
      {renaming && <NameDialog current={me.account.name || ''} onClose={() => setRenaming(false)} onSaved={async (name) => { setMe({ ...me, account: { ...me.account, name } }); setRenaming(false); await reload(); }} />}
    </div>
  );
}

function NameDialog({ current, onClose, onSaved }: { current: string; onClose: () => void; onSaved: (n: string) => void }) {
  const [name, setName] = useState(current); const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Enter your name.'); if (name.trim().length > 80) return setError('Use at most 80 characters.');
    await api('PATCH', '/api/console/me', { name: name.trim() }); onSaved(name.trim());
  };
  return <Dialog title="Change your name" onClose={onClose}><form onSubmit={save} className="stack">
    <div className="field"><label htmlFor="nm">Your name</label><input id="nm" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div></form></Dialog>;
}

/** A modal dialog: Escape closes, focus starts inside. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={`dialog${wide ? ' dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="dlg-title"><h2 id="dlg-title" className="h2">{title}</h2>{children}</div></div>;
}

/** The first page after sign-in (AC-PRV-16, -17): one network → its board; several → "Your networks". */
export function Landing() {
  const { me } = useMe(); const nav = useNavigate();
  useEffect(() => { document.title = 'Your networks · 3Dolphins'; if (me.networks.length === 1) nav(`/n/${me.networks[0].id}/board`, { replace: true }); }, [me, nav]);
  if (me.networks.length === 0) return <NoNetwork />;
  return <div className="auth-page"><main id="main" className="landing">
    <span className="brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
    <h1 className="h1">Your networks</h1>
    <p className="side-label">Coexistence</p>
    <ul className="net-list">{me.networks.map((n) => <li key={n.id}><NavLink to={`/n/${n.id}/board`} className="net-card net-link">
      <span className="net-avatar" aria-hidden="true">{n.name[0].toUpperCase()}</span>
      <span className="net-text"><span className="net-name">{n.name}</span><span className="net-role">{n.role === 'admin' ? 'Admin' : 'Manager'}</span></span>
      <Icon name="swap" /></NavLink></li>)}</ul></main></div>;
}

export function NoNetwork() {
  const nav = useNavigate();
  return <div className="auth-page"><main className="card auth-card" id="main"><span className="brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
    <p>You&apos;re signed in, but you don&apos;t have access to any network. Ask your company&apos;s admin to add you.</p>
    <button className="btn btn-secondary" onClick={async () => { await api('POST', '/api/console/auth/sign-out').catch(() => {}); nav('/sign-in?out=1'); }}>Sign out</button></main></div>;
}

export function NoAccess() {
  useEffect(() => { document.title = 'Your networks · 3Dolphins'; }, []);
  return <div className="auth-page"><main id="main" className="card auth-card"><span className="brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
    <p>You do not have access to this network.</p><NavLink className="btn btn-primary" to="/">Your networks</NavLink></main></div>;
}
