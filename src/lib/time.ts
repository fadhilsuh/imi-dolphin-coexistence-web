// WIB days and the console's date forms (AC-SUP-24, DT-11, MSG-110). WIB is UTC+7 all year, so the browser's own zone never decides.
const WIB = 7 * 3600000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Today's WIB day, YYYY-MM-DD, whatever the computer's time zone. */
export const wibToday = (now = Date.now()) => new Date(now + WIB).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const parts = (day: string) => day.split('-').map(Number) as [number, number, number];

export type Choice = 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'custom';
export const CHOICE_LABEL: Record<Choice, string> = { yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days', thisMonth: 'This month', lastMonth: 'Last month', custom: 'Custom range' }; // MSG-55

/** DT-11: the first and last day of a choice, counted from `today`. */
export function daysOf(choice: Exclude<Choice, 'custom'>, today = wibToday()): { from: string; to: string } {
  const [y, m] = parts(today);
  switch (choice) {
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'last7': return { from: addDays(today, -6), to: today };
    case 'last30': return { from: addDays(today, -29), to: today };
    case 'thisMonth': return { from: `${y}-${pad(m)}-01`, to: today };
    case 'lastMonth': { const first = m === 1 ? `${y - 1}-12-01` : `${y}-${pad(m - 1)}-01`; return { from: first, to: addDays(`${y}-${pad(m)}-01`, -1) }; }
  }
}

/** MSG-110 range forms ("9 to 15 Jun", "17 May to 15 Jun", one day "14 Jun"; another year ends with the year). */
export function rangeText(from: string, to: string, today = wibToday()): string {
  const [fy, fm, fd] = parts(from); const [ty, tm, td] = parts(to); const cy = parts(today)[0];
  if (from === to) return `${fd} ${MON[fm - 1]}${fy !== cy ? ` ${fy}` : ''}`;
  if (fy !== ty) return `${fd} ${MON[fm - 1]} ${fy} to ${td} ${MON[tm - 1]} ${ty}`;
  const tail = fy !== cy ? ` ${fy}` : '';
  return fm === tm ? `${fd} to ${td} ${MON[tm - 1]}${tail}` : `${fd} ${MON[fm - 1]} to ${td} ${MON[tm - 1]}${tail}`;
}

/** The choice whose days equal these days, else custom (DT-11 note). */
export function choiceFor(from: string, to: string, today = wibToday()): Choice {
  for (const c of ['yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth'] as const) { const d = daysOf(c, today); if (d.from === from && d.to === to) return c; }
  return 'custom';
}

/** MSG-110 times: "Today, 10:44", "Yesterday, 21:40", "3 Jun, 15:10", "3 Jun 2025, 15:10" (WIB, 24-hour). */
export function timeText(iso: string | Date | null, now = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime(); const d = new Date(t + WIB).toISOString(); const day = d.slice(0, 10); const hm = d.slice(11, 16);
  const today = wibToday(now);
  if (day === today) return `Today, ${hm}`;
  if (day === addDays(today, -1)) return `Yesterday, ${hm}`;
  const [y, m, dd] = parts(day);
  return `${dd} ${MON[m - 1]}${y !== parts(today)[0] ? ` ${y}` : ''}, ${hm}`;
}
export const clock = (iso: string | Date) => new Date(new Date(iso).getTime() + WIB).toISOString().slice(11, 16);

/** MSG-110 durations, whole units rounded down: "45 min", "13 h 4 min", "2 h", "2 d 3 h", "2 d". */
export function durationText(seconds: number): string {
  const m = Math.max(0, Math.floor(seconds / 60));
  if (m < 60) return `${m} min`;
  if (m < 1440) { const h = Math.floor(m / 60); const r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; }
  const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}
