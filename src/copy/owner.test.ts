import { describe, expect, it } from 'vitest';
import { checklist, splitFirst, t } from './owner';

describe('owner copy (Register A, verbatim)', () => {
  it('MSG-03 splits into its lead and five points in both languages, no word lost', () => {
    for (const lang of ['id', 'en'] as const) {
      const text = t('MSG-03', lang, { network: 'Prima Motor' });
      const c = checklist(text);
      expect(c.items).toHaveLength(5);
      expect(`${c.lead} ${c.items.map((x, i) => `${i + 1}. ${x}`).join(' ')}`).toBe(text);
    }
  });
  it('a heading is the first sentence and the body the rest (MSG-02)', () => {
    const [h, b] = splitFirst(t('MSG-02', 'en', { number: '+62 812 1234 5678', network: 'Prima Motor' }));
    expect(h).toBe('Connect +62 812 1234 5678 to Prima Motor.');
    expect(b).toBe('You keep your number and your app.');
  });
});
