// The owner's pages O1 to O5 (handoff §9; DT-8 which page, DT-10 the invitation page's action bar). No sign-in: the link token is the
// only credential. Opens in the network's language (AC-CON-21); the ID | EN switch keeps every state (AC-CON-20).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { t, splitFirst, checklist, SWITCH_NAMES, type Lang } from '../copy/owner';
import { loadSdk, openSignup, type Launch } from './meta';
import './owner.css';

type Page = 'invalid' | 'expired' | 'invitation' | 'reconnect' | 'connected' | 'sync_missed';
interface LinkAnswer { page: Page; network?: { name: string; language: Lang }; number: string | null; support: string; launch?: Launch }
/** DT-10 rows 2 to 10 (row 1, loading, has no bar). */
type Bar = 'unticked' | 'ticked' | 'saving' | 'not_saved' | 'meta_open' | 'blocked' | 'closed' | 'finishing' | 'failed';

const CONSENT_VERSION = 'MSG-04@v1.14';

export default function OwnerPage() {
  const { token = '' } = useParams();
  const [answer, setAnswer] = useState<LinkAnswer | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [lang, setLang] = useState<Lang>('id');

  const load = useCallback(async () => {
    setLoadFailed(false); setAnswer(null);
    try {
      const a = await api<LinkAnswer>('GET', `/api/coex/links/${encodeURIComponent(token)}`);
      setAnswer(a);
      if (a.network) setLang(a.network.language);
    } catch { setLoadFailed(true); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  if (loadFailed) return <Shell lang={lang} setLang={setLang} title="MSG-66.connect"><Message icon="info" text={t('MSG-60', lang)} action={{ label: t('MSG-57.button', lang), onClick: load }} /></Shell>;
  if (!answer) return <Shell lang={lang} setLang={setLang} title="MSG-66.connect"><Loading lang={lang} /></Shell>;

  if (answer.page === 'invalid') return <Unrecognised support={answer.support} />;
  const vars = { network: answer.network!.name, support: answer.support, number: answer.number || '' };
  const known = !!answer.number;
  if (answer.page === 'expired') return <Shell lang={lang} setLang={setLang} title="MSG-66.connect"><Message icon="link-off" text={t('MSG-06', lang, vars)} /></Shell>;
  if (answer.page === 'sync_missed') return <Shell lang={lang} setLang={setLang} title="MSG-66.connect"><Message icon="warning" text={t('MSG-08', lang, vars)} number={answer.number} /></Shell>;
  if (answer.page === 'connected') return <Shell lang={lang} setLang={setLang} title="MSG-66.connected"><Message icon="check" text={known ? t('MSG-07', lang, vars) : t('MSG-63', lang, vars)} number={answer.number} /></Shell>;
  return <Shell lang={lang} setLang={setLang} title="MSG-66.connect"><Invitation token={token} answer={answer} lang={lang} onConnected={load} /></Shell>;
}

function Invitation({ token, answer, lang, onConnected }: { token: string; answer: LinkAnswer; lang: Lang; onConnected: () => void }) {
  const vars = { network: answer.network!.name, support: answer.support, number: answer.number || '' };
  const [bar, setBar] = useState<Bar>('unticked');
  const [ref, setRef] = useState('');
  const ticked = bar !== 'unticked';
  const statusId = useId();
  const alertRef = useRef<HTMLDivElement>(null);
  const savedLang = useRef<Lang | null>(null); // the language the saved consent was ticked in; a switch re-records it (handoff §9.1)
  const launch = answer.launch!;

  useEffect(() => { loadSdk(launch).catch(() => {}); }, [launch]);
  useEffect(() => { if (['not_saved', 'blocked', 'closed', 'failed'].includes(bar)) alertRef.current?.focus(); }, [bar]);

  const heading = splitFirst(answer.number ? t('MSG-02', lang, vars) : t('MSG-62', lang, vars));
  const list = checklist(t('MSG-03', lang, vars));

  const onTick = async (checked: boolean) => {
    if (bar === 'saving' || bar === 'meta_open' || bar === 'finishing') return; // DT-10 row 4: locked while saving
    if (!checked) { setBar('unticked'); return; }
    setBar('ticked');
  };

  // DT-10 rows 4 to 10. The consent is saved first, then Meta's window opens from the same press (so the browser allows it).
  const connect = async () => {
    if (bar === 'unticked' || bar === 'saving' || bar === 'meta_open' || bar === 'finishing') return; // AC-CON-02
    // The consent is saved before Meta's window opens (AC-CON-03). A strict browser may then block the window because it no longer
    // counts as opened by the press (DT-10 row 7); "Try again" opens it straight away, since the consent is already saved.
    if (savedLang.current !== lang) {
      setBar('saving');
      try {
        await api('POST', `/api/coex/links/${encodeURIComponent(token)}/consent`, { textVersion: CONSENT_VERSION, language: lang, ownerName: '' });
        savedLang.current = lang;
      } catch { setBar('not_saved'); return; }
    }
    setBar('meta_open');
    const outcome = await openSignup(launch);
    if (outcome.kind === 'blocked') { setBar('blocked'); return; }
    if (outcome.kind === 'closed') { setBar('closed'); return; }
    setBar('finishing');
    try {
      const r = await api<{ status: string; reference: string }>('POST', '/api/complete', {
        sessionId: launch.sessionId, code: outcome.code, waba_id: outcome.wabaId, phone_number_id: outcome.phoneNumberId, business_id: outcome.businessId, flow_event: outcome.event,
      });
      if (r.status === 'onboarded') { onConnected(); return; } // DT-8 row 6 on reload
      setRef(r.reference || ''); setBar('failed');
    } catch (e) { setRef(e instanceof ApiError ? String(e.body.reference || '') : ''); setBar('failed'); }
  };

  const retryLabel = t('MSG-57.button', lang);
  return (
    <>
      <div className="op-heading">
        <h1>{withNumber(heading[0], answer.number)}</h1>
        <p className="op-muted">{heading[1]}</p>
      </div>
      <section className="card op-card" aria-labelledby="op-before">
        <h2 id="op-before">{list.lead}</h2>
        <ol className="op-list">{list.items.map((x, i) => <li key={i}>{x}</li>)}</ol>
      </section>
      <section className="card op-card" aria-labelledby="op-statement">
        <h2 id="op-statement">{t('MSG-118', lang)}</h2>
        <label className={`op-consent${ticked ? ' is-ticked' : ''}`}>
          <input type="checkbox" checked={ticked} onChange={(e) => onTick(e.target.checked)} disabled={bar === 'saving'} />
          <span>{t('MSG-04', lang, vars)}</span>
        </label>
      </section>
      <div className="op-bar">
        {bar === 'meta_open' || bar === 'finishing' ? (
          <div className="op-progress" role="status"><span className="spinner" aria-hidden="true" />{t(bar === 'meta_open' ? 'MSG-56' : 'MSG-64', lang)}</div>
        ) : (
          <>
            {bar === 'not_saved' && <Alert ref={alertRef} tone="danger" text={t('MSG-65', lang)} />}
            {bar === 'blocked' && <Alert ref={alertRef} tone="warning" text={t('MSG-59', lang)} />}
            {bar === 'closed' && <Alert ref={alertRef} tone="info" text={t('MSG-57', lang)} />}
            {bar === 'failed' && <Alert ref={alertRef} tone="danger" text={t('MSG-58', lang, vars)} extra={ref ? t('MSG-58.ref', lang, { ref }) : undefined} />}
            {(bar === 'unticked' || bar === 'ticked' || bar === 'saving') && (
              <p id={statusId} className="op-status" role="status">
                {bar === 'unticked' ? t('MSG-61', lang) : <><Tick />{t('MSG-119', lang)}</>}
              </p>
            )}
            <button type="button" className="btn btn-primary btn-main" onClick={connect}
              aria-disabled={bar === 'unticked' ? 'true' : undefined} aria-describedby={bar === 'unticked' ? statusId : undefined}
              aria-busy={bar === 'saving' ? 'true' : undefined}>
              {bar === 'saving' && <span className="spinner" aria-hidden="true" />}
              {['blocked', 'closed', 'failed'].includes(bar) ? retryLabel : t('MSG-117', lang)}
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** The number never breaks (handoff §9.3, 1.6). */
function withNumber(text: string, number: string | null) {
  if (!number || !text.includes(number)) return text;
  const [a, b] = text.split(number);
  return <>{a}<span className="nowrap">{number}</span>{b}</>;
}

const Alert = ({ ref, tone, text, extra }: { ref: React.Ref<HTMLDivElement>; tone: 'danger' | 'warning' | 'info'; text: string; extra?: string }) => {
  const [title, body] = splitFirst(text);
  return (
    <div ref={ref} tabIndex={-1} className={`alert alert-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <strong>{title}</strong>{body && <span>{body}</span>}{extra && <span>{extra}</span>}
    </div>
  );
};

function Shell({ lang, setLang, title, children }: { lang: Lang; setLang: (l: Lang) => void; title: string; children: React.ReactNode }) {
  useEffect(() => { document.title = t(title, lang); }, [title, lang]);
  return (
    <div className="op-page">
      <header className="op-header">
        <Brand />
        <LanguageSwitch lang={lang} setLang={setLang} />
      </header>
      <main className="op-main">{children}</main>
    </div>
  );
}

const Brand = () => <span className="op-brand"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--bg-primary)" /></svg>3Dolphins</span>;

/** MSG-152's names; one tab stop, arrows change the language (handoff §9.2). */
function LanguageSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const opts: Lang[] = ['id', 'en'];
  const onKey = (e: React.KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      const next = lang === 'id' ? 'en' : 'id';
      setLang(next);
      (e.currentTarget.querySelector(`[data-lang="${next}"]`) as HTMLElement | null)?.focus();
    }
  };
  return (
    <div role="radiogroup" aria-label={SWITCH_NAMES.group} className="op-switch" onKeyDown={onKey}>
      {opts.map((o) => (
        <button key={o} type="button" role="radio" data-lang={o} lang={o} aria-checked={lang === o} aria-label={SWITCH_NAMES[o]}
          tabIndex={lang === o ? 0 : -1} className={lang === o ? 'is-on' : ''} onClick={() => setLang(o)}>{o.toUpperCase()}</button>
      ))}
    </div>
  );
}

function Message({ icon, text, number, action }: { icon: 'check' | 'warning' | 'info' | 'link-off'; text: string; number?: string | null; action?: { label: string; onClick: () => void } }) {
  const [h, body] = splitFirst(text);
  return (
    <div className="op-message">
      <Icon name={icon} />
      <h1>{withNumber(h, number || null)}</h1>
      {body && <p>{body}</p>}
      {action && <button type="button" className="btn btn-primary btn-main" onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}

/** DT-8 row 1: no network known, both languages stacked, no switch (O3 3.2). */
function Unrecognised({ support }: { support: string }) {
  useEffect(() => { document.title = `${t('MSG-66.connect', 'id')}`; }, []);
  return (
    <div className="op-page">
      <header className="op-header"><Brand /></header>
      <main className="op-main">
        <Icon name="link-off" />
        {(['id', 'en'] as Lang[]).map((l) => { const [h, b] = splitFirst(t('MSG-67', l, { support })); return <div key={l} lang={l} className="op-message"><h1>{h}</h1><p>{b}</p></div>; })}
      </main>
    </div>
  );
}

function Loading({ lang }: { lang: Lang }) {
  return <div aria-busy="true"><span className="sr-only" role="status">{t('loading', lang)}</span><div className="skeleton" style={{ width: '80%', height: 24 }} /><div className="skeleton" style={{ width: '60%', marginTop: 12 }} /><div className="skeleton" style={{ width: '100%', height: 160, marginTop: 16 }} /></div>;
}

const Tick = () => <svg className="op-tick" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Icon({ name }: { name: 'check' | 'warning' | 'info' | 'link-off' }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg className={`op-icon op-icon-${name}`} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      {name === 'check' && <><circle cx="12" cy="12" r="10" {...p} /><path d="M7.5 12.5l3 3 6-6.5" {...p} /></>}
      {name === 'warning' && <><path d="M12 3l9.5 17h-19z" {...p} /><path d="M12 10v4M12 17.5v.01" {...p} /></>}
      {name === 'info' && <><circle cx="12" cy="12" r="10" {...p} /><path d="M12 11v6M12 7.5v.01" {...p} /></>}
      {name === 'link-off' && <><path d="M9 15l-1.5 1.5a3.5 3.5 0 01-5-5L5 9M15 9l1.5-1.5a3.5 3.5 0 015 5L19 15M3 3l18 18" {...p} /></>}
    </svg>
  );
}
