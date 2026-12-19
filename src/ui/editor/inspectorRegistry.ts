import type { ComponentType } from 'react';
import type { EntityKind } from '../../core/model/entities';
import type { Id } from '../../core/model/types';

export type InspectorPanel = ComponentType<{ ids: Id[] }>;
const panels = new Map<EntityKind, InspectorPanel>();
export function registerInspector(kind: EntityKind, c: InspectorPanel): void {
  panels.set(kind, c);
}
export function inspectorFor(kind: EntityKind): InspectorPanel | undefined {
  return panels.get(kind);
}

/** Common value across a list (null = mixed). */
export function common<T, V>(list: T[], get: (t: T) => V): V | null {
  if (!list.length) return null;
  const v = get(list[0]);
  for (let i = 1; i < list.length; i++) if (get(list[i]) !== v) return null;
  return v;
}
