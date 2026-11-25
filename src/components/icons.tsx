// The console's icon set: 16 px, 1.6 stroke, currentColor. Decorative: aria-hidden; the text beside carries the meaning.
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const paths: Record<string, React.ReactNode> = {
  board: <><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" {...P} /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" {...P} /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1" {...P} /><rect x="9" y="9" width="4.5" height="4.5" rx="1" {...P} /></>,
  chat: <path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5V11.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z" {...P} />,
  chart: <><path d="M2.5 13.5h11" {...P} /><path d="M4.5 11V8M8 11V4.5M11.5 11V6.5" {...P} /></>,
  clock: <><circle cx="8" cy="8" r="5.5" {...P} /><path d="M8 5v3l2 1.5" {...P} /></>,
  shield: <path d="M8 2.2 13 4v3.8c0 3-2.2 5.2-5 6-2.8-.8-5-3-5-6V4l5-1.8Z" {...P} />,
  gear: <><circle cx="8" cy="8" r="2.2" {...P} /><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" {...P} /></>,
  phone: <rect x="4.5" y="1.8" width="7" height="12.4" rx="1.6" {...P} />,
  user: <><circle cx="8" cy="5.5" r="2.6" {...P} /><path d="M2.8 13.8c.8-2.4 2.8-3.6 5.2-3.6s4.4 1.2 5.2 3.6" {...P} /></>,
  bot: <><rect x="3" y="5" width="10" height="8" rx="2" {...P} /><path d="M8 2.5V5M6 9h.01M10 9h.01" {...P} /></>,
  pause: <><circle cx="8" cy="8" r="5.5" {...P} /><path d="M6.6 6v4M9.4 6v4" {...P} /></>,
  alert: <><path d="M8 2.5 14 13H2L8 2.5Z" {...P} /><path d="M8 6.5v3M8 11.3v.01" {...P} /></>,
  link: <><path d="M6.5 9.5 9.5 6.5" {...P} /><path d="M7 4.5 8.2 3.3a2.5 2.5 0 0 1 3.5 3.5L10.5 8M9 11.5l-1.2 1.2a2.5 2.5 0 0 1-3.5-3.5L5.5 8" {...P} /></>,
  check: <><circle cx="8" cy="8" r="5.5" {...P} /><path d="m5.6 8.2 1.7 1.7 3.2-3.4" {...P} /></>,
  plus: <path d="M8 3.5v9M3.5 8h9" {...P} />,
  download: <><path d="M8 2.5v7.5M5 7l3 3 3-3" {...P} /><path d="M3 12.5h10" {...P} /></>,
  out: <><path d="M9.5 3H12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H9.5" {...P} /><path d="M6.5 5.5 4 8l2.5 2.5M4 8h6.5" {...P} /></>,
  menu: <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" {...P} />,
  eye: <><path d="M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8Z" {...P} /><circle cx="8" cy="8" r="1.9" {...P} /></>,
  eyeOff: <><path d="M6.2 4.1A6 6 0 0 1 8 3.8C12 3.8 14.2 8 14.2 8a10 10 0 0 1-1.7 2.2M9.6 11.9A6 6 0 0 1 8 12.2C4 12.2 1.8 8 1.8 8a10 10 0 0 1 2.2-2.7" {...P} /><path d="M2.5 2.5l11 11" {...P} /></>,
  mail: <><rect x="2" y="3.5" width="12" height="9" rx="1.5" {...P} /><path d="m2.5 4.5 5.5 4.2 5.5-4.2" {...P} /></>,
  lock: <><rect x="3" y="7" width="10" height="7" rx="1.5" {...P} /><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" {...P} /></>,
  back: <path d="M9.5 3.5 5 8l4.5 4.5" {...P} />,
  history: <><path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7L2.5 6" {...P} /><path d="M2.5 3v3h3M8 5.2V8l2 1.2" {...P} /></>,
  chevron: <path d="m4.5 6.5 3.5 3.5 3.5-3.5" {...P} />,
  tick: <path d="m3.8 8.4 2.7 2.7 5.7-6" {...P} />,
  filter: <path d="M2.5 3.5h11l-4.2 5v4l-2.6 1.2V8.5L2.5 3.5Z" {...P} />,
  inbox: <><path d="M2.5 9.5 4.3 3.8a1 1 0 0 1 1-.8h5.4a1 1 0 0 1 1 .8l1.8 5.7v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1v-3Z" {...P} /><path d="M2.5 9.5h3l1 1.5h3l1-1.5h3" {...P} /></>,
  swap: <path d="M4.5 3 2.5 5l2 2M2.5 5h9M11.5 13l2-2-2-2M13.5 11h-9" {...P} />,
};
export type IconName = keyof typeof paths;
export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="icon">{paths[name]}</svg>;
