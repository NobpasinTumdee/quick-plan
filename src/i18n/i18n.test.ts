import { describe, expect, it } from 'vitest';
import { th } from './th';
import { en } from './en';
import { translate } from './index';

describe('i18n', () => {
  it('th and en have identical keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(th).sort());
  });
  it('no empty strings', () => {
    for (const [k, v] of Object.entries(th)) expect(v, k).not.toBe('');
    for (const [k, v] of Object.entries(en)) expect(v, k).not.toBe('');
  });
  it('substitutes params', () => {
    expect(translate('en', 'home.updated', { date: '1/1' })).toBe('Last edited 1/1');
  });
  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of Object.keys(th) as (keyof typeof th)[]) expect(ph(en[k]), k).toBe(ph(th[k]));
  });
});
