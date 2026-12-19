import { useEffect, useState } from 'react';

export type Route = { name: 'home' } | { name: 'editor'; projectId: string } | { name: 'notFound' };

/** Pure: parse a location hash into a route. */
export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '') || '/';
  if (h === '/' || h === '') return { name: 'home' };
  const m = /^\/p\/([^/?#]+)\/?$/.exec(h);
  if (m) return { name: 'editor', projectId: decodeURIComponent(m[1]) };
  return { name: 'notFound' };
}

export function routeToHash(r: Route): string {
  if (r.name === 'editor') return `#/p/${encodeURIComponent(r.projectId)}`;
  return '#/';
}

export function navigate(r: Route): void {
  window.location.hash = routeToHash(r);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
