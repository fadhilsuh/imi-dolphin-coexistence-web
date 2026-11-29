// Sign-in pages, shared with CP-9 (OQ-16 d): sign in, code, set password (invitation or reset), forgot password, no network.
// Texts are Register A's (MSG-122, -129 to -136, -143, -146, -147). English only (AC-PRV-28).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/icons';

/** The sign-in pages' frame (shared with CP-9): a quiet brand panel beside the form on wide screens; the form alone on phones. */
function Card({ title, lead, children }: { title: string; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="signin">
      <aside className="signin-art" aria-hidden="true">
        <span className="brand brand-invert"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
        <div className="art">
          <div className="art-card art-a"><span className="art-dot" /><span className="art-line w60" /><span className="art-line w40" /></div>
          <div className="art-card art-b"><span className="art-line w70" /><span className="art-bars"><i style={{ height: '40%' }} /><i style={{ height: '70%' }} /><i style={{ height: '55%' }} /><i style={{ height: '90%' }} /><i style={{ height: '65%' }} /></span></div>
          <div className="art-card art-c"><span className="art-dot ok" /><span className="art-line w50" /></div>
        </div>
      </aside>
      <main className="signin-main" id="main">
        <div className="signin-form">
          <span className="brand signin-brand-sm"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
          <div className="signin-head"><h1 className="signin-title">{title}</h1>{lead && <p className="muted">{lead}</p>}</div>
          {children}
        </div>
      </main>
    </div>
  );
}
const useTitle = (t: string) => useEffect(() => { document.title = t; }, [t]);
const Err = ({ text }: { text: string | null }) => (text ? <p className="signin-error" role="alert"><Icon name="alert" />{text}</p> : null);

function PasswordField({ id, label, value, onChange, autoComplete }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field"><label htmlFor={id}>{label}</label>
      <div className="input-icon"><Icon name="lock" />
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
        <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}><Icon name={show ? 'eyeOff' : 'eye'} /></button></div>
    </div>
  );
}
const EmailField = ({ value, onChange, autoComplete = 'username' }: { value: string; onChange: (v: string) => void; autoComplete?: string }) => (
  <div className="field"><label htmlFor="email">Email</label>
    <div className="input-icon"><Icon name="mail" /><input id="email" type="email" value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required /></div></div>);

/** Six boxes for the emailed code; typing moves on, Backspace moves back, a pasted code fills them all. Named "Code, 6 digits" (MSG-145). */
export function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: 6 }, (_, i) => value[i] || ''));
  // Every change builds on the latest digits (fast typing and paste never read a stale value)
  const update = (fn: (d: string[]) => string[]) => setDigits((prev) => { const next = fn(prev); onChange(next.join('')); return next; });
  useEffect(() => { if (value === '') setDigits(Array(6).fill('')); }, [value]);
  return (
    <div className="code-boxes" role="group" aria-label="Code, 6 digits">
      {digits.map((d, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} aria-label={`Digit ${i + 1}`}
          value={d} autoFocus={i === 0}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, '');
            if (typed.length > 1) { // autofill or a pasted code arriving as input
              const all = typed.slice(-6).split('');
              update(() => Array.from({ length: 6 }, (_, k) => all[k] || ''));
              refs.current[Math.min(5, all.length)]?.focus(); return;
            }
            update((prev) => prev.map((x, k) => (k === i ? typed : x)));
            if (typed && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => { if (e.key === 'Backspace' && !d && i > 0) { e.preventDefault(); update((prev) => prev.map((x, k) => (k === i - 1 ? '' : x))); refs.current[i - 1]?.focus(); } }}
          onPaste={(e) => { const p = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); if (p) { e.preventDefault(); update(() => Array.from({ length: 6 }, (_, k) => p[k] || '')); refs.current[Math.min(5, p.length)]?.focus(); } }} />))}
    </div>
  );
}

export function SignIn() {
  useTitle('Sign in · 3Dolphins');
  const [q] = useSearchParams(); const nav = useNavigate();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const notice = q.get('saved') ? 'Password saved. Sign in to continue.' : q.get('ended') ? 'Your session has ended. Sign in again to continue.' : q.get('changed') ? 'Your password was changed. Sign in again.' : q.get('out') ? "You've signed out." : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ step: 'code' | 'done'; resendInSeconds?: number }>('POST', '/api/console/auth/sign-in', { email, password: pw });
      // 'done': the service signed in without a code (dev-only COEX_SKIP_SIGNIN_CODE).
      if (r.step === 'done') nav('/', { replace: true }); else nav('/sign-in/code', { state: { email, resend: r.resendInSeconds } });
    }
    catch (err) {
      setPw(''); // AC-PRV-44: keep the email, empty the password
      const e2 = err as ApiError;
      setError(e2.code === 'locked' ? `Too many attempts. Try again in ${e2.body.minutes} minutes.` : e2.code === 'codes_capped' ? `Too many sign-in codes were sent. Try again in ${e2.body.minutes} minutes.` : e2.code === 'wrong_credentials' ? 'Email or password is not correct.' : 'Something went wrong. Try again.');
    } finally { setBusy(false); }
  };
  return (
    <Card title="Sign in to 3Dolphins">
      {notice && <p className="signin-notice" role="status"><Icon name="check" />{notice}</p>}
      <form onSubmit={submit} className="stack">
        <EmailField value={email} onChange={setEmail} />
        <div className="field-with-link"><PasswordField id="pw" label="Password" value={pw} onChange={setPw} autoComplete="current-password" /><Link className="field-link" to="/forgot-password">Forgot password?</Link></div>
        <Err text={error} />
        <button className="btn btn-primary btn-xl" aria-busy={busy || undefined} disabled={busy}>{busy && <span className="spinner" aria-hidden="true" />}Sign in</button>
      </form>
    </Card>
  );
}

export function Code() {
  useTitle('Sign in · 3Dolphins');
  const nav = useNavigate();
  const st = (history.state && history.state.usr) || {};
  const [code, setCode] = useState(''); const [error, setError] = useState<string | null>(null); const [wait, setWait] = useState<number>(st.resend || 60);
  useEffect(() => { const t = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000); return () => clearInterval(t); }, []);
  if (!st.email) return <Card title="Sign in to 3Dolphins"><Link to="/sign-in">Sign in</Link></Card>;
  const verify = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    try { await api('POST', '/api/console/auth/code', { code }); nav('/', { replace: true }); }
    catch (err) {
      const e2 = err as ApiError; setCode('');
      if (e2.code === 'code_restart') { nav('/sign-in', { replace: true }); return; }
      setError(e2.code === 'code_expired' ? 'This code has expired. Send a new code.' : e2.code === 'locked' ? `Too many attempts. Try again in ${e2.body.minutes} minutes.` : 'This code is not correct.'); // AC-PRV-45
    }
  };
  const resend = async () => {
    try { const r = await api<{ resendInSeconds: number }>('POST', '/api/console/auth/code/resend'); setWait(r.resendInSeconds); setError(null); }
    catch (err) { const e2 = err as ApiError; setError(e2.code === 'codes_capped' ? `Too many sign-in codes were sent. Try again in ${e2.body.minutes} minutes.` : 'Sign in again.'); }
  };
  return (
    <Card title={`Enter the code we sent to ${st.email}`}>
      <form onSubmit={verify} className="stack">
        <div className="field"><span>Code</span><CodeBoxes value={code} onChange={setCode} /></div>
        <Err text={error} />
        <button className="btn btn-primary btn-xl" disabled={code.length !== 6}>Verify</button>
        <div className="resend"><button type="button" className="link-btn" onClick={resend} disabled={wait > 0}>Send a new code</button>
          {wait > 0 && <span className="muted" aria-live="polite">{wait === 1 ? 'You can send a new code in 1 second.' : `You can send a new code in ${wait} seconds.`}</span>}</div>
        <Link className="back-link" to="/sign-in"><Icon name="back" />Sign in</Link>
      </form>
    </Card>
  );
}

export function SetPassword() {
  useTitle('Sign in · 3Dolphins');
  const { token = '' } = useParams(); const nav = useNavigate();
  const [link, setLink] = useState<{ kind: 'invite' | 'reset'; email: string; needsName: boolean } | null | 'invalid'>(null);
  const [name, setName] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ kind: 'invite' | 'reset'; email: string; needsName: boolean }>('GET', `/api/console/auth/link/${token}`).then(setLink, () => setLink('invalid')); }, [token]);
  if (link === null) return <Card title="Set your password"><span className="sr-only" role="status">Loading</span></Card>;
  if (link === 'invalid') return <Card title="Set your password"><p>This link no longer works. Ask your admin for a new invitation, or use &quot;Forgot password?&quot; on the sign-in page.</p><Link className="btn btn-primary btn-xl" to="/sign-in">Sign in</Link></Card>;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (link.needsName && !name.trim()) return setError('Enter your name.');
    if (name.trim().length > 80) return setError('Use at most 80 characters.');
    if (pw.length < 12) return setError('Use at least 12 characters.');
    if (pw !== pw2) return setError('The passwords do not match.');
    try { await api('POST', `/api/console/auth/link/${token}`, { password: pw, ...(link.needsName ? { name: name.trim() } : {}) }); nav('/sign-in?saved=1', { replace: true }); }
    catch (err) { const e2 = err as ApiError; if (e2.code === 'link_invalid') setLink('invalid'); else setError(e2.message); }
  };
  return (
    <Card title="Set your password">
      <form onSubmit={save} className="stack">
        {link.needsName && <div className="field"><label htmlFor="name">Your name</label><div className="input-icon"><Icon name="user" /><input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></div><p className="hint">Your colleagues see this name in 3Dolphins.</p></div>}
        <PasswordField id="pw1" label="New password" value={pw} onChange={setPw} autoComplete="new-password" />
        <p className="hint">At least 12 characters.</p>
        <PasswordField id="pw2" label="Confirm password" value={pw2} onChange={setPw2} autoComplete="new-password" />
        <Err text={error} />
        <button className="btn btn-primary btn-xl">Save password</button>
      </form>
    </Card>
  );
}

export function Forgot() {
  useTitle('Sign in · 3Dolphins');
  const [email, setEmail] = useState(''); const [sent, setSent] = useState<number | null>(null);
  const ref = useRef<HTMLParagraphElement>(null);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const r = await api<{ minutes: number }>('POST', '/api/console/auth/forgot', { email }).catch(() => ({ minutes: 60 })); setSent(r.minutes); setTimeout(() => ref.current?.focus(), 0); };
  return (
    <Card title="Reset your password">
      {sent !== null ? <p ref={ref} tabIndex={-1} role="status" className="signin-notice"><Icon name="mail" />If {email} has an account, we sent a link to set a new password. It works once, for {sent} minutes.</p> : (
        <form onSubmit={submit} className="stack">
          <EmailField value={email} onChange={setEmail} autoComplete="email" />
          <button className="btn btn-primary btn-xl">Send reset link</button>
        </form>)}
      <Link className="back-link" to="/sign-in"><Icon name="back" />Back to sign in</Link>
    </Card>
  );
}
