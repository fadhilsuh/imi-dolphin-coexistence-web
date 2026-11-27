// The connection-type step of "Add member" (concept): WhatsApp Business app (Coexistence) or WhatsApp Business API (Cloud API only),
// what each means, and the owner details for an API number. Coexistence keeps the real, existing flow.
// Not in Register A yet: the texts need the PM's approval.
import { useState } from 'react';
import { Icon, type IconName } from '../components/icons';
import { ApiNumError, type NewMember } from './store';

export type ConnectionType = 'coexistence' | 'api';

const COMPARE: { label: string; coex: string; api: string }[] = [
  { label: 'The WhatsApp Business app', coex: 'Keeps working on the phone, next to 3Dolphins', api: 'Not used: the number works only through 3Dolphins' },
  { label: 'Catalog and product messages', coex: 'Not available (Meta does not support it for these numbers)', api: 'Available: 3Dolphins catalogs, product and catalog messages' },
  { label: 'Business profile', coex: 'Managed in the app only', api: 'Managed from 3Dolphins' },
  { label: 'Chat history', coex: 'Up to 6 months synced when connecting', api: 'Starts empty' },
  { label: 'Groups, calls, status', coex: 'Stay in the app', api: 'Not available' },
  { label: 'Throughput', coex: '20 messages per second', api: 'Up to 80 messages per second' },
  { label: 'Price', coex: 'Messages from the app stay free', api: 'Every message at Meta’s Cloud API prices' },
];

export function TypeChoice({ value, onChange, allowed }: { value: ConnectionType; onChange: (t: ConnectionType) => void; allowed: { coexistence: boolean; api: boolean } }) {
  const card = (t: ConnectionType, icon: IconName, title: string, text: string) => (
    <label className={`type-card${value === t ? ' type-card-on' : ''}${allowed[t] ? '' : ' type-card-off'}`}>
      <input type="radio" name="conn-type" value={t} checked={value === t} disabled={!allowed[t]} onChange={() => onChange(t)} />
      <span className="type-card-icon" aria-hidden="true"><Icon name={icon} /></span>
      <span className="type-card-text"><strong>{title}</strong><span className="sub">{text}</span>
        {!allowed[t] && <span className="sub">Turned off in this network’s settings.</span>}</span>
    </label>);
  return <div className="stack">
    <fieldset className="type-cards"><legend className="sr-only">Connection type</legend>
      {card('coexistence', 'phone', 'WhatsApp Business app', 'The owner keeps using the app on the phone. 3Dolphins receives a copy of the chats (Coexistence).')}
      {card('api', 'plug', 'WhatsApp Business API', 'The number runs on the WhatsApp Business Platform only. Needed for catalogs and product messages.')}
    </fieldset>
    <div className="table-wrap"><table className="table table-flat compare-table">
      <thead><tr><th scope="col"><span className="sr-only">Feature</span></th><th scope="col">Business app</th><th scope="col">Business API</th></tr></thead>
      <tbody>{COMPARE.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.coex}</td><td>{r.api}</td></tr>)}</tbody></table></div>
  </div>;
}

const API_CAPS: { id: string; icon: IconName; title: string; items: string[] }[] = [
  { id: 'before', icon: 'phone', title: 'Before you invite', items: [
    'The owner needs a Facebook account that can manage their Meta business portfolio, or creates one while connecting.',
    'The number must receive an SMS or a call for its verification code.',
    'A number that is on WhatsApp or WhatsApp Business today must first be deleted there (Settings, Account, Delete account). Its chats stay on the phone only.',
  ] },
  { id: 'available', icon: 'check', title: 'Available in 3Dolphins', items: [
    'One-to-one chats in both directions, all through 3Dolphins.',
    'Catalogs, product and catalog messages, and the business profile.',
    'Quality rating and messaging limit of the number, from Meta.',
  ] },
  { id: 'changes', icon: 'alert', title: 'Good to know', items: [
    'Meta reviews the display name. Until it is approved, messages show the number instead of the name.',
    'A new business starts at 250 customers a day. Business verification raises the limit.',
    'A free-form reply is possible only within 24 hours of the customer’s last message; after that, only a template.',
  ] },
];

export function ApiCapabilities() {
  return <div className="caps">
    <p className="muted">The number moves to the WhatsApp Business Platform and is used only through 3Dolphins.</p>
    {API_CAPS.map((g) => <section key={g.id} className={`caps-group caps-${g.id}`} aria-labelledby={`apicaps-${g.id}`}>
      <h3 id={`apicaps-${g.id}`} className="caps-title"><Icon name={g.icon} />{g.title}</h3>
      <ul>{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>)}
  </div>;
}

/** Owner details for an API number. Resolves through `onAdd`, which throws ApiNumError on a bad field. */
export function ApiDetails({ onAdd, onBack, busy }: { onAdd: (m: NewMember) => void; onBack: () => void; busy?: boolean }) {
  const [f, setF] = useState<NewMember>({ ownerName: '', ownerEmail: '', branch: '', phone: '', displayName: '', numberSource: 'new' });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof NewMember, v: string) => setF({ ...f, [k]: v });
  const submit = (e: React.FormEvent) => { e.preventDefault(); setError(null); try { onAdd(f); } catch (err) { setError(err instanceof ApiNumError ? err.message : 'Could not add the member.'); } };
  return <form className="stack" onSubmit={submit}>
    {([['ownerName', 'Owner name', 'text'], ['ownerEmail', 'Owner email', 'email'], ['branch', 'Branch (optional)', 'text'], ['phone', 'Number to connect (optional)', 'tel']] as const).map(([k, l, t]) =>
      <div className="field" key={k}><label htmlFor={`api-${k}`}>{l}</label><input id={`api-${k}`} type={t} value={f[k]} onChange={(e) => set(k, e.target.value)} required={k === 'ownerName' || k === 'ownerEmail'} /></div>)}
    <div className="field"><label htmlFor="api-displayName">Display name</label><input id="api-displayName" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} required />
      <p className="hint">What customers see. Meta reviews it, so use the business’s real name.</p></div>
    <fieldset className="field"><legend>This number is</legend>
      <label className="radio"><input type="radio" name="src" checked={f.numberSource === 'new'} onChange={() => set('numberSource', 'new')} />Not on WhatsApp yet</label>
      <label className="radio"><input type="radio" name="src" checked={f.numberSource === 'from_app'} onChange={() => set('numberSource', 'from_app')} />On WhatsApp or WhatsApp Business today</label>
      {f.numberSource === 'from_app' && <p className="hint hint-warn">The owner must delete the WhatsApp account on the phone before connecting. Chats stay on the phone only and do not move to 3Dolphins.</p>}
    </fieldset>
    <p className="hint">The owner receives the invitation email right away (concept: nothing is sent).</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="row-end"><button type="button" className="btn btn-secondary" onClick={onBack}><Icon name="back" />Back</button><button className="btn btn-primary" disabled={busy}>Add and invite</button></div>
  </form>;
}
