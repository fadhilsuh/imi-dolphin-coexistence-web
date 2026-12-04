// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const notRefused = () => false; // stable, like the real hook: a new function each render would reload on every render
vi.mock('../auth/session', () => ({ useRefusal: () => notRefused, useMe: () => ({ me: null }), displayName: () => '' }));
vi.mock('../owner/meta', () => ({ loadSdk: vi.fn(() => Promise.resolve()), openSignup: vi.fn() }));
const { ChannelCatalogSection } = await import('./pages');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const PATH = '/api/console/networks/n1/channels/ch_1';
const CATALOGS = { source: 'partner', business: { id: 'b1', name: 'PT Prima' }, rows: [
  { id: '61579931024', name: 'Spare Parts', vertical: 'commerce', productCount: 6, sharedBy: null },
  { id: '61570098812', name: 'Accessories', vertical: 'commerce', productCount: 1, sharedBy: 'Client' }] };
const calls: { method: string; url: string; body: unknown }[] = [];
type Reply = (body: unknown) => Promise<Response>;
const stub = (routes: Record<string, Reply | unknown>) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; const body = init?.body ? JSON.parse(String(init.body)) : undefined; calls.push({ method, url, body });
  const r = routes[`${method} ${url}`];
  return typeof r === 'function' ? (r as Reply)(body) : r === undefined ? json(404, {}) : json(200, r);
}));
const toasts: string[] = [];
const show = (o: { admin?: boolean; connected?: boolean } = {}) => render(<MemoryRouter>
  <ChannelCatalogSection path={PATH} networkId="n1" admin={o.admin ?? true} connected={o.connected ?? true} wabaId="W1" toast={(t) => toasts.push(t)} /></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; toasts.length = 0; });

describe('Number page → Catalog', () => {
  it('shows the catalog Meta has connected, and says every number in the account uses it', async () => {
    stub({ [`GET ${PATH}/catalog`]: { catalog: { id: '61579931024', name: 'Spare Parts' }, wabaId: 'W1' } });
    show({ admin: false });
    expect(await screen.findByText('Spare Parts')).toBeTruthy();
    expect(screen.getByText('61579931024')).toBeTruthy();
    expect(screen.getByText(/one catalog per WhatsApp Business Account/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull(); // only an admin changes it
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('an admin connects a catalog from the business’s catalogs', async () => {
    stub({ [`GET ${PATH}/catalog`]: { catalog: null, wabaId: 'W1' }, 'GET /api/console/networks/n1/commerce/meta-catalogs': CATALOGS,
      [`PUT ${PATH}/catalog`]: { catalog: { id: '61570098812', name: 'Accessories' }, wabaId: 'W1' } });
    show();
    expect(await screen.findByText(/No catalog is connected/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect catalog' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Accessories/ }));
    expect(screen.getByText('1 product · shared by Client')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Accessories')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ catalogId: '61570098812' });
    expect(toasts).toEqual(['Accessories is connected.']);
  });

  it('keeps the dialog open with Meta’s words when Meta refuses', async () => {
    stub({ [`GET ${PATH}/catalog`]: { catalog: { id: '61579931024', name: 'Spare Parts' }, wabaId: 'W1' }, 'GET /api/console/networks/n1/commerce/meta-catalogs': CATALOGS,
      [`PUT ${PATH}/catalog`]: () => json(502, { error: { code: 'meta_error', message: 'The catalog was not connected on Meta. Meta said: Catalog not eligible' } }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    expect(((await screen.findByRole('radio', { name: /Spare Parts/ })) as HTMLElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByRole('button', { name: 'Connect' }) as HTMLButtonElement).disabled).toBe(true); // the one connected now
    fireEvent.click(screen.getByRole('radio', { name: /Accessories/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The catalog was not connected on Meta. Meta said: Catalog not eligible');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('does not offer a catalog held in 3Dolphins’ business', async () => {
    stub({ [`GET ${PATH}/catalog`]: { catalog: { id: '61579931024', name: 'Spare Parts' }, wabaId: 'W1' },
      'GET /api/console/networks/n1/commerce/meta-catalogs': { ...CATALOGS, source: 'client', rows: [...CATALOGS.rows, { id: '1152743640737974', name: 'Forge New Catalog', vertical: 'commerce', productCount: 1, sharedBy: null, hosted: true }] } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const forge = (await screen.findByRole('radio', { name: /Forge New Catalog/ })) as HTMLButtonElement;
    expect(forge.disabled).toBe(true);
    expect(forge.textContent).toMatch(/In 3Dolphins’ business: Meta doesn’t connect it/);
    expect(((screen.getByRole('radio', { name: /Accessories/ })) as HTMLButtonElement).disabled).toBe(false);
  });

  it('reads the number’s catalog again when the old one could not be put back', async () => {
    let lost = false;
    stub({ [`GET ${PATH}/catalog`]: () => json(200, { catalog: lost ? null : { id: '61579931024', name: 'Spare Parts' }, wabaId: 'W1' }),
      'GET /api/console/networks/n1/commerce/meta-catalogs': CATALOGS,
      [`PUT ${PATH}/catalog`]: () => { lost = true; return json(502, { error: { code: 'catalog_lost', message: 'The catalog was not connected on Meta. Spare Parts could not be put back, so no catalog is connected to this number now.' } }); } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Accessories/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/no catalog is connected to this number now/);
    expect(await screen.findByText(/No catalog is connected, so products can’t be sent/)).toBeTruthy();
    expect(calls.filter((c) => c.method === 'GET' && c.url === `${PATH}/catalog`).length).toBe(2);
  });

  it('an admin removes it after confirming', async () => {
    stub({ [`GET ${PATH}/catalog`]: { catalog: { id: '61579931024', name: 'Spare Parts' }, wabaId: 'W1' }, [`DELETE ${PATH}/catalog`]: { catalog: null, wabaId: 'W1' } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(screen.getByText(/The catalog and its products stay on Meta/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).at(-1)!);
    expect(await screen.findByText(/No catalog is connected/)).toBeTruthy();
    expect(toasts).toEqual(['Catalog removed from the number.']);
  });

  it('a number that is not connected yet reads nothing', async () => {
    stub({});
    show({ connected: false });
    expect(screen.getByText(/Connect the number first/)).toBeTruthy();
    await waitFor(() => expect(calls).toEqual([]));
  });
});
