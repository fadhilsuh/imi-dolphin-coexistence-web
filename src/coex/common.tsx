import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useParams } from 'react-router';
import { api } from '../api/client';
import { useRefusal } from '../auth/session';

export const useNet = () => { const { networkId = '' } = useParams(); const ctx = useOutletContext<{ role: 'admin' | 'manager'; network: { name: string } }>(); return { networkId, ...ctx }; };
export const STATE: Record<string, string> = { invited: 'Invited', syncing: 'Syncing', connected: 'Connected', sync_missed: 'Sync missed', disconnected: 'Disconnected', removed: 'Removed' }; // MSG-90

/** Load data as of now (AC-PRV-57: no automatic refresh; a reload fetches current data). */
export function useLoad<T>(path: string | null) {
  const refusal = useRefusal();
  const [data, setData] = useState<T | null>(null); const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!path) return; setFailed(false);
    try { setData(await api<T>('GET', path)); } catch (e) { if (!refusal(e)) setFailed(true); }
  }, [path, refusal]);
  useEffect(() => { load(); }, [load]);
  return { data, failed, reload: load, setData };
}

export const LoadError = ({ view, retry }: { view: string; retry: () => void }) => <div className="alert alert-danger" role="alert"><strong>Couldn&apos;t load {view}. Try again.</strong><button className="btn btn-secondary" onClick={retry}>Retry</button></div>; // MSG-87
export const Loading = () => <div aria-busy="true"><span className="sr-only" role="status">Loading</span><div className="skeleton" style={{ height: 160 }} /></div>;
export function useTitle(t: string) { useEffect(() => { document.title = t; }, [t]); }

/** Download a CSV with the session's own cookie (TQ-16). */
export async function downloadCsv(path: string, name: string) {
  const res = await fetch(path, { credentials: 'same-origin' });
  const blob = await res.blob(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

/** A small toast area ("Notifications", MSG-145). */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(t); }, [msg]);
  const node = <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">{msg && <div className="toast">{msg}<button className="btn btn-secondary" aria-label="Close" onClick={() => setMsg(null)}>×</button></div>}</div>;
  return { toast: setMsg, node };
}
