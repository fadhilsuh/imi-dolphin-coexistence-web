import { Icon, type IconName } from '../components/icons';

/**
 * What a WhatsApp Business app number can and cannot do once it is connected (Coexistence), shown to an admin before they add and
 * invite a member. Source: Meta, "Onboard WhatsApp Business app users" (requirements, limitations, pricing, customer service
 * window, feature comparison, linked devices). Only what 3Dolphins actually mirrors is listed as available: edits and deletions
 * (edit/revoke webhooks) are not processed yet, so they are left out.
 * Not in Register A yet: the texts need the PM's approval.
 */
export const CAPABILITIES: { id: string; icon: IconName; title: string; items: string[] }[] = [
  {
    id: 'before', icon: 'phone', title: 'Before you invite',
    items: [
      'The owner needs WhatsApp Business version 2.24.17 or newer.',
      'Contacts and chat history sync in the first 24 hours after connecting. The owner keeps the phone close and the app open.',
      'The owner opens the app at least once every 14 days, or the connection ends.',
    ],
  },
  {
    id: 'available', icon: 'check', title: 'Available in 3Dolphins',
    items: [
      'One-to-one chats in both directions, including messages the owner sends from the app.',
      'Up to 6 months of past one-to-one chats, if the owner chooses to share them while connecting.',
      'Contacts that have a WhatsApp number.',
    ],
  },
  {
    id: 'changes', icon: 'alert', title: "Changes in the owner's app",
    items: [
      'Disappearing messages, view once and live location are turned off in one-to-one chats.',
      'Broadcast lists become read-only, and no new ones can be created.',
      'Linked devices are signed out and can be linked again. WhatsApp for Windows and Wear OS cannot be used.',
    ],
  },
  {
    id: 'app-only', icon: 'lock', title: 'Stays in the app only',
    items: [
      'Group chats, and voice and video calls.',
      'Catalog, orders, status, channels and the business profile.',
      'Greeting and away messages, quick replies and labels.',
    ],
  },
  {
    id: 'limits', icon: 'clock', title: 'Good to know',
    items: [
      'A free-form reply from 3Dolphins is possible only within 24 hours of the customer’s last message. After that, only a template can be sent.',
      'Messages sent from the app stay free. Messages sent through 3Dolphins are charged at Meta’s Cloud API prices.',
      'The number can send up to 20 messages per second.',
    ],
  },
];

export function Capabilities() {
  return <div className="caps">
    <p className="muted">The member keeps their number and the WhatsApp Business app. Connecting it to 3Dolphins works like this.</p>
    {CAPABILITIES.map((g) => <section key={g.id} className={`caps-group caps-${g.id}`} aria-labelledby={`caps-${g.id}`}>
      <h3 id={`caps-${g.id}`} className="caps-title"><Icon name={g.icon} />{g.title}</h3>
      <ul>{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>)}
  </div>;
}
