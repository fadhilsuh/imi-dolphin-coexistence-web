// The signed-in person (TQ-2) and the session's refusals (TQ-3). Sign-in and session handling stay in src/auth and src/api, apart
// from the screens, so the screens can move into the one console later (programme note, 25 Nov).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../api/client';

export interface Me { account: { id: string; email: string; name: string | null }; networks: { id: string; name: string; role: 'admin' | 'manager' }[]; businesses: unknown[] }
const Ctx = createContext<{ me: Me; reload: () => Promise<void>; setMe: (m: Me) => void } | null>(null);
export const useMe = () => useContext(Ctx)!;

/** Where a refusal sends the person (TQ-3): session ended, password changed, no role here, no role anywhere. */
export function useRefusal() {
  const nav = useNavigate();
  return useCallback((e: unknown) => {
    if (!(e instanceof ApiError)) return false;
    if (e.code === 'session_ended') { nav('/sign-in?ended=1', { replace: true }); return true; }
    if (e.code === 'password_changed') { nav('/sign-in?changed=1', { replace: true }); return true; }
    if (e.code === 'no_role_here') { nav('/no-access', { replace: true }); return true; }
    if (e.code === 'no_role_anywhere') { nav('/no-network', { replace: true }); return true; }
    return false;
  }, [nav]);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const refusal = useRefusal();
  const reload = useCallback(async () => { try { setMe(await api<Me>('GET', '/api/console/me')); } catch (e) { if (!refusal(e)) throw e; } }, [refusal]);
  // Any failure other than a refusal (service down, /api not routed to the service) shows a retry instead of an endless blank Loading.
  const load = useCallback(() => { setFailed(false); reload().catch(() => setFailed(true)); }, [reload]);
  useEffect(load, [load]);
  if (!me && failed) {
    return <div className="auth-page"><main className="card auth-card" id="main"><span className="brand"><img className="brand-mark" src="/brand/3dolphins-mark.png" alt="" />3Dolphins</span>
      <p role="alert">3Dolphins could not load. Check your connection and try again.</p>
      <button className="btn btn-primary" onClick={load}>Try again</button></main></div>;
  }
  if (!me) return <div aria-busy="true" style={{ padding: 24 }}><span className="sr-only" role="status">Loading</span></div>;
  return <Ctx.Provider value={{ me, reload, setMe }}>{children}</Ctx.Provider>;
}

/** The person's name, or their email until they give one (AC-PRV-54). */
export const displayName = (me: Me) => me.account.name || me.account.email;
