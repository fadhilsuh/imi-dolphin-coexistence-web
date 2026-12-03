// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../auth/session', () => ({ useMe: () => ({ me: { account: { name: 'Wulan', email: 'wulan@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
vi.mock('../coex/common', async (orig) => ({ ...(await orig<typeof import('../coex/common')>()), useNet: () => ({ networkId: 'n-meta', role: 'admin', network: { name: 'Prima' } }) }));
const { useCommerce } = await import('./store');
const { Catalogs } = await import('./Catalogs');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const item = (sku: string, title: string) => ({ sku, title, description: '', price: '98000', currency: 'IDR', availability: 'in stock', condition: 'new', brand: 'Denso', category: 'Filters', link: '', imageUrl: '' });
const CATALOGS = { business: { id: 'b1', name: 'InMotion Indonesia' }, rows: [{ id: 'm-parts', name: 'Real spare parts', vertical: 'commerce', productCount: 2 }, { id: 'm-empty', name: 'Empty one', vertical: 'commerce', productCount: 0 }, { id: 'm-shared', name: 'new_product_catalog', vertical: 'commerce', productCount: 1, sharedBy: 'Movon Digital House' }] };
const PRODUCTS: Record<string, ReturnType<typeof item>[]> = { 'm-parts': [item('FLT-AIR-AV', 'Air filter Avanza'), item('SPK-IRD-K16', 'Iridium spark plug')], 'm-empty': [] };
const posts: { url: string; body: unknown }[] = [];
const NOT_ADMIN = 'Meta lets only an admin of the business create catalogs, and 3Dolphins is not one. Create the catalog in Meta Commerce Manager, then connect it here with Catalog API.';
const SIGN_IN = 'Meta lets only an admin of the business create catalogs, and 3Dolphins is not one. Sign in with Facebook as an admin of the business to create it, or create it in Meta Commerce Manager and connect it here with Catalog API.';
const LOGIN = { appId: 'app-1', graphVersion: 'v23.0', configId: null, scope: 'catalog_management,business_management', simulated: true };
// 'login': refused without a code, created with one (`access` as given); 'login_not_admin': the signed-in account is refused too.
const stubMeta = (createFails: boolean | 'not_admin' | 'login' | 'login_not_admin' = false, access = true) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  if (init?.method === 'POST' && url.endsWith('/meta-catalogs')) {
    const body = JSON.parse(String(init.body)); posts.push({ url, body });
    if (createFails === 'not_admin') return json(403, { error: { code: 'catalog_create_not_allowed', message: NOT_ADMIN } });
    if ((createFails === 'login' || createFails === 'login_not_admin') && !body.code) return json(403, { error: { code: 'catalog_create_not_allowed', message: SIGN_IN, login: LOGIN } });
    if (createFails === 'login_not_admin') return json(403, { error: { code: 'login_not_admin', message: 'Meta says the Facebook account you signed in with is not an admin of this business.' } });
    if (createFails === 'login') return json(201, { id: '61599990002', name: body.name, vertical: 'commerce', productCount: 0, access });
    return createFails ? json(502, { error: { code: 'meta_error', message: 'The catalog was not created on Meta. Meta said: Invalid parameter' } })
      : json(201, { id: '61599990001', name: 'Parts Surabaya', vertical: 'commerce', productCount: 0 });
  }
  const m = /meta-catalogs\/([^/]+)\/products$/.exec(url);
  if (m) return PRODUCTS[m[1]] ? json(200, { catalog: CATALOGS.rows.find((c) => c.id === m[1]), rows: PRODUCTS[m[1]] }) : json(404, { error: { code: 'not_found', message: 'This catalog is not one the business can reach on Meta.' } });
  if (url.endsWith('/meta-catalogs')) return json(200, CATALOGS);
  return json(404, {});
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); posts.length = 0; });

describe('Catalog API source: real Meta catalogs through the service', () => {
  it('the dialog lists the catalogs Meta returns, and connecting imports that catalog’s items', async () => {
    stubMeta();
    render(<MemoryRouter initialEntries={['/n/n-meta/commerce/catalogs']}><Routes><Route path="/n/:networkId/commerce/catalogs" element={<Catalogs />} /><Route path="/n/:networkId/commerce/catalogs/:id" element={<p>catalog page</p>} /></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'New catalog' }));
    fireEvent.change(screen.getByLabelText('Catalog name'), { target: { value: 'Parts from Meta' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Catalog source' })).getByText('Catalog API'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Real spare parts')).toBeTruthy();
    expect(screen.getByText('Step 3 of 3 · Catalogs InMotion Indonesia can reach on Meta')).toBeTruthy();
    expect(screen.getByText('2 items · id m-parts')).toBeTruthy();
    expect(screen.getByText('Shared by Movon Digital House · 1 item · id m-shared')).toBeTruthy(); // shared with the business as a partner
    expect(screen.queryByText('Prima Lubricants (old)')).toBeNull();
    fireEvent.click(screen.getByText('Real spare parts'));
    fireEvent.click(screen.getByRole('button', { name: 'Connect and import' }));
    expect(await screen.findByText('catalog page', {}, { timeout: 3000 })).toBeTruthy();
  }, 10_000);

  it('Pull from Meta brings in only items 3Dolphins does not have yet, and reports a catalog Meta no longer has', async () => {
    stubMeta();
    const { result } = renderHook(() => useCommerce('n-meta-pull'));
    let id = '';
    await act(async () => { id = (await result.current.createCatalog({ name: 'Parts', currency: 'IDR', source: 'catalog_api', metaCatalogId: 'm-parts', metaCatalogName: 'Real spare parts', items: [PRODUCTS['m-parts'][0]] })).id; });
    expect(result.current.db.products.filter((p) => p.catalogId === id).map((p) => p.sku)).toEqual(['FLT-AIR-AV']);
    let n = 0; await act(async () => { n = await result.current.pull(id); });
    expect(n).toBe(1);
    expect(result.current.db.products.filter((p) => p.catalogId === id).map((p) => p.sku)).toEqual(['FLT-AIR-AV', 'SPK-IRD-K16']);
    let gone = '';
    await act(async () => { const c = await result.current.createCatalog({ name: 'Gone', currency: 'IDR', source: 'catalog_api', metaCatalogId: 'm-deleted', metaCatalogName: 'Deleted', items: [] });
      await result.current.pull(c.id).catch((e: Error) => { gone = e.message; }); });
    expect(gone).toBe('This catalog is not one the business can reach on Meta.');
  });

  const startManual = (name: string) => {
    render(<MemoryRouter initialEntries={['/n/n-meta/commerce/catalogs']}><Routes><Route path="/n/:networkId/commerce/catalogs" element={<Catalogs />} /><Route path="/n/:networkId/commerce/catalogs/:id" element={<p>catalog page</p>} /></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'New catalog' }));
    fireEvent.change(screen.getByLabelText('Catalog name'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(screen.getByText(/also created on Meta, as an e-commerce catalog/)).toBeTruthy(); // "Added manually" is the default source
    fireEvent.click(screen.getByRole('button', { name: 'Create and add products' }));
  };

  it('a catalog added by hand is created on Meta first, and keeps that Meta catalog', async () => {
    stubMeta();
    startManual('Parts Surabaya');
    expect(await screen.findByText('catalog page', {}, { timeout: 3000 })).toBeTruthy();
    expect(posts).toEqual([{ url: '/api/console/networks/n-meta/commerce/meta-catalogs', body: { name: 'Parts Surabaya' } }]);
    const { result } = renderHook(() => useCommerce('n-meta'));
    expect(result.current.db.catalogs.find((c) => c.name === 'Parts Surabaya')).toMatchObject({ metaCatalogId: '61599990001', metaCatalogName: 'Parts Surabaya', source: 'manual' });
  }, 10_000);

  it('when Meta refuses, the dialog says why and no catalog is made here', async () => {
    stubMeta(true);
    startManual('Will Fail');
    expect((await screen.findByRole('alert')).textContent).toBe('The catalog was not created on Meta. Meta said: Invalid parameter');
    const { result } = renderHook(() => useCommerce('n-meta'));
    expect(result.current.db.catalogs.some((c) => c.name === 'Will Fail')).toBe(false);
  });

  it('an admin of the number’s business signs in with Facebook, and the catalog is created with that sign-in', async () => {
    stubMeta('login');
    startManual('Movon Sale');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(SIGN_IN);
    fireEvent.click(within(alert).getByRole('button', { name: 'Sign in with Facebook' }));
    expect(await screen.findByText('catalog page', {}, { timeout: 3000 })).toBeTruthy();
    expect(posts.map((p) => p.body)).toEqual([{ name: 'Movon Sale' }, { name: 'Movon Sale', code: 'sim-login' }]);
    const { result } = renderHook(() => useCommerce('n-meta'));
    expect(result.current.db.catalogs.find((c) => c.name === 'Movon Sale')).toMatchObject({ metaCatalogId: '61599990002', source: 'manual' });
  }, 10_000);

  it('once refused, the main button signs in directly; when Meta gives 3Dolphins no access, the dialog says what to do', async () => {
    stubMeta('login', false);
    startManual('No Access');
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Create and add products' }));
    expect(await screen.findByText(/Meta did not give 3Dolphins access to it/)).toBeTruthy();
    expect(posts.map((p) => p.body)).toEqual([{ name: 'No Access' }, { name: 'No Access', code: 'sim-login' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('catalog page')).toBeTruthy();
  }, 10_000);

  it('when the account signed in with is not an admin either, no catalog is made and Catalog API stays offered', async () => {
    stubMeta('login_not_admin');
    startManual('Not Admin Either');
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Sign in with Facebook' }));
    expect(await screen.findByText(/not an admin of this business/)).toBeTruthy();
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Use Catalog API' })).toBeTruthy();
    const { result } = renderHook(() => useCommerce('n-meta'));
    expect(result.current.db.catalogs.some((c) => c.name === 'Not Admin Either')).toBe(false);
  });

  it('when 3Dolphins is not an admin of the business, the dialog explains it and offers Catalog API', async () => {
    stubMeta('not_admin');
    startManual('Not Admin');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(NOT_ADMIN);
    fireEvent.click(within(alert).getByRole('button', { name: 'Use Catalog API' }));
    expect(await screen.findByText('Real spare parts')).toBeTruthy(); // step 3: the catalogs the business can reach
    expect(screen.queryByRole('alert')).toBeNull();
    const { result } = renderHook(() => useCommerce('n-meta'));
    expect(result.current.db.catalogs.some((c) => c.name === 'Not Admin')).toBe(false);
  });
});
