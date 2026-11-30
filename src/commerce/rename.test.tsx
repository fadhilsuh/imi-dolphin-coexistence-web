// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../auth/session', () => ({ useMe: () => ({ me: { account: { name: 'Wulan', email: 'wulan@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
vi.mock('../coex/common', async (orig) => ({ ...(await orig<typeof import('../coex/common')>()), useNet: () => ({ networkId: 'n-rename', role: 'admin', network: { name: 'Prima' } }) }));
const { CatalogView } = await import('./CatalogView');
const { useCommerce } = await import('./store');

afterEach(() => { cleanup(); });
const open = (id: string) => render(<MemoryRouter initialEntries={[`/n/n-rename/commerce/catalogs/${id}`]}><Routes><Route path="/n/:networkId/commerce/catalogs/:catalogId" element={<CatalogView />} /></Routes></MemoryRouter>);

/** Two catalogs from Meta in this network (the console starts empty). Resolves the first one's id. */
let accId = '';
const setup = async () => {
  if (accId) return accId;
  const { result } = renderHook(() => useCommerce('n-rename'));
  await act(async () => {
    accId = (await result.current.createCatalog({ name: 'Prima Accessories', currency: 'IDR', source: 'catalog_api', metaCatalogId: '4461476770605958', metaCatalogName: 'Prima Accessories Shop', items: [] })).id;
    await result.current.createCatalog({ name: 'Prima Parts', currency: 'IDR', source: 'catalog_api', metaCatalogId: '1758477821863976', metaCatalogName: 'Prima Parts', items: [] });
  });
  return accId;
};

describe('Rename a catalog', () => {
  it('renames it in 3Dolphins, and says the Meta catalog keeps its name', async () => {
    open(await setup());
    fireEvent.click(screen.getByRole('button', { name: 'Rename catalog' }));
    expect(screen.getByText('Only the name in 3Dolphins changes. On Meta it stays “Prima Accessories Shop”.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Catalog name'), { target: { value: '  Sales Clothing  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sales Clothing' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('refuses a name another catalog already has', async () => {
    open(await setup());
    fireEvent.click(screen.getByRole('button', { name: 'Rename catalog' }));
    fireEvent.change(screen.getByLabelText('Catalog name'), { target: { value: 'prima parts' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('A catalog with this name already exists.');
  });
});
