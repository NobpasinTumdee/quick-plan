import { useEffect, useRef, useState } from 'react';
import { parseLength, parseNumber, type DisplayUnit } from '../../core/units/parse';
import { formatLength } from '../../core/units/format';
import styles from './controls.module.css';

export interface NumberFieldProps {
  label: string;
  /** value in mm (length) or plain number; null = mixed */
  value: number | null;
  onChange: (v: number) => void;
  /** live updates while scrubbing (wrapped in a transaction by the caller if desired) */
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  kind?: 'length' | 'angle' | 'number';
  unit?: DisplayUnit;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  title?: string;
  precision?: number;
}

/**
 * Figma-like numeric field: drag the label to scrub, type expressions with units (3m50, 1200*2),
 * shows the parsed value live ("= 3.50 m"); Enter/blur commits, Esc reverts.
 */
export function NumberField(p: NumberFieldProps) {
  const kind = p.kind ?? 'length';
  const unit = p.unit ?? 'm';
  const fmt = (v: number) =>
    kind === 'length' ? formatLength(v, unit, p.precision) : kind === 'angle' ? String(Math.round(v * 10) / 10) : String(Math.round(v * 1000) / 1000);
  const [text, setText] = useState(p.value === null ? '' : fmt(p.value));
  const [editing, setEditing] = useState(false);
  const scrub = useRef<{ x: number; v: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (!editing) setText(p.value === null ? '' : fmt(p.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.value, editing, unit]);

  const parse = (s: string) => (kind === 'length' ? parseLength(s, unit) : parseNumber(s));
  const parsed = editing && text.trim() ? parse(text) : null;
  const clamp = (v: number) => Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, v));

  const commit = () => {
    setEditing(false);
    if (!text.trim()) return;
    const r = parse(text);
    if (r.ok) {
      const v = clamp(kind === 'length' ? Math.round(r.mm) : r.mm);
      if (v !== p.value) p.onChange(v);
    }
  };

  const onLabelDown = (e: React.PointerEvent) => {
    if (p.disabled || p.value === null) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, v: p.value, moved: false };
  };
  const onLabelMove = (e: React.PointerEvent) => {
    const s = scrub.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved && Math.abs(dx) < 3) return;
    if (!s.moved) {
      s.moved = true;
      p.onScrubStart?.();
    }
    const step = p.step ?? (kind === 'length' ? 10 : 1);
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const v = clamp(Math.round((s.v + Math.round(dx / 2) * step * mult) / (step * mult)) * step * mult);
    p.onChange(kind === 'length' ? Math.round(v) : v);
  };
  const onLabelUp = () => {
    if (scrub.current?.moved) p.onScrubEnd?.();
    scrub.current = null;
  };

  return (
    <label className={styles.field} title={p.title}>
      <span
        className={styles.fieldLabel}
        onPointerDown={onLabelDown}
        onPointerMove={onLabelMove}
        onPointerUp={onLabelUp}
        style={{ cursor: p.disabled ? 'default' : 'ew-resize' }}
      >
        {p.label}
      </span>
      <span className={styles.fieldInputWrap}>
        <input
          className={styles.fieldInput}
          value={text}
          placeholder={p.value === null ? '—' : undefined}
          disabled={p.disabled}
          onFocus={(e) => {
            setEditing(true);
            e.currentTarget.select();
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setText(p.value === null ? '' : fmt(p.value));
              setEditing(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
          inputMode="decimal"
          spellCheck={false}
        />
        {p.suffix && !editing && <span className={styles.suffix}>{p.suffix}</span>}
        {parsed && (
          <span className={parsed.ok ? styles.preview : styles.previewErr}>
            {parsed.ok ? `= ${kind === 'length' ? formatLength(parsed.mm, unit, undefined, true) : fmt(parsed.mm)}` : '?'}
          </span>
        )}
      </span>
    </label>
  );
}
