import type { ReactNode } from 'react';
import type { Id, Level, Vec2 } from '../core/model/types';

export interface GuideLine {
  a: Vec2;
  b: Vec2;
}

type GuideProvider = (base: Level, ids: Id[], delta: Vec2, tol: number) => { delta: Vec2; guides: GuideLine[] } | null;
type AltProvider = (level: Level, ids: Id[]) => ReactNode;

let guideProvider: GuideProvider = () => null;
let altProvider: AltProvider = () => null;

/** Smart alignment guides while dragging (implemented for furniture in the furniture module). */
export function smartGuides(base: Level, ids: Id[], delta: Vec2, tol: number) {
  return guideProvider(base, ids, delta, tol);
}
export function altDistances(level: Level, ids: Id[]): ReactNode {
  return altProvider(level, ids);
}
export function setGuideProviders(g: GuideProvider, a: AltProvider): void {
  guideProvider = g;
  altProvider = a;
}
