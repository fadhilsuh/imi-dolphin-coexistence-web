// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { CodeBoxes } from './pages';

function Harness() { const [v, setV] = useState(''); return <><CodeBoxes value={v} onChange={setV} /><output data-testid="v">{v}</output></>; }

describe('sign-in code boxes', () => {
  it('keeps every digit when typed quickly, one box after another', () => {
    render(<Harness />);
    const boxes = screen.getAllByRole('textbox');
    '392843'.split('').forEach((d, i) => fireEvent.change(boxes[i], { target: { value: d } }));
    expect(screen.getByTestId('v').textContent).toBe('392843');
    cleanup();
  });
  it('fills all six from a paste, and Backspace on an empty box clears the one before', () => {
    render(<Harness />);
    const boxes = screen.getAllByRole('textbox');
    fireEvent.paste(boxes[0], { clipboardData: { getData: () => 'Code: 12 34 56' } });
    expect(screen.getByTestId('v').textContent).toBe('123456');
    fireEvent.change(boxes[5], { target: { value: '' } });
    fireEvent.keyDown(boxes[5], { key: 'Backspace' });
    expect(screen.getByTestId('v').textContent).toBe('1234');
    cleanup();
  });
});
