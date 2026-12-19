import type { Patch } from 'immer';

export interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
  /** selection to restore after undo/redo (optional) */
  time: number;
}

export const HISTORY_LIMIT = 200;

export function mergeEntries(a: HistoryEntry, b: { patches: Patch[]; inverse: Patch[] }): HistoryEntry {
  return { ...a, patches: [...a.patches, ...b.patches], inverse: [...b.inverse, ...a.inverse] };
}

export function pushBounded<T>(arr: T[], item: T, limit = HISTORY_LIMIT): T[] {
  const next = [...arr, item];
  return next.length > limit ? next.slice(next.length - limit) : next;
}
