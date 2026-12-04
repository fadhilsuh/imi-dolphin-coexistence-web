// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { replyState, type ReplyInput } from './replyState';

const openSignup = vi.fn();
vi.mock('../owner/meta', () => ({ loadSdk: vi.fn(() => Promise.resolve()), openSignup: (...a: unknown[]) => openSignup(...a) }));
const { ApiChannelsSection } = await import('./pages');

afterEach(() => { cleanup(); vi.unstubAllGlobals(); openSignup.mockReset(); });

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const channel = { id: 'ch_1', name: 'Shop line', branch: 'Jakarta', state: 'connected', isDefault: true, number: '+62 812-1111-2222', verifiedName: 'Toko Prima', nameStatus: 'APPROVED',
  quality: 'GREEN', messagingLimit: 'TIER_250', wabaId: 'W1', phoneNumberId: 'P1', businessId: 'B1', failedStep: null, failedReason: null, createdBy: 'Wulan',
  createdAt: '2026-11-28T01:00:00Z', connectedAt: '2026-11-28T01:05:00Z', disconnectedAt: null, checkedAt: '2026-11-28T01:06:00Z' };

describe('Settings → WhatsApp Business API (real service)', () => {
  it('lists the network’s numbers with their state, quality and messaging limit', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, { rows: [channel, { ...channel, id: 'ch_2', name: 'Old line', state: 'disconnected', isDefault: false }] })));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem="srm" /></MemoryRouter>);
    expect(await screen.findByText('Shop line')).toBeTruthy();
    expect(screen.getByText('Default for commerce')).toBeTruthy();
    expect(screen.getByText('High')).toBeTruthy();
    expect(screen.getByText(/250 customers a day/)).toBeTruthy();
    expect(screen.queryByText('Old line')).toBeNull();
    expect(screen.getByText('1 disconnected number kept in the history.')).toBeTruthy();
  });

  it('Connect number prepares the attempt on the service, then opens Meta’s window from the button and completes', async () => {
    const calls: { url: string; body: unknown }[] = [];
    openSignup.mockResolvedValue({ kind: 'code', code: 'meta-code', wabaId: 'W9', phoneNumberId: 'P9', businessId: 'B9', event: 'FINISH', catalogIds: ['61500000001'] });
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null; calls.push({ url, body });
      if (url.endsWith('/channels/launch')) return json(201, { channel: { ...channel, id: 'ch_9', state: 'connecting', catalogAccess: true }, launch: { sessionId: 's9', appId: 'a', graphVersion: 'v23.0', configId: 'cfg', featureType: '' } });
      if (url === '/api/complete') return json(200, { status: 'onboarded' });
      return json(200, { rows: [] });
    }));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem={null} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect number' }));
    expect(screen.getByText(/No sending system yet/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Channel name'), { target: { value: 'Shop line' } });
    fireEvent.change(screen.getByLabelText(/Branch/), { target: { value: 'Jakarta' } });
    expect(screen.getByRole('radio', { name: /Messages and catalog/ }).getAttribute('aria-checked')).toBe('true'); // the default
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('When Meta asks for catalogs, pick the one this number sells from. It is connected to the number for you.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/complete')).toBe(true));
    expect(calls.find((c) => c.url.endsWith('/launch'))!.body).toEqual({ name: 'Shop line', branch: 'Jakarta', catalog: true });
    expect(openSignup).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 's9', featureType: '' }));
    expect(calls.find((c) => c.url === '/api/complete')!.body).toEqual({ sessionId: 's9', code: 'meta-code', waba_id: 'W9', phone_number_id: 'P9', business_id: 'B9', flow_event: 'FINISH', catalog_ids: ['61500000001'] });
  });

  it('a closed Meta window keeps the dialog open with a way to try again', async () => {
    openSignup.mockResolvedValue({ kind: 'closed' });
    vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/launch')
      ? json(201, { channel: { ...channel, state: 'connecting' }, launch: { sessionId: 's1', appId: 'a', graphVersion: 'v23.0', configId: 'cfg', featureType: '' } }) : json(200, { rows: [] })));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem="srm" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect number' }));
    fireEvent.change(screen.getByLabelText('Channel name'), { target: { value: 'Shop line' } });
    expect(screen.getByRole('radio', { name: /Messages and catalog/ }).getAttribute('aria-disabled')).toBeNull(); // always offered
    fireEvent.click(screen.getByRole('radio', { name: /Messages only/ }));
    expect(screen.getByRole('radio', { name: /Messages only/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Continue with Facebook' })).toBeTruthy();
    expect(screen.queryByText('When Meta asks for catalogs, pick the one this number sells from. It is connected to the number for you.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/closed before the end/);
    expect(screen.getByRole('button', { name: 'Continue with Facebook' })).toBeTruthy();
    openSignup.mockResolvedValue({ kind: 'closed', reason: 'This phone number is already registered.' }); // Meta's window reported an ERROR
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Meta stopped the signup: This phone number is already registered. Press the button to try again.'));
  });

  it('joins a number another partner uses: the PIN instead of a generated one, messages only, the messaging account passed on', async () => {
    const calls: { url: string; body: unknown }[] = [];
    openSignup.mockResolvedValue({ kind: 'code', code: 'meta-code', wabaId: 'W-theirs', phoneNumberId: 'P7', businessId: 'B7', event: 'FINISH', messagingAccountId: 'MA-ours' });
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null; calls.push({ url, body });
      if (url.endsWith('/channels/launch')) return json(201, { channel: { ...channel, id: 'ch_7', state: 'connecting', catalogAccess: false, shared: true }, launch: { sessionId: 's7', appId: 'a', graphVersion: 'v23.0', configId: 'cfg', featureType: '' } });
      if (url === '/api/complete') return json(200, { status: 'onboarded' });
      return json(200, { rows: [] });
    }));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem="srm" sharedNumbers /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect number' }));
    fireEvent.change(screen.getByLabelText('Channel name'), { target: { value: 'Support line' } });
    fireEvent.click(screen.getByLabelText('Another partner already uses this number'));
    expect(screen.queryByRole('radio', { name: /Messages and catalog/ })).toBeNull(); // messages only
    expect(screen.queryByText('This number is on WhatsApp today')).toBeNull();
    const go = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true); // no PIN yet
    fireEvent.change(screen.getByLabelText('Two-step verification PIN'), { target: { value: '12a34' } });
    expect((screen.getByLabelText('Two-step verification PIN') as HTMLInputElement).value).toBe('1234'); // digits only
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Two-step verification PIN'), { target: { value: '024680' } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    expect(await screen.findByText('Choose its existing WhatsApp Business Account and the existing number. Don’t create new ones.')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/launch'))!.body).toEqual({ name: 'Support line', branch: '', catalog: false, shared: true, pin: '024680' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/complete')).toBe(true));
    expect(calls.find((c) => c.url === '/api/complete')!.body).toMatchObject({ sessionId: 's7', waba_id: 'W-theirs', messaging_account_id: 'MA-ours' });
  });

  it('offers joining a shared number only when the service has it on', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, { rows: [] })));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem="srm" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect number' }));
    expect(screen.queryByText('Another partner already uses this number')).toBeNull();
    expect(screen.getByRole('radio', { name: /Messages and catalog/ })).toBeTruthy();
  });

  it('shows a shared number as Shared in the list', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, { rows: [{ ...channel, shared: true }] })));
    render(<MemoryRouter><ApiChannelsSection networkId="n1" admin sendingSystem="srm" sharedNumbers /></MemoryRouter>);
    expect(await screen.findByText('Shared')).toBeTruthy();
  });
});

describe('reply state (one rule for the list, the header and the reply box)', () => {
  const base: ReplyInput = { kind: 'business_api', holder: 'none', holderName: null, holdUntil: null, me: 'Wulan', lastCustomerAt: new Date().toISOString(), numberOk: true, repliesOn: true, takeovers: true };
  const later = new Date(Date.now() + 30 * 60000).toISOString();
  it('maps each condition to one state and one kind of reply box', () => {
    expect(replyState(base)).toMatchObject({ key: 'open', composer: 'free' });
    expect(replyState({ ...base, holder: 'agent', holderName: 'Wulan', holdUntil: later })).toMatchObject({ key: 'mine', composer: 'free' });
    expect(replyState({ ...base, holder: 'agent', holderName: 'Budi', holdUntil: later })).toMatchObject({ key: 'other', composer: 'readonly', reason: 'Budi is replying.' });
    expect(replyState({ ...base, lastCustomerAt: new Date(Date.now() - 25 * 3600000).toISOString() })).toMatchObject({ key: 'template', composer: 'template' });
    expect(replyState({ ...base, numberOk: false })).toMatchObject({ key: 'number', composer: 'readonly' });
    expect(replyState({ ...base, repliesOn: false })).toMatchObject({ key: 'off', composer: 'readonly' });
  });
  it('the owner on the phone holds only on members’ phones; takeovers decide between take over and read-only', () => {
    const owner = { ...base, kind: 'business_app' as const, holder: 'owner' as const, holdUntil: later };
    expect(replyState(owner)).toMatchObject({ key: 'owner', composer: 'takeover' });
    expect(replyState({ ...owner, takeovers: false })).toMatchObject({ key: 'owner', composer: 'readonly' });
    expect(replyState({ ...owner, holdUntil: new Date(Date.now() - 60000).toISOString() })).toMatchObject({ key: 'open' });
  });
});
