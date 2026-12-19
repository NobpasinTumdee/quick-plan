import type { ReactNode } from 'react';
import type { Level, Project, Vec2 } from '../core/model/types';
import type { EntityRef } from '../core/model/entities';
import type { PointerInfo } from './types';

export interface DragOp {
  move(e: PointerInfo): void;
  up(e: PointerInfo): void;
  cancel(): void;
  overlay?(): ReactNode;
  key?(e: KeyboardEvent): boolean;
}

export interface Handle {
  p: Vec2;
  shape: 'square' | 'circle';
  cursor: string;
  start: (e: PointerInfo) => DragOp;
}

type HandleProvider = (project: Project, level: Level, ent: EntityRef, single: boolean) => Handle[];
const providers: HandleProvider[] = [];
export function registerHandles(p: HandleProvider): void {
  providers.push(p);
}
export function handlesFor(project: Project, level: Level, ents: EntityRef[]): Handle[] {
  const out: Handle[] = [];
  for (const e of ents) for (const p of providers) out.push(...p(project, level, e, ents.length === 1));
  return out;
}
