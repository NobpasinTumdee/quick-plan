import type { Id, Level, Vec2 } from '../core/model/types';
import { findEntity, type EntityKind } from '../core/model/entities';

/**
 * Translate entities by `delta` relative to their state in `base` (the level at drag start), so a continuous drag
 * is idempotent per frame. Each entity kind registers how it moves.
 */
type Mover = (level: Level, base: Level, id: Id, delta: Vec2) => void;
const movers = new Map<EntityKind, Mover>();

export function registerMover(kind: EntityKind, m: Mover): void {
  movers.set(kind, m);
}

const R = Math.round;

registerMover('wall', (level, base, id, delta) => {
  const bw = base.walls.find((w) => w.id === id);
  if (!bw) return;
  for (const nid of [bw.a, bw.b]) {
    const bn = base.nodes.find((n) => n.id === nid);
    const n = level.nodes.find((x) => x.id === nid);
    if (bn && n) {
      n.x = R(bn.x + delta.x);
      n.y = R(bn.y + delta.y);
    }
  }
});

registerMover('node', (level, base, id, delta) => {
  const bn = base.nodes.find((n) => n.id === id);
  const n = level.nodes.find((x) => x.id === id);
  if (bn && n) {
    n.x = R(bn.x + delta.x);
    n.y = R(bn.y + delta.y);
  }
});

export function translateEntities(level: Level, base: Level, ids: Id[], delta: Vec2): void {
  for (const id of ids) {
    const e = findEntity(base, id);
    if (!e) continue;
    movers.get(e.kind)?.(level, base, id, delta);
  }
}

export function canMove(level: Level, id: Id): boolean {
  const e = findEntity(level, id);
  return !!e && movers.has(e.kind) && !(e.obj as { locked?: boolean }).locked;
}
