import type { ReactNode } from 'react';
import styles from './controls.module.css';

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <label className={styles.selectField}>
      <span className={styles.fieldLabel}>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value as T)} disabled={disabled}>
        {value === null && <option value="">—</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={styles.selectField}>
      <span className={styles.fieldLabel}>{label}</span>
      <input
        type="text"
        defaultValue={value}
        key={value}
        onBlur={(e) => e.target.value !== value && onChange(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={!!checked}
        ref={(el) => {
          if (el) el.indeterminate = checked === null;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function Row({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
  return <div className={cols === 3 ? styles.row3 : styles.row}>{children}</div>;
}
