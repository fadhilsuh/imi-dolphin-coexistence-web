// The console's dropdown, in place of the browser's own <select> menu (which looks different on every system).
// A button opens a listbox drawn in a portal with fixed position, so a panel's or dialog's overflow never clips it.
// Keyboard: Enter, Space or the arrows open it; arrows and Home/End move; Enter or Space picks; Escape or Tab closes; typing a letter
// jumps to the next option starting with it. ARIA: button[aria-haspopup=listbox] + ul[role=listbox] + li[role=option].
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

export interface Option { value: string; label: string; meta?: React.ReactNode }

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  /** 'filter': a compact chip that names what it filters ("Holder: Any"); 'field': full width, like an input. */
  variant?: 'filter' | 'field';
  /** Filter variant: the name shown before the value. */
  label?: string;
  /** Field variant: shown, muted, while value is ''. */
  placeholder?: string;
  id?: string;
  'aria-label'?: string;
  disabled?: boolean;
  /** Replace the trigger's contents (for an icon-only trigger). */
  trigger?: React.ReactNode;
  className?: string;
  align?: 'start' | 'end';
}

export function Select({ value, onChange, options, variant = 'field', label, placeholder, id, disabled, trigger, className, align = 'start', ...rest }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null); const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);
  const isSet = value !== '' && !!selected;

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect(); if (!r) return;
    const h = Math.min(320, options.length * 36 + 12); const up = r.bottom + 6 + h > innerHeight && r.top - 6 - h > 0;
    const minWidth = Math.max(r.width, 180);
    const left = align === 'end' ? Math.max(8, r.right - minWidth) : Math.min(r.left, innerWidth - minWidth - 8);
    setPos({ top: up ? r.top - 6 - h : r.bottom + 6, left, minWidth, up });
  }, [options.length, align]);

  const show = (at?: number) => { if (disabled) return; const i = options.findIndex((o) => o.value === value); setActive(at ?? Math.max(0, i)); place(); setOpen(true); };
  const close = (focus = true) => { setOpen(false); if (focus) btn.current?.focus(); };
  const pick = (i: number) => { const o = options[i]; if (o) onChange(o.value); close(); };

  useLayoutEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [open, active]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !list.current?.contains(t)) close(false); };
    const move = (e: Event) => { if (!list.current?.contains(e.target as Node)) place(); };
    addEventListener('mousedown', down); addEventListener('resize', place); addEventListener('scroll', move, true);
    return () => { removeEventListener('mousedown', down); removeEventListener('resize', place); removeEventListener('scroll', move, true); };
  }, [open, place]);

  const key = (e: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(e.key === 'ArrowUp' ? options.length - 1 : undefined); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (/^\S$/.test(e.key)) {
      const k = e.key.toLowerCase(); const n = options.length;
      for (let s = 1; s <= n; s++) { const i = (active + s) % n; if (options[i].label.toLowerCase().startsWith(k)) { setActive(i); break; } }
    }
  };

  const content = trigger ?? (variant === 'filter'
    ? <>{label && <span className="sel-label">{label}</span>}<span className="sel-value">{isSet ? selected!.label : 'Any'}</span></>
    : <span className={`sel-value${selected && value !== '' ? '' : ' sel-placeholder'}`}>{selected && value !== '' ? selected.label : (placeholder ?? selected?.label ?? '')}</span>);

  return <>
    <button ref={btn} type="button" id={id} disabled={disabled} className={`sel sel-${variant}${isSet ? ' sel-set' : ''}${open ? ' sel-open' : ''}${trigger ? ' sel-custom' : ''} ${className ?? ''}`}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={variant === 'filter' && !trigger ? undefined : rest['aria-label']}
      onClick={() => (open ? close() : show())} onKeyDown={key}>
      {content}{!trigger && <Icon name="chevron" />}
    </button>
    {open && pos && createPortal(
      <ul ref={list} id={listId} role="listbox" tabIndex={-1} aria-label={rest['aria-label'] ?? label}
        aria-activedescendant={`${listId}-${active}`} className={`sel-menu${pos.up ? ' sel-menu-up' : ''}`}
        style={{ top: pos.top, left: pos.left, minWidth: pos.minWidth }} onKeyDown={key}>
        {options.map((o, i) => <li key={o.value} id={`${listId}-${i}`} data-i={i} role="option" aria-selected={o.value === value}
          className={`sel-opt${i === active ? ' sel-active' : ''}`} onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
          <span className="sel-check" aria-hidden="true">{o.value === value && <Icon name="tick" />}</span>
          <span className="sel-opt-label">{o.label}</span>{o.meta !== undefined && <span className="sel-meta">{o.meta}</span>}
        </li>)}
      </ul>, document.body)}
  </>;
}
