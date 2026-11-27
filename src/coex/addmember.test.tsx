// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { AddMember } from './Board';

afterEach(cleanup);

describe('Add member', () => {
  it('starts with what the WhatsApp Business app gets, before asking who to invite', () => {
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByText(/Step 1 of 2/)).toBeTruthy();
    for (const h of ['Before you invite', 'Available in 3Dolphins', "Changes in the owner's app", 'Stays in the app only', 'Good to know']) expect(screen.getByRole('heading', { name: h })).toBeTruthy();
    expect(screen.getByText(/2\.24\.17 or newer/)).toBeTruthy();
    expect(screen.queryByLabelText('Owner email')).toBeNull();
  });

  it('Continue shows the owner form, and Back returns without losing what was typed', () => {
    render(<AddMember networkId="n1" onClose={() => {}} onAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Step 2 of 2/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Rina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Before you invite' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((screen.getByLabelText('Owner name') as HTMLInputElement).value).toBe('Rina');
  });

  it('Cancel on the first step closes the dialog', () => {
    const onClose = vi.fn();
    render(<AddMember networkId="n1" onClose={onClose} onAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
