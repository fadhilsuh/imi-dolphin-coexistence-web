// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

vi.mock('../auth/session', () => ({ useRefusal: () => () => false, useMe: () => ({ me: null }), displayName: () => '' }));
const { MetaChannelsSection } = await import('./MetaChannelsSection');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const MANAGE = 'https://www.facebook.com/facebook_business_extension?app_id=app-1&external_business_id=3dolphins-n1';
const CONNECTED = { state: 'connected', enabled: true, business: { id: 'bm-77', name: 'PT Client Fashion' }, manageUrl: MANAGE,
  page: { id: '1093847561', name: 'Client Fashion', username: 'clientfashion', link: 'https://www.facebook.com/clientfashion' },
  instagram: { id: '17841400000000001', username: 'client.fashion', name: 'Client Fashion', followers: 18400, link: 'https://www.instagram.com/client.fashion/' },
  assets: { catalogId: '61575550001', pageId: '1093847561', igProfileId: '17841400000000001', pixelId: null, commerceMerchantSettingsId: null } };
const calls: { method: string; url: string; body: unknown }[] = [];
const stub = (first: unknown, after: Record<string, unknown> = {}) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (method === 'GET') return json(200, first);
  const key = url.split('/').pop()!;
  return key in after ? json(key === 'launch' ? 201 : 200, after[key]) : json(404, {});
}));
const toasts: string[] = [];
const show = (admin = true) => render(<MemoryRouter><MetaChannelsSection networkId="n1" admin={admin} toast={(m) => toasts.push(m)} /></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; toasts.length = 0; });

describe('Settings → Facebook & Instagram', () => {
  it('shows the connected Page and Instagram account with links to them and to Meta', async () => {
    stub(CONNECTED);
    show();
    expect(await screen.findByText('@client.fashion')).toBeTruthy();
    expect(calls[0].url).toBe('/api/console/networks/n1/commerce/meta-connection?refresh=1');
    expect(screen.getByText('Instagram · Client Fashion · 18,400 followers')).toBeTruthy();
    expect((screen.getByRole('link', { name: /Client Fashion Facebook Page/ }) as HTMLAnchorElement).href).toBe('https://www.facebook.com/clientfashion');
    expect((screen.getByRole('link', { name: /@client\.fashion/ }) as HTMLAnchorElement).href).toBe('https://www.instagram.com/client.fashion/');
    expect((screen.getByRole('link', { name: /Change on Meta/ }) as HTMLAnchorElement).href).toBe(MANAGE);
    expect(screen.getByRole('link', { name: 'Meta business' }).getAttribute('href')).toBe('/n/n1/commerce/meta-business');
    expect(screen.getByText('Connected')).toBeTruthy();
  });

  it('says when no Instagram account was chosen, and shows only the ID when Meta did not name the Page', async () => {
    stub({ ...CONNECTED, instagram: null, page: { id: '1093847561', name: null, username: null, link: 'https://www.facebook.com/1093847561' } });
    show(false);
    expect(await screen.findByText('No Instagram account')).toBeTruthy();
    expect(screen.getByText(/An admin adds it\./)).toBeTruthy();
    expect(screen.getByText('1093847561')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Change on Meta/ })).toBeNull(); // a manager does not change it
  });

  it('an admin connects from Settings with the same Meta Business Extension flow', async () => {
    stub({ state: 'none', enabled: true }, {
      launch: { connection: { state: 'connecting', enabled: true }, launch: { nonce: 'N1', appId: 'app-1', graphVersion: 'v23.0', scope: 'x', extras: {}, simulated: true } },
      complete: CONNECTED,
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Facebook' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Facebook' }));
    expect(await screen.findByText('@client.fashion')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/complete'))!.body).toEqual({ code: 'simulated', nonce: 'N1' });
    expect(toasts).toEqual(['PT Client Fashion is connected.']);
  });

  it('nobody can start before Meta approves MBE, and a manager never can', async () => {
    stub({ state: 'none', enabled: false });
    show();
    expect(await screen.findByText('Meta Business Extension is not available yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect with Facebook' })).toBeNull();
    cleanup(); stub({ state: 'failed', enabled: true, failedReason: 'Meta sign-in did not finish. Try again.' }); show(false);
    expect(await screen.findByText('Meta sign-in did not finish. Try again.')).toBeTruthy();
    expect(screen.getByText('An admin connects it.')).toBeTruthy();
  });
});
