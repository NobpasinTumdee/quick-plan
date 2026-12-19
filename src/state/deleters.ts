import type { Id, Level } from '../core/model/types';
import { entityKinds, type EntityKind } from '../core/model/entities';
import { deleteWalls } from '../core/geometry/wallGraph';

type Deleter = (level: Level, ids: Id[]) => void;
const deleters = new Map<EntityKind, Deleter>();

export function registerDeleter(kind: EntityKind, d: Deleter): void {
  deleters.set(kind, d);
}

const removeFrom = <T extends { id: Id }>(arr: T[], ids: Id[]) => {
  const s = new Set(ids);
  for (let i = arr.length - 1; i >= 0; i--) if (s.has(arr[i].id)) arr.splice(i, 1);
};

registerDeleter('wall', (level, ids) => deleteWalls(level, ids));
registerDeleter('room', (level, ids) => removeFrom(level.rooms, ids));
registerDeleter('opening', (level, ids) => removeFrom(level.openings, ids));
registerDeleter('item', (level, ids) => {
  removeFrom(level.items, ids);
  // items hosted on removed items drop to the floor host-less
  for (const it of level.items) if (it.hostId && ids.includes(it.hostId)) it.hostId = undefined;
});
registerDeleter('mep', (level, ids) => {
  removeFrom(level.mep, ids);
  const s = new Set(ids);
  for (let i = level.wires.length - 1; i >= 0; i--) if (s.has(level.wires[i].from) || s.has(level.wires[i].to)) level.wires.splice(i, 1);
});
registerDeleter('annotation', (level, ids) => removeFrom(level.annotations, ids));
registerDeleter('struct', (level, ids) => removeFrom(level.structure, ids));
registerDeleter('stair', (level, ids) => removeFrom(level.stairs, ids));

export function deleteEntities(level: Level, ids: Id[]): void {
  const byKind = entityKinds(level, ids);
  // delete dependants first (openings before walls is irrelevant: walls remove their openings)
  const order: EntityKind[] = ['annotation', 'mep', 'item', 'opening', 'room', 'struct', 'stair', 'wall'];
  for (const k of order) {
    const list = byKind.get(k);
    if (list?.length) deleters.get(k)?.(level, list);
  }
}
