import type { Id, Item, Lang2, Level, MepKind, MepPoint, Opening, Project, Room, RoomType, Vec2 } from '../model/types';
import { resolveRooms, type ResolvedRoom } from '../geometry/rooms';
import { openingGeoms, type OpeningGeom } from '../geometry/openings';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { pointInRings, areaWithHoles, minRectSides } from '../geometry/polygon';
import { getCatalogDef } from '../../catalog';
import { fromAngle } from '../geometry/vec';

export type Severity = 'error' | 'warning' | 'info';

export interface LintIssue {
  /** stable key for "ignore": ruleId:entityIds */
  key: string;
  ruleId: string;
  severity: Severity;
  levelId: Id;
  entityIds: Id[];
  message: Lang2;
  reference?: Lang2;
  /** model point to zoom to */
  at?: Vec2;
}

export const HABITABLE: RoomType[] = ['bedroom', 'master-bedroom', 'kids-bedroom', 'living', 'dining', 'study'];
export const BEDROOMS: RoomType[] = ['bedroom', 'master-bedroom', 'kids-bedroom'];
export const BATHS: RoomType[] = ['bathroom', 'wc'];

export const isOutlet = (k: MepKind) => k.startsWith('outlet') || k === 'tv' || k === 'lan';
export const isSwitch = (k: MepKind) => k.startsWith('switch') || k === 'dimmer';
export const isWallMep = (k: MepKind) => !['light-ceiling', 'downlight', 'cove-light', 'ceiling-fan', 'exhaust-fan', 'smoke', 'wifi', 'cctv', 'floor-drain', 'waste'].includes(k);

/** Per-level derived data shared by rules and checklists (computed once per lint run). */
export class LevelCtx {
  readonly rooms: ResolvedRoom[];
  readonly openings: Map<Id, OpeningGeom>;
  private roomOfCache = new Map<string, ResolvedRoom | undefined>();
  constructor(
    readonly project: Project,
    readonly level: Level,
  ) {
    this.rooms = resolveRooms(level).filter((r) => r.rings);
    this.openings = openingGeoms(level);
  }
  wallGeo() {
    return wallGeometryOf(this.level);
  }
  /** smallest room containing p */
  roomAt(p: Vec2): ResolvedRoom | undefined {
    const k = `${Math.round(p.x)},${Math.round(p.y)}`;
    if (this.roomOfCache.has(k)) return this.roomOfCache.get(k);
    const r = this.rooms.filter((x) => pointInRings(p, x.rings!)).sort((a, b) => a.area - b.area)[0];
    this.roomOfCache.set(k, r);
    return r;
  }
  itemsIn(room: Room): Item[] {
    return this.level.items.filter((it) => !it.hidden && this.roomAt({ x: it.x, y: it.y })?.room.id === room.id);
  }
  /** wall MEP sit on the wall face: probe a point 60 mm in front of the plate */
  mepProbe(m: MepPoint): Vec2 {
    if (!isWallMep(m.kind)) return m;
    const f = fromAngle(m.rotation + 90, 60);
    return { x: m.x + f.x, y: m.y + f.y };
  }
  mepIn(room: Room): MepPoint[] {
    return this.level.mep.filter((m) => this.roomAt(this.mepProbe(m))?.room.id === room.id);
  }
  /** openings on the boundary of a room (probe on both sides of the wall) */
  openingsOf(room: Room): { o: Opening; g: OpeningGeom; exterior: boolean }[] {
    const out: { o: Opening; g: OpeningGeom; exterior: boolean }[] = [];
    for (const g of this.openings.values()) {
      const off = g.wall.half + 60;
      const a = this.roomAt(g.P((g.t0 + g.t1) / 2, off));
      const b = this.roomAt(g.P((g.t0 + g.t1) / 2, -off));
      if (a?.room.id !== room.id && b?.room.id !== room.id) continue;
      const wall = this.level.walls.find((w) => w.id === g.wall.id);
      out.push({ o: g.o, g, exterior: (!a || !b) && wall?.kind === 'exterior' });
    }
    return out;
  }
  resolved(room: Room): ResolvedRoom | undefined {
    return this.rooms.find((r) => r.room.id === room.id);
  }
  areaM2(room: Room): number {
    const r = this.resolved(room);
    return r?.rings ? areaWithHoles(r.rings) / 1e6 : 0;
  }
  shortSide(room: Room): number {
    const r = this.resolved(room);
    return r?.rings ? minRectSides(r.rings[0]).short : 0;
  }
  catalog(it: Item) {
    return getCatalogDef(it.catalogId, this.project);
  }
}

export const L2 = (th: string, en: string): Lang2 => ({ th, en });
export const fmtM = (mm: number) => (mm / 1000).toFixed(2);
