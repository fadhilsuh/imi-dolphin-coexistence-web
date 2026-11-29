// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AccessDialog } from './Conversations';

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

/** fetch double: the access request answers `access`, the config request the reasons. Records the access requests. */
function stubFetch(access: () => Promise<Response>) {
  const calls: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
    if (url.endsWith('/access')) { calls.push(JSON.parse(String(init.body))); return access(); }
    return reply(200, { accessReasons: ['Customer complaint', 'Quality check'] });
  }));
  return calls;
}
const dialog = (onOpened = vi.fn()) => render(<MemoryRouter><AccessDialog networkId="n1" network="Prima" conversationId="c1" onClose={() => {}} onOpened={onOpened} /></MemoryRouter>);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Open a conversation', () => {
  it('opens at once, with no dialog, when the network does not ask for a reason', async () => {
    const calls = stubFetch(() => reply(200, { accessId: 1, endsAt: '2026-11-27T12:00:00Z' }));
    const onOpened = vi.fn(); dialog(onOpened);
    await waitFor(() => expect(onOpened).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([{}]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for a reason and a note when the network requires them', async () => {
    const calls = stubFetch(() => reply(400, { error: { code: 'reason_required', message: 'Choose a reason.' } }));
    const onOpened = vi.fn(); dialog(onOpened);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByLabelText('Reason')).toBeTruthy();
    expect(screen.getByLabelText('Note')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(calls).toEqual([{}]);
    expect(onOpened).not.toHaveBeenCalled();
  });

  it('says so when message content is off for the network', async () => {
    stubFetch(() => reply(403, { error: { code: 'content_off', message: 'x' } }));
    dialog();
    expect((await screen.findByRole('alert')).textContent).toBe('Message content is not available for Prima.');
  });
});
