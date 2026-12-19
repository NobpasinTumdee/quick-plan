import type { Annotation, Id, Item, Level, MepPoint, Opening, Room, Stair, StructElement, Wall, WallNode } from './types';

export type EntityRef =
  | { kind: 'wall'; obj: Wall }
  | { kind: 'node'; obj: WallNode }
  | { kind: 'opening'; obj: Opening }
  | { kind: 'room'; obj: Room }
  | { kind: 'item'; obj: Item }
  | { kind: 'mep'; obj: MepPoint }
  | { kind: 'annotation'; obj: Annotation }
  | { kind: 'struct'; obj: StructElement }
  | { kind: 'stair'; obj: Stair };

export type EntityKind = EntityRef['kind'];

export function findEntity(level: Level, id: Id): EntityRef | null {
  const w = level.walls.find((x) => x.id === id);
  if (w) return { kind: 'wall', obj: w };
  const o = level.openings.find((x) => x.id === id);
  if (o) return { kind: 'opening', obj: o };
  const it = level.items.find((x) => x.id === id);
  if (it) return { kind: 'item', obj: it };
  const m = level.mep.find((x) => x.id === id);
  if (m) return { kind: 'mep', obj: m };
  const a = level.annotations.find((x) => x.id === id);
  if (a) return { kind: 'annotation', obj: a };
  const r = level.rooms.find((x) => x.id === id);
  if (r) return { kind: 'room', obj: r };
  const s = level.structure.find((x) => x.id === id);
  if (s) return { kind: 'struct', obj: s };
  const st = level.stairs.find((x) => x.id === id);
  if (st) return { kind: 'stair', obj: st };
  const n = level.nodes.find((x) => x.id === id);
  if (n) return { kind: 'node', obj: n };
  return null;
}

export function entityKinds(level: Level, ids: Id[]): Map<EntityKind, Id[]> {
  const m = new Map<EntityKind, Id[]>();
  for (const id of ids) {
    const e = findEntity(level, id);
    if (!e) continue;
    const arr = m.get(e.kind) ?? [];
    arr.push(id);
    m.set(e.kind, arr);
  }
  return m;
}
