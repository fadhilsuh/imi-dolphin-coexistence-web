// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { AddMember } from './Board';
import { __resetForTests, actions, load } from '../apinum/store';

beforeEach(() => { localStorage.clear(); __resetForTests(); });
afterEach(cleanup);

describe('Add member', () => {
  it('asks first how the number connects, when the network allows both types', () => {
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByText(/Step 1 of 3 · How the number connects/)).toBeTruthy();
    expect((screen.getByRole('radio', { name: /WhatsApp Business app/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('radio', { name: /WhatsApp Business API/ })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Catalog and product messages' })).toBeTruthy();
  });

  it('Business app: what the app gets, then the owner form; Back keeps what was typed', () => {
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Step 2 of 3/)).toBeTruthy();
    for (const h of ['Before you invite', 'Available in 3Dolphins', "Changes in the owner's app", 'Stays in the app only', 'Good to know']) expect(screen.getByRole('heading', { name: h })).toBeTruthy();
    expect(screen.getByText(/2\.24\.17 or newer/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Step 3 of 3/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Rina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Before you invite' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((screen.getByLabelText('Owner name') as HTMLInputElement).value).toBe('Rina');
  });

  it('Business API: adds an invited API number (concept, in this browser)', () => {
    const onAddedApi = vi.fn();
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} onAddedApi={onAddedApi} />);
    fireEvent.click(screen.getByRole('radio', { name: /WhatsApp Business API/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Available in 3Dolphins' })).toBeTruthy();
    expect(screen.getByText(/Catalogs, product and catalog messages/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Budi' } });
    fireEvent.change(screen.getByLabelText('Owner email'), { target: { value: 'budi@toko.example' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Toko Budi' } });
    fireEvent.click(screen.getByLabelText('On WhatsApp or WhatsApp Business today'));
    expect(screen.getByText(/must delete the WhatsApp account on the phone/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add and invite' }));
    const m = load('n1').members[0];
    expect([m.ownerName, m.displayName, m.numberSource, m.state]).toEqual(['Budi', 'Toko Budi', 'from_app', 'invited']);
    expect(onAddedApi).toHaveBeenCalledWith('Budi', m.id);
  });

  it('skips the choice when the network allows only the Business app', () => {
    actions('n1', 'Wulan').setAllowed('api', false);
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByText(/Step 1 of 2 · What the member's WhatsApp gets/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /WhatsApp Business API/ })).toBeNull();
  });

  it('Cancel on the first step closes the dialog', () => {
    const onClose = vi.fn();
    render(<AddMember networkId="n1" onClose={onClose} onAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('WhatsApp Business API number (concept store)', () => {
  it('goes invited → registering → name in review → connected, and only then takes a catalog', () => {
    const a = actions('n2', 'Wulan');
    const m = a.add({ ownerName: 'Sari', ownerEmail: 'sari@x.example', branch: '', phone: '', displayName: 'Toko Sari', numberSource: 'new' });
    expect(() => a.linkCatalog(m.id, 'cat_1')).toThrow(/Connect the number/);
    expect(() => a.setPin(m.id, '123456')).toThrow(/not waiting for its PIN/);
    a.ownerSignedUp(m.id, '+62 812 1111 2222');
    let s = load('n2').members[0];
    expect([s.state, s.phone, !!s.wabaId, !!s.phoneNumberId, s.tier]).toEqual(['registering', '+6281211112222', true, true, 'TIER_250']);
    expect(() => a.setPin(m.id, '12345')).toThrow(/6 digits/);
    a.setPin(m.id, '123456');
    a.linkCatalog(m.id, 'cat_1');
    a.reviewName(m.id, true); a.verifyBusiness(m.id);
    s = load('n2').members[0];
    expect([s.state, s.pinSet, s.catalogId, s.tier]).toEqual(['connected', true, 'cat_1', 'TIER_1K']);
    expect(s.history[0].text).toMatch(/Business verified/);
  });

  it('refuses a bad email, a short display name, a duplicate number and turning both types off', () => {
    const a = actions('n3', 'Wulan'); const base = { ownerName: 'A', ownerEmail: 'a@x.example', branch: '', phone: '+62 811', displayName: 'Toko A', numberSource: 'new' as const };
    expect(() => a.add({ ...base, ownerEmail: 'nope' })).toThrow(/valid email/);
    expect(() => a.add({ ...base, displayName: 'ab' })).toThrow(/display name/);
    a.add(base); expect(() => a.add(base)).toThrow(/already in the network/);
    a.setAllowed('coexistence', false); expect(() => a.setAllowed('api', false)).toThrow(/at least one/);
  });
});
