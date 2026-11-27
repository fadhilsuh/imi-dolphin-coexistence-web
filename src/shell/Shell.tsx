// The console's frame, shared with CP-9 (OQ-16 d): skip link, side navigation (Menu on a phone), network switch, account menu.
import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useParams } from 'react-router';
import { api } from '../api/client';
import { displayName, useMe } from '../auth/session';
import { Icon, type IconName } from '../components/icons';
import { Select } from '../components/Select';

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

export function NetworkShell() {
  const { networkId = '' } = useParams();
  const { me, reload, setMe } = useMe();
  const nav = useNavigate();
  const [open, setOpen] = useState(false); const [menu, setMenu] = useState(false); const [renaming, setRenaming] = useState(false);
  const net = me.networks.find((n) => n.id === networkId);
  useEffect(() => { if (!net) nav('/no-access', { replace: true }); }, [net, nav]);
  if (!net) return null;
  const signOut = async () => { await api('POST', '/api/console/auth/sign-out').catch(() => {}); nav('/sign-in?out=1', { replace: true }); };
  return (
    <div className="frame">
      <a className="skip" href="#main">Skip to main content</a>
      <header className="topbar">
        <button type="button" className="icon-btn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu" /><span>Menu</span></button>
        <span className="brand"><span className="brand-mark" aria-hidden="true">3D</span>3Dolphins</span>
      </header>
      <nav className={`side${open ? ' is-open' : ''}`} aria-label="Main">
        <div className="side-top">
          <span className="brand"><span className="brand-mark" aria-hidden="true">3D</span>3Dolphins</span>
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
        <div className="account">
          <button type="button" className="account-btn" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
            <span className="avatar" aria-hidden="true">{(me.account.name || me.account.email)[0].toUpperCase()}</span>
            <span className="account-text"><span className="account-name">{displayName(me)}</span><span className="account-mail">{me.account.email}</span></span>
          </button>
          {menu && <div className="menu" role="menu">
            <p className="menu-head">Role: {net.role === 'admin' ? 'Admin' : 'Manager'}</p>
            <button role="menuitem" type="button" className="menu-item" onClick={() => { setRenaming(true); setMenu(false); }}><Icon name="user" />Change your name</button>
            <button role="menuitem" type="button" className="menu-item" onClick={signOut}><Icon name="out" />Sign out</button>
          </div>}
        </div>
        </div>
      </nav>
      <main id="main" className="content" tabIndex={-1}><Suspense fallback={null}><Outlet context={{ role: net.role, network: net }} /></Suspense></main>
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
    <span className="brand"><span className="brand-mark" aria-hidden="true">3D</span>3Dolphins</span>
    <h1 className="h1">Your networks</h1>
    <p className="side-label">Coexistence</p>
    <ul className="net-list">{me.networks.map((n) => <li key={n.id}><NavLink to={`/n/${n.id}/board`} className="net-card net-link">
      <span className="net-avatar" aria-hidden="true">{n.name[0].toUpperCase()}</span>
      <span className="net-text"><span className="net-name">{n.name}</span><span className="net-role">{n.role === 'admin' ? 'Admin' : 'Manager'}</span></span>
      <Icon name="swap" /></NavLink></li>)}</ul></main></div>;
}

export function NoNetwork() {
  const nav = useNavigate();
  return <div className="auth-page"><main className="card auth-card" id="main"><span className="brand">3Dolphins</span>
    <p>You&apos;re signed in, but you don&apos;t have access to any network. Ask your company&apos;s admin to add you.</p>
    <button className="btn btn-secondary" onClick={async () => { await api('POST', '/api/console/auth/sign-out').catch(() => {}); nav('/sign-in?out=1'); }}>Sign out</button></main></div>;
}

export function NoAccess() {
  useEffect(() => { document.title = 'Your networks · 3Dolphins'; }, []);
  return <div className="auth-page"><main id="main" className="card auth-card"><span className="brand"><span className="brand-mark" aria-hidden="true">3D</span>3Dolphins</span>
    <p>You do not have access to this network.</p><NavLink className="btn btn-primary" to="/">Your networks</NavLink></main></div>;
}
