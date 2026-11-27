// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { useLive } from './live';

class FakeSource {
  static CONNECTING = 0; static OPEN = 1; static CLOSED = 2;
  static last: FakeSource | null = null;
  readyState = 1; onerror: (() => void) | null = null; listeners = new Map<string, ((e: MessageEvent) => void)[]>();
  constructor(public url: string) { FakeSource.last = this; }
  addEventListener(t: string, fn: (e: MessageEvent) => void) { this.listeners.set(t, [...(this.listeners.get(t) || []), fn]); }
  emit(t: string, data: unknown = {}) { for (const fn of this.listeners.get(t) || []) fn(new MessageEvent(t, { data: JSON.stringify(data) })); }
  close() { this.readyState = 2; }
}

const Probe = ({ onChange }: { onChange: (id: string | null) => void }) => { useLive('net_1', onChange); return null; };

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('EventSource', FakeSource); FakeSource.last = null; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useLive', () => {
  it("opens the network's stream and reports changed conversations, a burst as one call each", () => {
    const seen = vi.fn(); render(<Probe onChange={seen} />);
    const es = FakeSource.last!;
    expect(es.url).toBe('/api/console/networks/net_1/live');
    act(() => { es.emit('ready'); es.emit('change', { conversationId: 'cnv_a' }); es.emit('change', { conversationId: 'cnv_a' }); es.emit('change', { conversationId: 'cnv_b' }); });
    expect(seen).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(300); });
    expect(seen.mock.calls).toEqual([['cnv_a'], ['cnv_b']]);
  });

  it('after a reconnect it asks for a full refresh, to catch up on the gap', () => {
    const seen = vi.fn(); render(<Probe onChange={seen} />);
    const es = FakeSource.last!;
    act(() => { es.emit('ready'); vi.advanceTimersByTime(300); });
    expect(seen).not.toHaveBeenCalled();
    act(() => { es.emit('ready'); vi.advanceTimersByTime(300); });
    expect(seen.mock.calls).toEqual([[null]]);
  });

  it('polls every 15 s when the stream is refused or stays silent', () => {
    const seen = vi.fn(); render(<Probe onChange={seen} />);
    const es = FakeSource.last!;
    act(() => { es.readyState = FakeSource.CLOSED; es.onerror!(); vi.advanceTimersByTime(15300); });
    expect(seen.mock.calls).toEqual([[null]]);
    cleanup(); seen.mockClear();
    render(<Probe onChange={seen} />); // a proxy that buffers: the stream opens but no ping ever arrives
    act(() => { vi.advanceTimersByTime(45000 + 15300); });
    expect(FakeSource.last!.readyState).toBe(FakeSource.CLOSED);
    expect(seen.mock.calls).toEqual([[null]]);
  });

  it('closes the stream when the page goes away', () => {
    const { unmount } = render(<Probe onChange={() => {}} />);
    const es = FakeSource.last!; unmount();
    expect(es.readyState).toBe(FakeSource.CLOSED);
  });
});
