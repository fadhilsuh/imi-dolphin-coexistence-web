// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

vi.mock('../auth/session', () => ({ useMe: () => ({ me: { account: { name: 'Wulan', email: 'wulan@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
const { useCommerce } = await import('./store');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
type Call = { method: string; url: string; body: any };
const calls: Call[] = [];
/** The service: items-batch answers come from `answers` in order; products and batch reads from the maps. */
const stub = (answers: unknown[], review: Record<string, string> = {}, batch?: unknown) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (url.endsWith('/items-batch')) { const a = answers.shift(); return a instanceof Response ? Promise.resolve(a) : json(200, a); }
  if (url.includes('/batches/')) return json(200, batch);
  if (url.endsWith('/products')) return json(200, { catalog: { id: '6157', name: 'Parts' }, rows: Object.entries(review).map(([sku, reviewStatus]) => ({ sku, reviewStatus })) });
  return json(404, {});
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; });

const input = (sku: string, extra = {}) => ({ sku, title: `Part ${sku}`, description: 'A part.', price: '125000', currency: 'IDR', availability: 'in stock', condition: 'new',
  link: `https://shop.example/p/${sku}`, imageUrl: `https://cdn.example/${sku}.jpg`, brand: 'Prima', gtin: '', mpn: '', category: 'Parts', attributes: [], itemGroupId: '', size: '', color: '', gender: '' as const, inventory: 5, ...extra });

async function setup(net: string) {
  const { result } = renderHook(() => useCommerce(net));
  let id = '';
  await act(async () => {
    id = (await result.current.createCatalog({ name: 'Parts', currency: 'IDR', source: 'manual', metaCatalogId: '6157000000001', metaCatalogName: 'Parts' })).id;
    for (const sku of ['OK-1', 'BAD-1', 'SLOW-1']) await result.current.saveProduct(id, input(sku));
    await result.current.saveProduct(id, input('NOPRICE', { price: '' }));
  });
  const p = (sku: string) => result.current.db.products.find((x) => x.catalogId === id && x.sku === sku)!;
  return { result, id, p };
}

describe('Publishing to Meta goes through the service (items_batch)', () => {
  it('sends the ready products, applies Meta’s result per SKU, keeps the invalid one back, and sync reads what was still running', async () => {
    const { result, id, p } = await setup('n-pub-1');
    stub([{ state: 'processing', handle: 'H1', blocked: [], warnings: [{ sku: 'OK-1', message: 'Missing recommended field: brand.' }],
      results: [{ sku: 'OK-1', method: 'update', ok: true }, { sku: 'BAD-1', method: 'update', ok: false, message: 'Image could not be downloaded (HTTP 404).', transient: false }, { sku: 'SLOW-1', method: 'update', ok: null }] }],
    { 'OK-1': 'approved', 'SLOW-1': 'pending' }, { state: 'finished', handle: 'H1', results: [{ sku: 'SLOW-1', method: 'update', ok: true }], blocked: [], warnings: [] });
    let r: any; await act(async () => { r = await result.current.publish(id, null); });
    const sent = calls.find((c) => c.url.endsWith('/items-batch'))!;
    expect(sent.url).toBe('/api/console/networks/n-pub-1/commerce/meta-catalogs/6157000000001/items-batch');
    expect(sent.body.items.map((x: any) => x.sku)).toEqual(['OK-1', 'BAD-1', 'SLOW-1']); // NOPRICE is invalid: never sent
    expect(sent.body.items[0]).toMatchObject({ sku: 'OK-1', price: '125000', currency: 'IDR', imageUrl: 'https://cdn.example/OK-1.jpg', inventory: 5 });
    expect([r.ok, r.failed, r.pending, r.blocked.map((b: any) => b.sku), r.warnings]).toEqual([1, 1, 1, ['NOPRICE'], 1]);
    expect([p('OK-1').publish, p('OK-1').review, p('BAD-1').publish, p('BAD-1').error?.message, p('SLOW-1').publish])
      .toEqual(['published', 'pending', 'failed', 'Image could not be downloaded (HTTP 404).', 'publishing']);
    expect(result.current.db.batches[0]).toMatchObject({ handle: 'H1', pending: ['SLOW-1'] });

    // Sync: the running batch's result by handle, then Meta's review status
    let s: any; await act(async () => { s = await result.current.sync(id); });
    expect(calls.some((c) => c.url === '/api/console/networks/n-pub-1/commerce/meta-catalogs/6157000000001/batches/H1?skus=SLOW-1')).toBe(true);
    expect([p('SLOW-1').publish, p('OK-1').review, s.reviewed]).toEqual(['published', 'approved', 1]);
    expect(result.current.db.batches.find((b) => b.handle === 'H1')?.pending).toBeUndefined();
  });

  it('a busy Meta leaves the products as they were and says so', async () => {
    const { result, id, p } = await setup('n-pub-2');
    stub([new Response(JSON.stringify({ error: { code: 'meta_busy', message: 'Meta is busy. Try again in a minute.' } }), { status: 503 })]);
    let err = ''; await act(async () => { await result.current.publish(id, null).catch((e: Error) => { err = e.message; }); });
    expect(err).toBe('Meta is busy. Try again in a minute.');
    expect(p('OK-1').publish).toBe('not_published');
  });

  it('stock goes to Meta only for products on Meta; archived products are deleted on Meta at the next publish', async () => {
    const { result, id, p } = await setup('n-pub-3');
    stub([{ state: 'finished', handle: 'H2', blocked: [], warnings: [], results: [{ sku: 'OK-1', method: 'update', ok: true }] },
      { state: 'finished', handle: 'H3', blocked: [], warnings: [], results: [{ sku: 'OK-1', method: 'stock', ok: true }] },
      { state: 'finished', handle: 'H4', blocked: [], warnings: [], results: [{ sku: 'OK-1', method: 'delete', ok: true }] }]);
    await act(async () => { await result.current.publish(id, [p('OK-1').id]); });
    let st: any; await act(async () => { st = await result.current.updateInventory(id, [{ id: p('OK-1').id, inventory: 0 }, { id: p('BAD-1').id, inventory: 3 }]); });
    const stockCall = calls.filter((c) => c.url.endsWith('/items-batch'))[1];
    expect(stockCall.body).toEqual({ stock: [{ sku: 'OK-1', inventory: 0, availability: 'out of stock' }] });
    expect([st.sent, st.local, p('OK-1').availability, p('BAD-1').inventory]).toEqual([1, 1, 'out of stock', 3]);
    await act(async () => { await result.current.archiveProducts([p('OK-1').id]); });
    const archived = () => result.current.db.products.find((x) => x.catalogId === id && x.sku === 'OK-1')!;
    expect(archived().publish).toBe('delete_pending');
    await act(async () => { await result.current.publish(id, [archived().id]); });
    expect(calls.filter((c) => c.url.endsWith('/items-batch'))[2].body).toEqual({ items: [], deletes: ['OK-1'] });
    expect(archived().publish).toBe('deleted');
  });
});
