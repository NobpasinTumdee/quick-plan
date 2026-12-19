import { describe, expect, it } from 'vitest';
import { parseLength, parseNumber } from './parse';
import { formatArea, formatLength, formatLevel, formatAngle } from './format';
import { evaluateNumberExpr } from './expr';

const mm = (s: string, u: 'mm' | 'cm' | 'm' = 'mm') => {
  const r = parseLength(s, u);
  if (!r.ok) throw new Error(r.error);
  return r.mm;
};

describe('parseLength', () => {
  it('bare numbers in display unit', () => {
    expect(mm('3500', 'mm')).toBe(3500);
    expect(mm('350', 'cm')).toBe(3500);
    expect(mm('3.5', 'm')).toBe(3500);
  });
  it('bare large number in m mode is mm', () => {
    expect(mm('3500', 'm')).toBe(3500);
    expect(mm('99', 'm')).toBe(99000);
  });
  it('explicit units', () => {
    expect(mm('3.5m')).toBe(3500);
    expect(mm('350cm')).toBe(3500);
    expect(mm('3500mm')).toBe(3500);
    expect(mm('3.5 m')).toBe(3500);
    expect(mm('3.5M')).toBe(3500);
  });
  it('compound 3m50', () => {
    expect(mm('3m50')).toBe(3500);
    expect(mm('3m5')).toBe(3500);
    expect(mm('2m05')).toBe(2050);
    expect(mm('3m50cm', 'mm')).toBe(3500); // 3m + 50cm
  });
  it('expressions', () => {
    expect(mm('3000+150')).toBe(3150);
    expect(mm('1200*2')).toBe(2400);
    expect(mm('4000/3')).toBeCloseTo(1333.333, 2);
    expect(mm('3000+150', 'm')).toBe(3150);
    expect(mm('1200*2', 'm')).toBe(2400);
    expect(mm('3m+150')).toBe(3150);
    expect(mm('(1+2)*1000')).toBe(3000);
    expect(mm('-200')).toBe(-200);
    expect(mm('3.5+0.15', 'm')).toBeCloseTo(3650, 6);
    expect(mm('2*1.5m')).toBe(3000);
    expect(mm('3m/2')).toBe(1500);
  });
  it('rejects garbage and eval tricks', () => {
    expect(parseLength('', 'mm').ok).toBe(false);
    expect(parseLength('abc', 'mm').ok).toBe(false);
    expect(parseLength('alert(1)', 'mm').ok).toBe(false);
    expect(parseLength('3m*2m', 'mm').ok).toBe(false);
    expect(parseLength('5/0', 'mm').ok).toBe(false);
    expect(parseLength('3+', 'mm').ok).toBe(false);
    expect(parseLength('(3', 'mm').ok).toBe(false);
  });
  it('parseNumber', () => {
    const r = parseNumber('45+45');
    expect(r.ok && r.mm).toBe(90);
  });
});

describe('format', () => {
  it('formats lengths', () => {
    expect(formatLength(3500, 'm')).toBe('3.50');
    expect(formatLength(3500, 'cm')).toBe('350.0');
    expect(formatLength(3500, 'mm')).toBe('3500');
    expect(formatLength(3500, 'm', 2, true)).toBe('3.50 m');
    expect(formatLength(-0.1, 'm')).toBe('0.00');
  });
  it('formats area/level/angle', () => {
    expect(formatArea(12_000_000)).toBe('12.00');
    expect(formatLevel(0)).toBe('±0.00');
    expect(formatLevel(2600)).toBe('+2.60');
    expect(formatLevel(-50)).toBe('-0.05');
    expect(formatAngle(-90)).toBe('270°');
  });
});

describe('evaluateNumberExpr', () => {
  it('supports vars and functions', () => {
    expect(evaluateNumberExpr('w-40', { w: 1000 })).toBe(960);
    expect(evaluateNumberExpr('h/2', { h: 800 })).toBe(400);
    expect(evaluateNumberExpr('max(w, 100) * 2', { w: 50 })).toBe(200);
    expect(() => evaluateNumberExpr('constructor', {})).toThrow();
  });
});
