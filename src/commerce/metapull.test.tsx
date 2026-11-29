// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../auth/session', () => ({ useMe: () => ({ me: { account: { name: 'Wulan', email: 'wulan@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
const { META_CATALOGS, useCommerce } = await import('./store');

describe('Catalog API: connecting a Meta catalog imports that catalog’s own items', () => {
  const mc = (name: string) => META_CATALOGS.find((x) => x.name.startsWith(name))!;
  it.each([['Prima Spare Parts', 'Spare parts'], ['Prima Lubricants', 'Lubricants']])('%s', async (metaName, name) => {
    const { result } = renderHook(() => useCommerce(`n-pull-${name}`));
    const m = mc(metaName);
    let id = '';
    await act(async () => { id = (await result.current.createCatalog({ name, currency: 'IDR', source: 'catalog_api', metaCatalogId: m.id, metaCatalogName: m.name, pull: m.items.length })).id; });
    const got = result.current.db.products.filter((p) => p.catalogId === id).map((p) => p.sku);
    expect(got).toEqual(m.items.map(([sku]) => sku));
    expect(got.some((s) => s.startsWith('ACC-'))).toBe(false);
    expect(result.current.db.syncRuns.find((r) => r.catalogId === id)?.detail).toBe(m.items.length ? `${m.items.length} products pulled from Meta catalog “${m.name}”` : 'Nothing new on Meta');
  }, 10_000);
});
