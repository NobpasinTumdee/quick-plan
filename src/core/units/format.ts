import type { DisplayUnit } from './parse';
import { UNIT_TO_MM } from './parse';

export function formatLength(mm: number, unit: DisplayUnit, precision?: number, withUnit = false): string {
  const p = precision ?? (unit === 'm' ? 2 : unit === 'cm' ? 1 : 0);
  const v = mm / UNIT_TO_MM[unit];
  let s = v.toFixed(p);
  if (s === '-0' || /^-0\.0*$/.test(s)) s = s.slice(1);
  return withUnit ? `${s} ${unit}` : s;
}

/** Dimension text: drafting convention — m with 2 decimals, or mm integers. */
export function formatDim(mm: number, unit: DisplayUnit, precision?: number): string {
  return formatLength(mm, unit, precision);
}

export function formatArea(mm2: number, decimals = 2): string {
  return (mm2 / 1e6).toFixed(decimals);
}

/** Level value e.g. +2.60 / ±0.00 / -0.05 (metres). */
export function formatLevel(mm: number): string {
  const v = Math.round(mm) / 1000;
  if (Math.abs(v) < 0.0005) return '±0.00';
  return (v > 0 ? '+' : '-') + Math.abs(v).toFixed(2);
}

export function formatAngle(deg: number, precision = 1): string {
  let d = ((deg % 360) + 360) % 360;
  if (Math.abs(d - 360) < 1e-9) d = 0;
  return `${Number(d.toFixed(precision))}°`;
}
