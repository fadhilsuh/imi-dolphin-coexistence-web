// C07 Dashboard and C09 Access log with the period control (AC-SUP-01 to -33, DT-11), C08 Follow-up list (AC-FOL).
// The period control here is the handoff's documented fallback (a choice list and two date boxes, MSG-121 fallback words); the
// AffectUI date range picker replaces it (handoff §3) once copied in with its edits (05 §8).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { StatCard } from '../components/ui/stat-card-clean';
import { TrendChart } from '../components/ui/trend-chart-clean';
import { Icon, type IconName } from '../components/icons';
import { WhatsAppMark } from '../components/WhatsAppMark';
import { Select } from '../components/Select';
import { api, ApiError } from '../api/client';
import { Dialog } from '../shell/Shell';
import { CHOICE_LABEL, choiceFor, daysOf, durationText, rangeText, timeText, wibToday, type Choice } from '../lib/time';
import { downloadCsv, LoadError, Loading, useLoad, useNet, useTitle, useToast } from './common';

function usePeriod() {
  const [q, setQ] = useSearchParams();
  const def = daysOf('last7'); // AC-SUP-17, AC-SUP-21: opens on Last 7 days
  const from = q.get('from') || def.from; const to = q.get('to') || def.to;
  return { from, to, q, apply: (f: string, t: string) => { const n = new URLSearchParams(q); n.set('from', f); n.set('to', t); setQ(n); } };
}

/** The period control (DT-11, MSG-121): a trigger with the applied choice and its days; a panel that applies only on Apply (AC-SUP-25). */
function PeriodControl({ from, to, onApply }: { from: string; to: string; onApply: (f: string, t: string) => void }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(choiceFor(from, to)); const [f, setF] = useState(from); const [t, setT] = useState(to); const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const today = wibToday();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const reset = () => { setChoice(choiceFor(from, to)); setF(from); setT(to); setError(null); };
  const apply = () => {
    const d = choice === 'custom' ? { from: f, to: t } : daysOf(choice);
    if (d.to < d.from) return setError('The end date must be on or after the start date.'); // AC-SUP-26
    setError(null); setOpen(false); onApply(d.from, d.to);
  };
  const picked = choice === 'custom' ? { from: f, to: t } : daysOf(choice);
  const n = Math.round((Date.parse(picked.to) - Date.parse(picked.from)) / 86400000) + 1;
  return (
    <div className="period" ref={ref}>
      <button type="button" className="period-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => { reset(); setOpen(!open); }}>
        <Icon name="clock" /><span><b>{CHOICE_LABEL[choiceFor(from, to)]}</b> · {rangeText(from, to)}</span>
      </button>
      {open && (
        <div className="period-panel" role="dialog" aria-label="Choose a date range">
          <ul className="period-presets" aria-label="Presets">
            {(Object.keys(CHOICE_LABEL) as Choice[]).map((c) => (
              <li key={c}><button type="button" aria-pressed={choice === c} onClick={() => setChoice(c)}>{CHOICE_LABEL[c]}</button></li>))}
          </ul>
          <div className="period-body">
            {choice === 'custom' ? (
              <div className="period-dates">
                <label className="field"><span>From</span><input type="date" max={today} value={f} onChange={(e) => setF(e.target.value)} /></label>
                <label className="field"><span>To</span><input type="date" max={today} value={t} onChange={(e) => setT(e.target.value)} /></label>
              </div>
            ) : <p className="period-summary">{rangeText(picked.from, picked.to)}</p>}
            <p className="muted">{n === 1 ? '1 day' : `${n} days`}</p>
            {error && <p className="field-error" role="alert">{error}</p>}
            <div className="row-end"><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={apply}>Apply</button></div>
          </div>
        </div>)}
    </div>
  );
}

interface Dash { series: { day: string; customer: number; phone: number; platform: number; held: number }[]; computedAt: string; figures: Record<string, number> & { collisionRate: { n: number; of: number }; followUp: Record<string, number> };
  perMember: { id: string; owner: string; branch: string | null; turns: number; medianReplySeconds: number | null; replyRate: { n: number; of: number }; unansweredNow: number; repliesFromPhone: { n: number; of: number } }[] }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const C = { customer: 'var(--blue-500)', phone: 'var(--green-700)', platform: 'var(--slate-700)', held: 'var(--amber-700)' };

export function Dashboard() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Dashboard · 3Dolphins`);
  const { from, to, apply } = usePeriod();
  const nav = useNavigate();
  const { data, failed, reload } = useLoad<Dash>(`/api/console/networks/${networkId}/dashboard?from=${from}&to=${to}`);
  if (failed) return <LoadError view="the dashboard" retry={reload} />;
  const conv = (figure: string) => () => nav(`/n/${networkId}/conversations?figure=${figure}&from=${from}&to=${to}`); // AC-SUP-07
  const series = data?.series ?? [];
  const labels = series.map((d) => dayLabel(d.day));
  const spark = (key: 'customer' | 'phone' | 'platform' | 'held', label: string) => series.length > 1
    ? <TrendChart variant="sparkline" labels={labels} series={[{ label, values: series.map((d) => d[key]), color: C[key] }]} label={`${label} per day`} /> : undefined;
  const rate = (x: { n: number; of: number }) => (x.of ? `${Math.round((x.n / x.of) * 100)}%` : 'None');
  const f = data?.figures;
  const Row = ({ icon, label, value, onClick, detail }: { icon: IconName; label: string; value: number | string; onClick?: () => void; detail?: string }) => (
    <li className="fig-row"><span className="fig-icon"><Icon name={icon} /></span><span className="fig-label">{label}{detail && <span className="sub">{detail}</span>}</span>
      {onClick ? <button type="button" className="fig-value fig-link" onClick={onClick}>{value}</button> : <span className="fig-value">{value}</span>}</li>);
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Dashboard</h1><p className="muted">No message content is shown here. Imported history is left out.{data && ` Updated ${timeText(data.computedAt)}`}</p></div>
        <PeriodControl from={from} to={to} onApply={apply} />
      </header>

      <div className="kpis">
        <StatCard label="Connected members" icon={<Icon name="phone" />} value={f ? f.connectedMembers : ''} loading={!f} onClick={() => nav(`/n/${networkId}/board?state=connected`)} footer="Connected now" />
        <StatCard label="Conversations" icon={<Icon name="chat" />} value={f ? f.conversations : ''} loading={!f} onClick={conv('conversations')} chart={spark('customer', 'Customer messages')} />
        <StatCard label="Customer messages" icon={<Icon name="user" />} value={f ? f.customer : ''} loading={!f} onClick={conv('customer')} chart={spark('customer', 'Customer messages')} />
        <StatCard label="Phone messages" icon={<Icon name="phone" />} value={f ? f.phone : ''} loading={!f} onClick={conv('phone')} chart={spark('phone', 'Phone messages')} />
        <StatCard label="Platform messages" icon={<Icon name="bot" />} value={f ? f.platform : ''} loading={!f} onClick={conv('platform')} chart={spark('platform', 'Platform messages')} />
      </div>

      <div className="dash-grid">
        <section className="panel" aria-labelledby="activity">
          <div className="panel-head"><h2 id="activity" className="h2">Activity</h2>
            <ul className="legend" aria-hidden="true"><li style={{ ['--c' as string]: C.customer }}>Customer</li><li style={{ ['--c' as string]: C.phone }}>Sent from phone</li><li style={{ ['--c' as string]: C.platform }}>Sent from platform</li></ul></div>
          {data ? <TrendChart variant={series.length <= 14 ? 'bar' : 'line'} height={220} labels={labels} label="Messages per day" emptyText="No messages in this range."
            series={[{ label: 'Customer', values: series.map((d) => d.customer), color: C.customer }, { label: 'Sent from phone', values: series.map((d) => d.phone), color: C.phone },
              { label: 'Sent from platform', values: series.map((d) => d.platform), color: C.platform }]} /> : <Loading />}
        </section>

        <section className="panel" aria-labelledby="auto">
          <div className="panel-head"><h2 id="auto" className="h2">Automation and people</h2></div>
          {f ? <ul className="fig-list">
            <Row icon="pause" label="Automation held" value={f.held} onClick={conv('held')} />
            <Row icon="swap" label="Takeovers" value={f.takeovers} onClick={conv('takeovers')} />
            <Row icon="alert" label="Collisions" value={f.collisions} onClick={conv('collisions')} />
            <Row icon="chart" label="Collision rate" value={rate(f.collisionRate)} detail={`${f.collisionRate.n} of ${f.collisionRate.of}`} />
            <Row icon="chat" label="Console replies" value={f.console_replies} onClick={conv('console_replies')} />
            <Row icon="user" label="Console takeovers" value={f.console_takeovers} onClick={conv('console_takeovers')} />
          </ul> : <Loading />}
        </section>
      </div>

      <section className="panel" aria-labelledby="fu">
        <div className="panel-head"><h2 id="fu" className="h2">Follow-up</h2><Link to={`/n/${networkId}/follow-up`} className="panel-link">Open the list</Link></div>
        {f ? <div className="fu-strip">{(['created:Created', 'replied:Replied', 'replied_after_reminder:Replied after a reminder', 'dismissed:Dismissed', 'expired:Expired'] as const).map((x) => {
          const [k, l] = x.split(':'); const v = f.followUp[k]; const pct = f.followUp.created ? Math.min(100, (v / f.followUp.created) * 100) : 0;
          return <div key={k} className="fu-cell"><span className="sub">{l}</span><span className="fu-value">{v}</span>{k !== 'created' && <span className="fu-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>}</div>; })}</div> : <Loading />}
      </section>

      <section className="panel" aria-labelledby="pm">
        <div className="panel-head"><h2 id="pm" className="h2">Per member</h2></div>
        {!data ? <Loading /> : <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Owner</th><th>Branch</th><th className="num">Waiting turns</th><th>Median reply time</th><th>Reply rate</th><th className="num">Unanswered now</th><th>Replies from phone</th></tr></thead>
          <tbody>{data.perMember.map((m) => <tr key={m.id}><td><span className="who"><span className="avatar sm" aria-hidden="true">{m.owner[0]}</span>{m.owner}</span></td><td>{m.branch || 'None'}</td><td className="num">{m.turns || 'No turns'}</td>
            <td>{m.medianReplySeconds === null ? 'None' : durationText(m.medianReplySeconds)}</td>
            <td><Meter x={m.replyRate} /></td><td className="num">{m.unansweredNow ? <span className="badge badge-sync_missed">{m.unansweredNow}</span> : 0}</td><td><Meter x={m.repliesFromPhone} /></td></tr>)}</tbody></table></div>}
      </section>
    </section>
  );
}

/** A rate as text with a thin bar; the text is the figure (AC-SUP-33: plain, opens nothing). */
const Meter = ({ x }: { x: { n: number; of: number } }) => x.of
  ? <span className="meter"><span className="meter-bar" aria-hidden="true"><span style={{ width: `${Math.round((x.n / x.of) * 100)}%` }} /></span>{Math.round((x.n / x.of) * 100)}%</span>
  : <span className="muted">None</span>;

export function AccessLog() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Access log · 3Dolphins`);
  const { from, to, apply } = usePeriod();
  const { data, failed, reload } = useLoad<{ rows: { time: string; who: string; role: string; member: string; customer: string; reason: string; note: string }[] }>(`/api/console/networks/${networkId}/access-log?from=${from}&to=${to}`);
  if (failed) return <LoadError view="the access log" retry={reload} />;
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Access log</h1><p className="muted">Every time someone opened a conversation, with their reason. Visible to the network's admins and managers.</p></div>
        <div className="row"><PeriodControl from={from} to={to} onApply={apply} />
          <button className="btn btn-secondary" onClick={() => downloadCsv(`/api/console/networks/${networkId}/access-log.csv?from=${from}&to=${to}`, `access-log-${from}-${to}.csv`)}><Icon name="download" />Export CSV</button></div>
      </header>
      <section className="panel panel-flush">
        {!data ? <Loading /> : data.rows.length === 0 ? <p className="empty">No one opened a conversation in this range.</p> :
          <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Time</th><th>Who</th><th>Role</th><th>Member</th><th>Customer</th><th>Reason</th><th>Note</th></tr></thead>
            <tbody>{data.rows.map((r, i) => <tr key={i}><td className="nowrap">{timeText(r.time)}</td><td><span className="who"><span className="avatar sm" aria-hidden="true">{r.who[0]}</span>{r.who}</span></td>
              <td><span className="badge">{r.role}</span></td><td>{r.member}</td><td><code className="masked">{r.customer}</code></td><td>{r.reason}</td><td className="note-cell">{r.note}</td></tr>)}</tbody></table></div>}
      </section>
    </section>
  );
}

interface FRow { id: number; customer: string; startedAt: string; holder: string; member: { owner: string; branch: string | null; state: string; kind?: 'member' | 'channel' }; lastReminderAt: string | null; nextReminderAt: string | null }
export function FollowUp() {
  const { networkId, network } = useNet(); useTitle(`${network.name} · Follow-up · 3Dolphins`);
  const [q, setQ] = useSearchParams();
  const { data, failed, reload } = useLoad<{ rows: FRow[] }>(`/api/console/networks/${networkId}/follow-up?${q.toString()}`);
  const cfg = useLoad<{ dismissReasons: string[] }>('/api/console/config');
  const [dismissing, setDismissing] = useState<FRow | null>(null); const [reason, setReason] = useState('');
  const { toast, node } = useToast();
  if (failed) return <LoadError view="the follow-up list" retry={reload} />;
  if (!data) return <Loading />;
  const remind = async (r: FRow) => {
    try { await api('POST', `/api/console/networks/${networkId}/follow-up/${r.id}/remind`); toast(`Reminder sent to ${r.member.owner}.`); reload(); }
    catch (e) { const x = e as ApiError; toast(x.code === 'too_soon' ? `A reminder was sent ${durationText((Date.now() - new Date(String(x.body.lastReminderAt)).getTime()) / 1000)} ago. You can send another after ${timeText(String(x.body.nextReminderAt))}.` : 'Something went wrong. Try again.'); } // MSG-52
  };
  const dismiss = async () => { await api('POST', `/api/console/networks/${networkId}/follow-up/${dismissing!.id}/dismiss`, { reason }); setDismissing(null); setReason(''); toast('Row dismissed.'); reload(); };
  const longest = data.rows[0] ? (Date.now() - new Date(data.rows[0].startedAt).getTime()) / 1000 : 0;
  return (
    <section className="page">
      <header className="page-header">
        <div><h1 className="h1">Follow-up</h1><p className="status-line">{data.rows.length === 1 ? '1 customer waiting · Longest wait first' : `${data.rows.length} customers waiting · Longest wait first`}</p></div>
      </header>
      {data.rows.length > 0 && <div className="kpis kpis-4">
        <StatCard label="Customers waiting" icon={<Icon name="user" />} value={data.rows.length} />
        <StatCard label="Longest wait" icon={<Icon name="clock" />} value={durationText(longest)} />
        <StatCard label="Reminded" icon={<Icon name="out" />} value={data.rows.filter((r) => r.lastReminderAt).length} />
        <StatCard label="Held by the owner" icon={<Icon name="phone" />} value={data.rows.filter((r) => r.holder === 'owner').length} />
      </div>}
      <section className="panel panel-flush">
        <div className="filters panel-toolbar"><input aria-label="Branch" placeholder="Branch" value={q.get('branch') || ''} onChange={(e) => { const n = new URLSearchParams(q); if (e.target.value) n.set('branch', e.target.value); else n.delete('branch'); setQ(n); }} /></div>
        {data.rows.length === 0 ? <div className="empty"><Icon name="check" size={20} /><p>No customers have waited longer than the unanswered threshold.</p></div> :
          <div className="table-wrap"><table className="table table-flat"><thead><tr><th>Owner</th><th>Branch</th><th>Customer</th><th>Waiting since</th><th>Waiting</th><th>Holder</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.rows.map((r) => <tr key={r.id}><td><span className="who">{r.member.kind === 'channel' ? <WhatsAppMark size={22} variant="soft" /> : <span className="avatar sm" aria-hidden="true">{r.member.owner[0]}</span>}{r.member.owner}</span></td><td>{r.member.branch || 'None'}</td>
              <td><code className="masked">{r.customer}</code></td><td className="nowrap">{timeText(r.startedAt)}</td>
              <td><span className="badge badge-sync_missed">{durationText((Date.now() - new Date(r.startedAt).getTime()) / 1000)}</span></td><td>{r.holder === 'none' ? <span className="muted">Not held</span> : r.holder === 'owner' ? 'Owner' : 'Agent'}</td>
              <td><div className="row row-end">{r.member.state === 'removed' ? <span className="sub">{r.member.kind === 'channel' ? 'Number disconnected' : 'Member removed'}</span> : r.member.kind === 'channel'
                ? <span className="sub" title="A Business API number has no owner to remind: an agent answers it.">Agents answer</span> : <button className="btn btn-secondary btn-sm" onClick={() => remind(r)}>Remind owner</button>}
                <button className="btn btn-secondary btn-sm" onClick={() => setDismissing(r)}>Dismiss</button></div></td></tr>)}</tbody></table></div>}
      </section>
      {dismissing && <Dialog title="Dismiss this row?" onClose={() => setDismissing(null)}>
        <div className="field"><label htmlFor="dr">Reason</label><Select id="dr" placeholder="Choose a reason" value={reason} onChange={setReason} options={(cfg.data?.dismissReasons || []).map((x) => ({ value: x, label: x }))} /></div>
        <div className="row-end"><button className="btn btn-secondary" onClick={() => setDismissing(null)}>Cancel</button><button className="btn btn-primary" disabled={!reason} onClick={dismiss}>Dismiss</button></div></Dialog>}
      {node}
    </section>
  );
}
