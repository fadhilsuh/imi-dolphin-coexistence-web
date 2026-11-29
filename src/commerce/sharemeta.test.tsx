// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ChatCatalogBlock, ShareFromMeta } from './ShareFromMeta';

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const p = (sku: string, title: string, price: string) => ({ sku, title, price, priceText: `Rp${price}`, currency: 'IDR', availability: 'in stock', category: 'Clothing', imageUrl: '' });
const CATALOG = { catalog: { id: '61590001', name: 'Sales Clothing' }, rows: [p('TS-01', 'Kaos Polos Hitam', '79000'), p('TS-02', 'Kemeja Flanel', '159000'), p('TS-03', 'Hoodie Abu', '249000')] };
const calls: { url: string; method: string; body: unknown }[] = [];
const stub = (catalog: unknown, send: () => Promise<Response> = () => json(200, { holder: 'agent' })) => vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
  calls.push({ url, method: init?.method || 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
  if (url.endsWith('/catalog')) return json(200, catalog);
  if (url.endsWith('/products')) return send();
  return json(404, {});
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); calls.length = 0; });
const open = (onSent = vi.fn()) => { render(<MemoryRouter><ShareFromMeta networkId="n1" conversationId="cv1" contact="Fadhil" business="Movon Shop" windowOpen onClose={() => {}} onSent={onSent} /></MemoryRouter>); return onSent; };

describe('Share products in a Business API chat (Meta’s connected catalog, sent for real)', () => {
  it('lists the catalog Meta has connected, and sends one product', async () => {
    stub(CATALOG);
    const onSent = open();
    expect(await screen.findByText('Sales Clothing')).toBeTruthy();
    expect(screen.queryByText(/Prima Parts/)).toBeNull();
    fireEvent.click(screen.getByLabelText('Kemeja Flanel'));
    fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    const sent = calls.find((c) => c.method === 'POST')!;
    expect(sent.url).toBe('/api/console/networks/n1/conversations/cv1/products');
    expect(sent.body).toMatchObject({ kind: 'single', skus: ['TS-02'], header: '', body: '' });
  });

  it('multi-product needs a header and a message before it can be sent', async () => {
    stub(CATALOG);
    open();
    await screen.findByText('Sales Clothing');
    fireEvent.click(screen.getByRole('radio', { name: 'Multi-product' }));
    fireEvent.click(screen.getByLabelText('Kaos Polos Hitam')); fireEvent.click(screen.getByLabelText('Hoodie Abu'));
    const sendBtn = screen.getByRole('button', { name: 'Send on WhatsApp' }) as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Header'), { target: { value: 'Koleksi baru' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Ini pilihan untuk Anda' } });
    expect(sendBtn.disabled).toBe(false);
  });

  it('says so when no catalog is connected, and shows WhatsApp’s refusal', async () => {
    stub({ catalog: null, rows: [] });
    open();
    expect(await screen.findByText('No catalog is connected to this number’s WhatsApp account.')).toBeTruthy();
    cleanup(); vi.unstubAllGlobals();
    stub(CATALOG, () => json(502, { error: { code: 'meta_refused', message: 'meta_refused', reason: '(#131009) Parameter value is not valid' } }));
    open();
    await screen.findByText('Sales Clothing');
    fireEvent.click(screen.getByLabelText('Hoodie Abu'));
    fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Not sent. WhatsApp refused it: (#131009) Parameter value is not valid.');
  });

  it('catalog: the thumbnail can be unticked, so Meta chooses', async () => {
    stub(CATALOG);
    const onSent = open();
    await screen.findByText('Sales Clothing');
    fireEvent.click(screen.getByRole('radio', { name: 'Catalog' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Lihat katalog kami' } });
    const thumb = screen.getByLabelText('Hoodie Abu') as HTMLInputElement;
    fireEvent.click(thumb); expect(thumb.checked).toBe(true);
    fireEvent.click(thumb); expect(thumb.checked).toBe(false);
    expect(screen.getByText('No thumbnail: Meta uses the first product')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ kind: 'catalog', skus: [], body: 'Lihat katalog kami' });
  });

  it('the side panel names the connected catalog', async () => {
    stub(CATALOG);
    render(<MemoryRouter><ChatCatalogBlock networkId="n1" conversationId="cv1" onShare={() => {}} /></MemoryRouter>);
    expect(await screen.findByText('Sales Clothing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share products' })).toBeTruthy();
  });
});
