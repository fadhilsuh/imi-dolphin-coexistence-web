// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { __resetForTests, actions, load, replyState, type ReplyInput } from './store';

beforeEach(() => { localStorage.clear(); __resetForTests(); });

const input = { name: 'Shop line', branch: '', phone: '+62 812 1111 2222', displayName: 'Toko Prima' };

describe('Business API channel (concept)', () => {
  it('connects in Settings: registering → name in review → connected; the first one is the default for commerce', () => {
    const a = actions('n1', 'Wulan');
    const c = a.connect(input);
    expect([c.state, c.isDefault, c.phone, c.tier]).toEqual(['registering', true, '+6281211112222', 'TIER_250']);
    expect(() => a.linkCatalog(c.id, 'cat_1')).toThrow(/Register the number/);
    a.registered(c.id);
    expect(load('n1').channels[0].state).toBe('name_review');
    expect(load('n1').conversations).toHaveLength(3);
    a.reviewName(c.id, true); a.linkCatalog(c.id, 'cat_1'); a.verifyBusiness(c.id);
    expect(load('n1').channels[0]).toMatchObject({ state: 'connected', catalogId: 'cat_1', tier: 'TIER_1K' });
    const d = a.connect({ ...input, name: 'Branch Bekasi', phone: '+62 813 0000 0000' });
    expect(d.isDefault).toBe(false);
    a.disconnect(c.id);
    expect(load('n1').channels.find((x) => x.id === d.id)!.isDefault).toBe(true);
  });

  it('refuses a missing name, a short display name, a short number and a number already connected', () => {
    const a = actions('n2', 'Wulan');
    expect(() => a.connect({ ...input, name: '' })).toThrow(/Name the channel/);
    expect(() => a.connect({ ...input, displayName: 'ab' })).toThrow(/display name/);
    expect(() => a.connect({ ...input, phone: '123' })).toThrow(/number/);
    a.connect(input); expect(() => a.connect(input)).toThrow(/already connected/);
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
  it('the example chats follow it: reply holds, another agent blocks, a closed window takes a template, a product needs a catalog', () => {
    const a = actions('n3', 'Wulan'); const c = a.connect(input); a.registered(c.id);
    const [open, held, old] = load('n3').conversations;
    a.reply(open.id, 'Yes, it is.', 'Wulan');
    const after = load('n3').conversations[0];
    expect([after.holderName, after.waitingSince, after.messages.at(-1)!.source]).toEqual(['Wulan', null, 'console']);
    expect(() => a.reply(held.id, 'Hi', 'Wulan')).toThrow(/Budi is replying/);
    expect(() => a.reply(old.id, 'Hi', 'Wulan')).toThrow(/only a template/);
    a.sendTemplate(old.id, 'Your order is ready to pick up', 'Wulan');
    expect(() => a.sendProduct(open.id, 'Baju Anak', 'Wulan')).toThrow(/Connect a catalog/);
    a.linkCatalog(c.id, 'cat_1'); a.sendProduct(open.id, 'Baju Anak', 'Wulan');
    expect(load('n3').conversations[0].messages.at(-1)!.kind).toBe('product');
    a.restrict(c.id, true);
    expect(() => a.reply(open.id, 'Hi', 'Wulan')).toThrow(/cannot send/);
  });
});
