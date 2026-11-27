import { useEffect, useRef } from 'react';

const STREAM_SILENT_MS = 45000; // the service pings every 20 s; nothing for this long means the stream is not getting through
const POLL_MS = 15000;
const BATCH_MS = 300; // a burst of changes (history import, several messages) becomes one reload

/**
 * Live changes of one network: calls `onChange(conversationId)` when a conversation changes (a new message, a reply, a hold), and
 * `onChange(null)` when anything may have changed (after a reconnect, or on each poll). The service's event stream
 * (`GET /api/console/networks/:id/live`, Server-Sent Events) carries IDs only; the page reloads what it shows through the normal
 * routes. When the stream cannot be held open (a proxy that buffers it, or it is refused), the hook polls every 15 s instead, only
 * while the tab is visible.
 */
export function useLive(networkId: string, onChange: (conversationId: string | null) => void) {
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!networkId) return;
    let es: EventSource | null = null;
    let poll: number | undefined; let watchdog: number | undefined; let batch: number | undefined;
    let pending = new Set<string | null>(); let opened = false; let closed = false;

    const flush = () => { batch = undefined; const ids = pending; pending = new Set(); if (ids.has(null)) cb.current(null); else ids.forEach((id) => cb.current(id)); };
    const queue = (id: string | null) => { pending.add(id); if (batch === undefined) batch = window.setTimeout(flush, BATCH_MS); };
    const fallback = () => {
      es?.close(); es = null; window.clearTimeout(watchdog);
      if (poll === undefined && !closed) poll = window.setInterval(() => { if (!document.hidden) queue(null); }, POLL_MS);
    };
    const alive = () => { window.clearTimeout(watchdog); watchdog = window.setTimeout(fallback, STREAM_SILENT_MS); };

    if (typeof EventSource === 'undefined') fallback();
    else {
      es = new EventSource(`/api/console/networks/${encodeURIComponent(networkId)}/live`);
      alive();
      es.addEventListener('ready', () => { alive(); if (opened) queue(null); opened = true; }); // reconnected: catch up on the gap
      es.addEventListener('ping', alive);
      es.addEventListener('change', (e) => {
        alive();
        try { const id = JSON.parse((e as MessageEvent<string>).data).conversationId; queue(typeof id === 'string' ? id : null); } catch { queue(null); }
      });
      es.onerror = () => { if (es && es.readyState === EventSource.CLOSED) fallback(); }; // refused (e.g. 401): poll; reload shows why
    }
    return () => { closed = true; es?.close(); window.clearTimeout(watchdog); window.clearTimeout(batch); window.clearInterval(poll); };
  }, [networkId]);
}
