// A copyable invitation link (COEX_SHOW_LINKS on the service): fetched only when asked for, shown read-only, copied with one press.
import { useState } from 'react';
import { api } from '../api/client';
import { Icon } from './icons';
import { timeText } from '../lib/time';

export function CopyLink({ path, label = 'Copy invitation link' }: { path: string; label?: string }) {
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'copied' | 'none'>('idle');
  const copy = async (url: string) => { try { await navigator.clipboard.writeText(url); setState('copied'); setTimeout(() => setState('idle'), 2000); } catch { setState('idle'); } };
  const open = async () => {
    setState('loading');
    try { const l = await api<{ url: string; expiresAt: string }>('GET', path); setLink(l); await copy(l.url); } catch { setState('none'); }
  };
  if (!link) return (
    <span className="copy-link">
      <button type="button" className="btn btn-secondary" onClick={open} aria-busy={state === 'loading' || undefined}><Icon name="link" />{label}</button>
      {state === 'none' && <span className="sub">No link to show.</span>}
    </span>);
  return (
    <div className="copy-field">
      <input readOnly value={link.url} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn btn-primary" onClick={() => copy(link.url)}>{state === 'copied' ? <><Icon name="check" />Copied</> : 'Copy'}</button>
      <span className="sub">Valid until {timeText(link.expiresAt)}</span>
    </div>);
}
