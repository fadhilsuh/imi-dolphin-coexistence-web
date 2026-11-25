// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { Select } from './Select';

afterEach(cleanup);
Element.prototype.scrollIntoView = () => {};
const OPTS = [{ value: '', label: 'Any holder' }, { value: 'owner', label: 'Owner' }, { value: 'agent', label: 'Agent' }];
function Harness() { const [v, setV] = useState(''); return <><Select variant="filter" label="Holder" value={v} onChange={setV} options={OPTS} /><output data-testid="v">{v}</output></>; }

describe('Select', () => {
  it('shows the filter name and "Any" until a value is picked', () => {
    render(<Harness />);
    expect(screen.getByRole('button').textContent).toBe('HolderAny');
  });
  it('opens with the keyboard, moves with the arrows and picks with Enter', () => {
    render(<Harness />);
    const b = screen.getByRole('button');
    fireEvent.keyDown(b, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.keyDown(b, { key: 'ArrowDown' });
    fireEvent.keyDown(b, { key: 'Enter' });
    expect(screen.getByTestId('v').textContent).toBe('owner');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(b.textContent).toBe('HolderOwner');
  });
  it('picks with a click, and Escape closes without changing the value', () => {
    render(<Harness />);
    const b = screen.getByRole('button');
    fireEvent.click(b); fireEvent.click(screen.getByRole('option', { name: 'Agent' }));
    expect(screen.getByTestId('v').textContent).toBe('agent');
    fireEvent.click(b); fireEvent.keyDown(b, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByTestId('v').textContent).toBe('agent');
  });
});
