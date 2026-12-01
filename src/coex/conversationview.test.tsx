// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';

const notRefused = () => false; // stable, like the real hook
vi.mock('../auth/session', () => ({ useRefusal: () => notRefused, useMe: () => ({ me: null }), displayName: () => '' }));
Element.prototype.scrollIntoView = () => {}; // jsdom has no layout
const { ConversationView } = await import('./Conversations');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const BASE = '/api/console/networks/n1/conversations/c1';
const soon = new Date(Date.now() + 3600000).toISOString();
const thread = (items: unknown[], holder = 'none') => ({
  conversation: { id: 'c1', customerNumber: '+62 812-0000-5998', customerLast4: '5998', customerName: 'Fadhil Suh', holder, holdUntil: holder === 'none' ? null : soon,
    ownerLastPhoneAt: new Date().toISOString(), member: { owner: 'Ratih', state: 'connected', kind: 'member' } },
  window: { open: true, endsAt: soon }, access: { endsAt: soon }, replies: { on: true, takeovers: true, sendRule: true }, items });
const msg = (o: Record<string, unknown>) => ({ kind: 'message', at: new Date().toISOString(), type: 'text', ...o });
const calls: { method: string; url: string; body: unknown }[] = [];
const show = () => render(<MemoryRouter initialEntries={['/n/n1/conversations/c1']}><Routes>
  <Route path="/n/:networkId" element={<Outlet context={{ role: 'admin', network: { name: 'Prima' } }} />}>
    <Route path="conversations/:conversationId" element={<ConversationView />} /></Route></Routes></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; });

describe('Conversation → replies from the console', () => {
  it('shows Meta’s delivery status, and why a message was not delivered', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => { calls.push({ method: 'GET', url, body: null });
      return url.startsWith(`${BASE}/thread`) ? json(200, thread([
        msg({ source: 'customer', label: 'Customer', text: 'Halo' }),
        msg({ source: 'platform', label: 'Sent from the console · Ratih', text: 'halo kak', delivery: 'read', deliveryError: null }),
        msg({ source: 'platform', label: 'Sent from the console · Ratih', text: 'tes lagi', delivery: 'failed', deliveryError: { code: 131026, title: 'Message undeliverable' } }),
      ])) : json(404, {}); }));
    show();
    expect(await screen.findByText('Not delivered. WhatsApp said: Message undeliverable (131026).')).toBeTruthy();
    expect(screen.getByText('· Read')).toBeTruthy();
  });

  it('after "takeover needed", Take over and send sends the same reply with takeover', async () => {
    let held = true;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method || 'GET'; const body = init?.body ? JSON.parse(String(init.body)) : null; calls.push({ method, url, body });
      if (method === 'POST' && url === `${BASE}/replies`) {
        if (!body.takeover) return json(409, { error: { code: 'takeover_needed', message: 'takeover_needed', holder: 'owner' } });
        held = false; return json(200, { holder: 'agent', takeover: true });
      }
      if (url.startsWith(`${BASE}/thread`)) return json(200, thread([msg({ source: 'customer', label: 'Customer', text: 'Halo' })], held ? 'owner' : 'agent'));
      return json(404, {});
    }));
    show();
    fireEvent.change(await screen.findByLabelText('Reply to the customer'), { target: { value: 'halo kak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Take over and send' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((p) => (p.body as { takeover: boolean }).takeover)).toEqual([false, true]);
    expect((posts[0].body as { requestKey: string }).requestKey).toBe((posts[1].body as { requestKey: string }).requestKey); // the same press
  });
});
