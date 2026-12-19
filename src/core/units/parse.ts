import { evaluateLengthExpr, ExprError } from './expr';

export type DisplayUnit = 'mm' | 'cm' | 'm';

export const UNIT_TO_MM: Record<DisplayUnit, number> = { mm: 1, cm: 10, m: 1000 };

/**
 * A bare number is interpreted in the display unit — except that, when the display unit is metres,
 * a bare value ≥ 100 is taken as millimetres (nobody draws a 100 m bedroom wall; "3500" means 3.50 m).
 * The input always shows the parsed value live so the interpretation is visible.
 */
export function resolveBareNumber(v: number, unit: DisplayUnit): number {
  if (unit === 'm' && Math.abs(v) >= 100) return v;
  return v * UNIT_TO_MM[unit];
}

export type ParseResult = { ok: true; mm: number } | { ok: false; error: string };

/** Parse a typed length (with units and arithmetic) into millimetres (not rounded). */
export function parseLength(input: string, unit: DisplayUnit): ParseResult {
  try {
    const mm = evaluateLengthExpr(input, (v) => resolveBareNumber(v, unit));
    return { ok: true, mm };
  } catch (e) {
    return { ok: false, error: e instanceof ExprError ? e.message : 'invalid' };
  }
}

/** Parse a plain number expression (angles, percentages). */
export function parseNumber(input: string): ParseResult {
  try {
    const mm = evaluateLengthExpr(input, (v) => v);
    return { ok: true, mm };
  } catch (e) {
    return { ok: false, error: e instanceof ExprError ? e.message : 'invalid' };
  }
}

export function roundMm(v: number): number {
  return Math.round(v);
}
