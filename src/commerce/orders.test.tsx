// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../auth/session', () => ({ useRefusal: () => () => false, useMe: () => ({ me: { account: { name: 'Wulan', email: 'w@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
vi.mock('../coex/common', async (orig) => ({ ...(await orig<typeof import('../coex/common')>()), useNet: () => ({ networkId: 'n-ord', role: 'manager', network: { name: 'Prima' } }) }));
const { Orders, OrderCard } = await import('./Orders');

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const ORDER = { id: 'ord_1', receivedAt: new Date().toISOString(), status: 'received', statusBy: null, statusAt: null, catalogId: '6157', itemCount: 6, total: 562000, currency: 'IDR',
  items: [{ sku: 'FLT-AIR-AV', quantity: 2, unitPrice: 85000, currency: 'IDR' }, { sku: 'SPK-IRD-K16', quantity: 4, unitPrice: 98000, currency: 'IDR' }],
  conversation: { id: 'cnv_1', customerLast4: '4321' }, number: { id: 'mem_1', name: 'Shop line', kind: 'channel' } };
const calls: { method: string; url: string; body: unknown }[] = [];
let status = 'received';
const stub = () => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  const method = init?.method || 'GET'; const body = init?.body ? JSON.parse(String(init.body)) : undefined; calls.push({ method, url, body });
  if (method === 'POST') { status = (body as { status: string }).status; return json(200, { ...ORDER, status }); }
  return json(200, { rows: [{ ...ORDER, status }], counts: { received: status === 'received' ? 1 : 0, confirmed: status === 'confirmed' ? 1 : 0, cancelled: status === 'cancelled' ? 1 : 0 } });
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; status = 'received'; });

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
});
