// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';

const notRefused = () => false; // stable, like the real hook
vi.mock('../auth/session', () => ({ useRefusal: () => notRefused, useMe: () => ({ me: null }), displayName: () => '' }));
const openSignup = vi.fn();
vi.mock('../owner/meta', () => ({ loadSdk: vi.fn(() => Promise.resolve()), openSignup: (...a: unknown[]) => openSignup(...a) }));
const { ChannelPage } = await import('./pages');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const PATH = '/api/console/networks/n1/channels/ch_1';
const channel = { id: 'ch_1', name: 'Movon Shop', branch: 'Jakarta', state: 'connected', isDefault: true, number: '+62 859-2468-3995', verifiedName: 'Movon Digital House', nameStatus: 'APPROVED',
  quality: 'GREEN', messagingLimit: 'TIER_250', wabaId: 'W1', phoneNumberId: 'P1', businessId: 'B1', catalogAccess: false, catalogBusiness: false, failedStep: null, failedReason: null,
  createdBy: 'Wulan', createdAt: '2026-11-28T01:00:00Z', connectedAt: '2026-11-28T01:05:00Z', disconnectedAt: null, checkedAt: '2026-11-28T01:06:00Z' };
const calls: { method: string; url: string; body: unknown }[] = [];
const show = (role = 'admin') => render(<MemoryRouter initialEntries={['/n/n1/channels/ch_1']}><Routes>
  <Route path="/n/:networkId" element={<Outlet context={{ role, network: { name: 'Movon' } }} />}><Route path="channels/:channelId" element={<ChannelPage />} /></Route></Routes></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; openSignup.mockReset(); });

describe('Number page → Allow catalogs', () => {
  it('reruns Meta’s window for the same number, then says catalogs are made in its business', async () => {
    let allowed = false;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method || 'GET'; calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (method === 'GET' && url.startsWith(`${PATH}?`)) return json(200, { ...channel, catalogAccess: allowed, catalogBusiness: allowed });
      if (method === 'GET' && url === `${PATH}/catalog`) return json(200, { catalog: null, wabaId: 'W1' });
      if (url.endsWith('/settings')) return json(200, { sendingSystem: 'srm' });
      if (method === 'POST' && url === `${PATH}/catalog-access`) return json(201, { channel, launch: { sessionId: 's9', appId: 'a', graphVersion: 'v23.0', configId: 'cfg_cat', featureType: '' } });
      if (method === 'POST' && url === '/api/complete') { allowed = true; return json(200, { status: 'onboarded' }); }
      return json(404, {});
    }));
    openSignup.mockResolvedValue({ kind: 'code', code: 'meta-code', wabaId: 'W1', phoneNumberId: 'P1', businessId: 'B1', event: 'FINISH' });
    show();
    expect(await screen.findByText(/not in 3Dolphins’/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Allow catalogs' }));
    expect(await screen.findByText(/The number stays connected/)).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Continue with Facebook' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    expect(await screen.findByText('Catalogs allowed. New catalogs are created in this number’s business.')).toBeTruthy();
    expect(screen.getByText('In its business')).toBeTruthy();
    expect(openSignup.mock.calls[0][0]).toMatchObject({ sessionId: 's9', configId: 'cfg_cat' });
    expect(calls.find((c) => c.url === '/api/complete')!.body).toMatchObject({ sessionId: 's9', code: 'meta-code', waba_id: 'W1' });
  });

  it('a manager sees whether catalogs are allowed but cannot start it', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.startsWith(`${PATH}?`) ? json(200, channel)
      : url === `${PATH}/catalog` ? json(200, { catalog: null, wabaId: 'W1' }) : url.endsWith('/settings') ? json(200, { sendingSystem: null }) : json(404, {})));
    show('manager');
    expect(await screen.findByText('Not allowed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Allow catalogs' })).toBeNull();
  });
});

describe('Number page → a number another channel still holds', () => {
  it('says so in 3Dolphins’ words, not as Meta’s, and offers Try again', async () => {
    const reason = 'This number is already in 3Dolphins as “Support line” (connected). Disconnect that one in Settings, then press Try again here.';
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method || 'GET';
      if (method === 'GET' && url.startsWith(`${PATH}?`)) return json(200, { ...channel, state: 'failed', shared: true, failedStep: 'number_in_use', failedReason: reason });
      if (method === 'GET' && url === `${PATH}/catalog`) return json(200, { catalog: null, wabaId: 'W1' });
      if (url.endsWith('/settings')) return json(200, { sendingSystem: 'srm', sharedNumbers: true });
      return json(404, {});
    }));
    show();
    expect(await screen.findByText('Connecting stopped at saving the number in 3Dolphins.')).toBeTruthy();
    expect(screen.getByText(reason, { exact: false })).toBeTruthy();
    expect(screen.queryByText(/Meta said/)).toBeNull();
    expect(screen.getByText('Shared with another partner')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
