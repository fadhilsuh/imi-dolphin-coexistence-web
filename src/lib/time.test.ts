import { describe, expect, it } from 'vitest';
import { daysOf, rangeText, wibToday, durationText, choiceFor } from './time';

// Today is 15 Jun (DT-11's example column).
const today = '2026-06-15';
describe('DT-11 period choices (WIB days)', () => {
  it('each choice covers the days DT-11 states', () => {
    expect(daysOf('yesterday', today)).toEqual({ from: '2026-06-14', to: '2026-06-14' });
    expect(daysOf('last7', today)).toEqual({ from: '2026-06-09', to: '2026-06-15' });
    expect(daysOf('last30', today)).toEqual({ from: '2026-05-17', to: '2026-06-15' });
    expect(daysOf('thisMonth', today)).toEqual({ from: '2026-06-01', to: '2026-06-15' });
    expect(daysOf('lastMonth', today)).toEqual({ from: '2026-05-01', to: '2026-05-31' });
    expect(daysOf('thisMonth', '2026-06-01')).toEqual({ from: '2026-06-01', to: '2026-06-01' });
    expect(daysOf('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('closed-control texts match DT-11', () => {
    expect(rangeText('2026-06-14', '2026-06-14', today)).toBe('14 Jun');
    expect(rangeText('2026-06-09', '2026-06-15', today)).toBe('9 to 15 Jun');
    expect(rangeText('2026-05-17', '2026-06-15', today)).toBe('17 May to 15 Jun');
    expect(rangeText('2026-05-01', '2026-05-31', today)).toBe('1 to 31 May');
  });
  it('picked days equal to a choice show as that choice', () => {
    expect(choiceFor('2026-06-09', '2026-06-15', today)).toBe('last7');
    expect(choiceFor('2026-06-03', '2026-06-09', today)).toBe('custom');
  });
  it('"today" is the WIB day whatever the computer says (AC-SUP-24)', () => {
    // 23:30 UTC on 14 Jun is 06:30 WIB on 15 Jun; a browser in Asia/Makassar or America/New_York sees other local days.
    expect(wibToday(Date.parse('2026-06-14T23:30:00Z'))).toBe('2026-06-15');
    expect(wibToday(Date.parse('2026-06-14T16:59:00Z'))).toBe('2026-06-14');
    expect(wibToday(Date.parse('2026-06-14T17:00:00Z'))).toBe('2026-06-15');
  });
  it('durations follow MSG-110', () => {
    expect(durationText(45 * 60)).toBe('45 min'); expect(durationText((13 * 60 + 4) * 60)).toBe('13 h 4 min');
    expect(durationText(2 * 3600)).toBe('2 h'); expect(durationText((51) * 3600)).toBe('2 d 3 h'); expect(durationText(48 * 3600)).toBe('2 d');
  });
});
