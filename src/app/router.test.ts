import { describe, expect, it } from 'vitest';
import { parseHash, routeToHash } from './router';

describe('hash router', () => {
  it('parses home', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });
  it('parses editor', () => {
    expect(parseHash('#/p/abc123')).toEqual({ name: 'editor', projectId: 'abc123' });
  });
  it('unknown → notFound', () => {
    expect(parseHash('#/zzz')).toEqual({ name: 'notFound' });
  });
  it('round-trips', () => {
    expect(parseHash(routeToHash({ name: 'editor', projectId: 'x y' }))).toEqual({
      name: 'editor',
      projectId: 'x y',
    });
  });
});
