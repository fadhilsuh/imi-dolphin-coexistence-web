// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../auth/session', () => ({ useRefusal: () => () => false, useMe: () => ({ me: { account: { name: 'Wulan', email: 'w@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
let role: 'admin' | 'manager' = 'manager';
vi.mock('../coex/common', async (orig) => ({ ...(await orig<typeof import('../coex/common')>()), useNet: () => ({ networkId: 'n-ord', role, network: { name: 'Prima' } }) }));
const { Orders, OrderCard } = await import('./Orders');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const ORDER = { id: 'ord_1', receivedAt: new Date().toISOString(), status: 'received', statusBy: null, statusAt: null, catalogId: '6157', itemCount: 6, total: 562000, currency: 'IDR',
  items: [{ sku: 'FLT-AIR-AV', quantity: 2, unitPrice: 85000, currency: 'IDR' }, { sku: 'SPK-IRD-K16', quantity: 4, unitPrice: 98000, currency: 'IDR' }],
  conversation: { id: 'cnv_1', customerLast4: '4321' }, number: { id: 'mem_1', name: 'Shop line', kind: 'channel' } };
const calls: { method: string; url: string; body: unknown }[] = [];
let status = 'received';
const PARTNERS = [{ id: 'cpt_1', name: 'Web shop', checkoutUrlTemplate: 'https://shop.example/c?ref={checkoutId}', state: 'active', isDefault: true, createdBy: 'Wulan', createdAt: '', eventsUrl: 'https://console.test/api/commerce/partners/cpt_1/events' }];
const stub = (sendError?: { code: string; message: string }) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; const body = init?.body ? JSON.parse(String(init.body)) : undefined; calls.push({ method, url, body });
  if (url.endsWith('/checkout-partners') && method === 'GET') return json(200, { rows: PARTNERS, placeholders: ['checkoutId', 'orderId', 'total', 'currency', 'items', 'catalogId'] });
  if (url.endsWith('/checkout-partners') && method === 'POST') return json(201, { partner: { ...PARTNERS[0], id: 'cpt_2', name: (body as { name: string }).name, isDefault: false }, secret: 'cps_shown_once' });
  if (url.endsWith('/checkout')) return sendError ? json(409, { error: sendError }) : json(201, { id: 'chk_1', status: 'sent' });
  if (method === 'POST') { status = (body as { status: string }).status; return json(200, { ...ORDER, status }); }
  return json(200, { rows: [{ ...ORDER, status }], counts: { received: status === 'received' ? 1 : 0, confirmed: status === 'confirmed' ? 1 : 0, cancelled: status === 'cancelled' ? 1 : 0 } });
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; status = 'received'; role = 'manager'; });

describe('Orders', () => {
  it('lists orders with their items and total, links the conversation, and confirms one', async () => {
    stub();
    render(<MemoryRouter><Routes><Route path="*" element={<Orders />} /></Routes></MemoryRouter>);
    const row = (await screen.findByText('Customer …4321')).closest('tr')!;
    expect((screen.getByText('Customer …4321') as HTMLAnchorElement).getAttribute('href')).toBe('/n/n-ord/conversations/cnv_1');
    expect(within(row).getByText('Rp 562.000')).toBeTruthy();
    expect(within(row).getByText('FLT-AIR-AV')).toBeTruthy(); // no local product with this SKU: the SKU shows
    expect(within(row).getByText('New')).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Order confirmed.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')).toEqual({ method: 'POST', url: '/api/console/networks/n-ord/commerce/orders/ord_1/status', body: { status: 'confirmed' } });
  });

  it('in a thread, the order card shows lines, total and the customer’s note, and cancels', async () => {
    stub(); const changed = vi.fn();
    render(<MemoryRouter><OrderCard order={{ id: 'ord_1', status: 'received', catalogId: '6157', note: 'Deliver to Surabaya', items: ORDER.items, total: 562000, currency: 'IDR', itemCount: 6 }} onChanged={changed} /></MemoryRouter>);
    expect(screen.getByText('Order · 6 items')).toBeTruthy();
    expect(screen.getByText('4 × Rp 98.000')).toBeTruthy();
    expect(screen.getByText('“Deliver to Surabaya”')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    expect(calls.at(-1)!.body).toEqual({ status: 'cancelled' });
  });

  it('sends the checkout link from the order card with the default partner, and says why when the send rule refuses', async () => {
    stub(); const changed = vi.fn();
    const card = { id: 'ord_1', status: 'confirmed' as const, catalogId: '6157', note: null, items: ORDER.items, total: 562000, currency: 'IDR', itemCount: 6, checkout: null };
    render(<MemoryRouter><OrderCard order={card} onChanged={changed} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Send checkout link' }));
    expect(await screen.findByText(/opens the partner's checkout for Rp 562.000/)).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Send link' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(go.disabled).toBe(false)); // the default partner is picked once the list is in
    fireEvent.click(go);
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    const sent = calls.find((c) => c.url.endsWith('/checkout'))!;
    expect(sent.url).toBe('/api/console/networks/n-ord/commerce/orders/ord_1/checkout');
    expect((sent.body as { partnerId: string }).partnerId).toBe('cpt_1');
    cleanup(); vi.unstubAllGlobals(); stub({ code: 'window_closed', message: 'window_closed' });
    render(<MemoryRouter><OrderCard order={card} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Send checkout link' }));
    const go2 = await screen.findByRole('button', { name: 'Send link' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(go2.disabled).toBe(false));
    fireEvent.click(go2);
    expect(await screen.findByText('The 24-hour window is closed, so WhatsApp allows only a template now.')).toBeTruthy();
  });

  it('a paid order shows the partner’s result and offers nothing more', () => {
    stub();
    render(<MemoryRouter><OrderCard order={{ id: 'ord_1', status: 'paid', catalogId: '6157', note: null, items: ORDER.items, total: 562000, currency: 'IDR', itemCount: 6,
      checkout: { id: 'chk_1', orderId: 'ord_1', status: 'paid', partner: { id: 'cpt_1', name: 'Web shop' }, link: '', amount: 562000, currency: 'IDR', createdBy: 'Wulan', createdAt: '', updatedAt: '' } }} /></MemoryRouter>);
    expect(screen.getByText('Paid · Web shop')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send checkout link' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  });

  it('an admin adds a checkout partner and sees its secret once', async () => {
    role = 'admin'; stub();
    render(<MemoryRouter><Routes><Route path="*" element={<Orders />} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Checkout partners/ }));
    expect(await screen.findByText('Web shop')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add partner/ }));
    fireEvent.change(screen.getByLabelText('Partner name'), { target: { value: 'Marketplace' } });
    fireEvent.change(screen.getByLabelText('Checkout address'), { target: { value: 'https://market.example/buy/{checkoutId}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add partner' }));
    expect(await screen.findByText('cps_shown_once')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/checkout-partners'))!.body).toEqual({ name: 'Marketplace', checkoutUrlTemplate: 'https://market.example/buy/{checkoutId}' });
  });
});
