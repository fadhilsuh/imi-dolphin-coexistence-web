// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

vi.mock('../auth/session', () => ({ useMe: () => ({ me: { account: { name: 'Wulan', email: 'wulan@example.test' } } }), displayName: (m: { account: { name: string } }) => m.account.name }));
const { InstagramSection } = await import('./InstagramSection');

afterEach(() => { cleanup(); localStorage.clear(); });
const show = (admin = true, toast = vi.fn()) => { render(<MemoryRouter><InstagramSection networkId="n-ig" admin={admin} toast={toast} /></MemoryRouter>); return toast; };

describe('Settings → Instagram (concept)', () => {
  it('shows the connected account, what it is used for and its catalog', () => {
    show();
    expect(screen.getByText('@prima.otomotif')).toBeTruthy();
    expect(screen.getByText(/Business account · 18.4K followers/)).toBeTruthy();
    expect((screen.getByLabelText('Answer DMs in Conversations') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Send products from this account') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Uses the .+ catalog/)).toBeTruthy();
  });

  it('a manager sees it but cannot change or disconnect it', () => {
    show(false);
    expect((screen.getByLabelText('Answer DMs in Conversations') as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });

  it('turning product messages off is saved and confirmed', async () => {
    const toast = show();
    fireEvent.click(screen.getByLabelText('Send products from this account'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Products can no longer be sent from Instagram.'));
    expect((screen.getByLabelText('Send products from this account') as HTMLInputElement).checked).toBe(false);
  });

  it('disconnect, then connect again through Instagram Login', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' }).at(-1)!);
    expect(await screen.findByText('Connect an Instagram account', {}, { timeout: 3000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Instagram' }));
    expect(screen.getByText('instagram_business_manage_messages')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Instagram' }));
    expect(await screen.findByText('@prima.otomotif', {}, { timeout: 3000 })).toBeTruthy();
  });
});
