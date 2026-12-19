/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Thai text correctly. */
export const BOM = '\uFEFF';

export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return BOM + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Encode as bytes (UTF-8, BOM included). */
export function csvBytes(csv: string): Uint8Array {
  return new TextEncoder().encode(csv);
}
