// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SessionProvider, useMe } from './session';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const ME = { account: { id: 'acc_1', email: 'a@example.com', name: 'Ana' }, networks: [], businesses: [] };
const reply = (status: number, body: string) => Promise.resolve(new Response(body, { status }));
const Name = () => <p>{useMe().me.account.name}</p>;
const mount = () => render(<MemoryRouter><SessionProvider><Name /></SessionProvider></MemoryRouter>);

describe('SessionProvider', () => {
  it('shows a retry, not a blank page, when the service does not answer', async () => {
    const fetch = vi.fn(() => reply(404, 'Not Found'));
    vi.stubGlobal('fetch', fetch);
    mount();
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not load/);
    fetch.mockImplementation(() => reply(200, JSON.stringify(ME)));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ana')).toBeTruthy();
  });
});
