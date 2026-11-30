// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

let role: 'admin' | 'manager' = 'admin';
vi.mock('../auth/session', () => ({ useRefusal: () => () => false, useMe: () => ({ me: null }), displayName: () => '' }));
vi.mock('../coex/common', async (orig) => ({ ...(await orig<typeof import('../coex/common')>()), useNet: () => ({ networkId: 'n1', role, network: { name: 'Prima' } }) }));
const { MetaBusiness } = await import('./MetaBusiness');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const CONNECTED = { state: 'connected', enabled: true, externalBusinessId: '3dolphins-n1', business: { id: 'bm-77', name: 'PT Client Fashion' },
  assets: { catalogId: '61575550001', pageId: '1093847561', igProfileId: null, pixelId: '880011', commerceMerchantSettingsId: null },
  features: [{ name: 'catalog', type: 'catalog', instanceId: 'fi' }], failedReason: null, connectedBy: 'Wulan Sari', connectedAt: new Date().toISOString(),
  disconnectedAt: null, checkedAt: new Date().toISOString(), manageUrl: 'https://www.facebook.com/facebook_business_extension?app_id=app-1&external_business_id=3dolphins-n1' };
const calls: { method: string; url: string; body: unknown }[] = [];
const stub = (first: unknown, after: Record<string, unknown> = {}) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (method === 'GET') return json(200, first);
  const key = url.split('/').pop()!;
  return key in after ? json(key === 'launch' ? 201 : 200, after[key]) : json(404, {});
}));
const page = () => render(<MemoryRouter initialEntries={['/n/n1/commerce/meta-business']}><Routes><Route path="/n/:networkId/commerce/meta-business" element={<MetaBusiness />} /></Routes></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; role = 'admin'; });

describe('Commerce → Meta business (Meta Business Extension)', () => {
  it('an admin connects: the attempt is prepared, Meta’s code goes to the service with the nonce, the business shows', async () => {
    stub({ state: 'none', enabled: true }, {
      launch: { connection: { state: 'connecting', enabled: true }, launch: { nonce: 'N1', appId: 'app-1', graphVersion: 'v23.0', scope: 'manage_business_extension,catalog_management', extras: {}, simulated: true } },
      complete: CONNECTED,
    });
    page();
    expect(await screen.findByText('No Meta business connected')).toBeTruthy();
    expect(calls[0].url).toBe('/api/console/networks/n1/commerce/meta-connection?refresh=1');
    fireEvent.click(screen.getByRole('button', { name: 'Connect Meta business' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Facebook' }));
    expect(calls.filter((c) => c.url.endsWith('/launch'))).toHaveLength(1); // one launch per press
    expect(await screen.findByText('PT Client Fashion')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/complete'))!.body).toEqual({ code: 'simulated', nonce: 'N1' });
    expect(screen.getByText('PT Client Fashion is connected.')).toBeTruthy();
    expect(screen.getByText('61575550001')).toBeTruthy();
    expect(screen.getAllByText('Catalog')).toHaveLength(2); // the row label and the installed feature
    expect((screen.getByRole('link', { name: /Manage on Meta/ }) as HTMLAnchorElement).href).toBe(CONNECTED.manageUrl);
  });

  it('a failed attempt shows Meta’s reason and offers to try again', async () => {
    stub({ state: 'failed', enabled: true, failedReason: 'Meta did not give 3Dolphins access to the business. Try again, or ask 3Dolphins support.' });
    page();
    expect(await screen.findByText('Meta did not give 3Dolphins access to the business. Try again, or ask 3Dolphins support.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('before Meta approves MBE nobody can start, and a manager never can', async () => {
    stub({ state: 'none', enabled: false });
    page();
    expect(await screen.findByText('Meta Business Extension is not available yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Meta business' })).toBeNull();
    cleanup(); role = 'manager'; stub({ state: 'none', enabled: true }); page();
    expect(await screen.findByText('An admin connects it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Meta business' })).toBeNull();
  });

  it('an admin disconnects after confirming; a manager sees no Disconnect', async () => {
    stub(CONNECTED, { disconnect: { ...CONNECTED, state: 'disconnected', disconnectedAt: new Date().toISOString() } });
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText('Disconnect PT Client Fashion?')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' }).at(-1)!);
    expect(await screen.findByText('No Meta business connected')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/disconnect'))).toBe(true);
    cleanup(); role = 'manager'; stub(CONNECTED); page();
    expect(await screen.findByText('PT Client Fashion')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });
});
