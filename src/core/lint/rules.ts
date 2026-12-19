import type { Id, Item, Lang2, Level, Vec2 } from '../model/types';
import { BATHS, BEDROOMS, HABITABLE, L2, LevelCtx, fmtM, isOutlet, isSwitch, type LintIssue, type Severity } from './context';
import { itemCollisions } from '../geometry/items';
import { itemFootprint, itemTransform } from '../scene/solids';
import { intersection, areaWithHoles, rectPoly, pointInPolygon } from '../geometry/polygon';
import { resolveAnchor } from '../annotation/anchors';
import { dist } from '../geometry/vec';
import { isFloorMep } from '../scene/buildScene';

export interface RuleCtx {
  lc: LevelCtx;
  threshold: (fallback: number) => number;
}

export interface LintRule {
  id: string;
  severity: Severity;
  group: 'law' | 'usability' | 'drawing' | 'optional';
  defaultEnabled: boolean;
  /** default threshold (mm, m², %, …) shown and editable in Settings */
  threshold?: number;
  label: Lang2;
  reference?: Lang2;
  check: (c: RuleCtx) => Omit<LintIssue, 'key' | 'ruleId' | 'severity' | 'levelId' | 'reference'>[];
}

const REF55_20 = L2('กฎกระทรวง ฉบับที่ 55 ข้อ 20', 'Ministerial Regulation No. 55, clause 20');
const REF55_22 = L2('กฎกระทรวง ฉบับที่ 55 ข้อ 22', 'Ministerial Regulation No. 55, clause 22');
const REF39_13 = L2('กฎกระทรวง ฉบับที่ 39 ข้อ 13–14', 'Ministerial Regulation No. 39, clauses 13–14');
const REF39_9 = L2('กฎกระทรวง ฉบับที่ 39 ข้อ 9', 'Ministerial Regulation No. 39, clause 9');
export const REF55_23 = L2('กฎกระทรวง ฉบับที่ 55 ข้อ 23', 'Ministerial Regulation No. 55, clause 23');

const rooms = (c: RuleCtx) => c.lc.level.rooms;

/** Clearance zone of an item side, in world coordinates. */
export function clearanceZone(it: Item, side: 'front' | 'back' | 'left' | 'right', depth: number, headSkip = 0): Vec2[] {
  const T = itemTransform(it);
  const hw = it.w / 2,
    hd = it.d / 2;
  let r: [number, number, number, number];
  if (side === 'front') r = [-hw, hd, hw, hd + depth];
  else if (side === 'back') r = [-hw, -hd - depth, hw, -hd];
  else if (side === 'left') r = [-hw - depth, -hd + headSkip, -hw, hd];
  else r = [hw, -hd + headSkip, hw + depth, hd];
  return rectPoly(r[0], r[1], r[2], r[3]).map(T.p2);
}

function overlapArea(a: Vec2[], b: Vec2[]): number {
  try {
    return intersection([[a]], [[b]]).reduce((s, p) => s + areaWithHoles(p), 0);
  } catch {
    return 0;
  }
}

/** Obstacles for walking zones: walls and furniture standing on the floor (below 1.2 m). */
function obstacles(level: Level, lc: LevelCtx, exclude: Set<Id>, skipSeating: boolean): { id: Id; poly: Vec2[] }[] {
  const out: { id: Id; poly: Vec2[] }[] = [];
  for (const g of lc.wallGeo().walls.values()) out.push({ id: g.id, poly: g.polygon });
  for (const it of level.items) {
    if (it.hidden || exclude.has(it.id) || it.z > 1200) continue;
    const def = lc.catalog(it);
    if (def?.noCollide || def?.mount === 'host') continue;
    if (skipSeating && def?.category === 'seating') continue;
    out.push({ id: it.id, poly: itemFootprint(it) });
  }
  return out;
}

function clearanceIssues(c: RuleCtx, ruleId: string): ReturnType<LintRule['check']> {
  const lc = c.lc;
  const out: ReturnType<LintRule['check']> = [];
  for (const it of lc.level.items) {
    if (it.hidden) continue;
    const def = lc.catalog(it);
    for (const cl of def?.clearances ?? []) {
      if (cl.rule !== ruleId || cl.depth <= 0) continue;
      if (cl.when && !cl.when.values.includes((it.params[cl.when.key] ?? def?.params?.find((p) => p.key === cl.when!.key)?.default) as never)) continue;
      const depth = c.threshold(cl.depth);
      const zone = clearanceZone(it, cl.side, depth, ruleId === 'USE-BED-WALKWAY' && (cl.side === 'left' || cl.side === 'right') ? 500 : 0);
      const za = Math.abs(zone.reduce((s, p, i) => s + p.x * zone[(i + 1) % zone.length].y - zone[(i + 1) % zone.length].x * p.y, 0) / 2);
      const ex = new Set<Id>([it.id, ...lc.level.items.filter((x) => x.hostId === it.id).map((x) => x.id)]);
      const hit = obstacles(lc.level, lc, ex, ruleId === 'USE-CHAIR-BACK').find((o) => overlapArea(zone, o.poly) > za * 0.02);
      if (hit)
        out.push({
          entityIds: [it.id, hit.id],
          message: L2(`พื้นที่ใช้งาน${sideTh(cl.side)} ${it.tag ?? def?.name.th ?? ''} น้อยกว่า ${fmtM(depth)} ม.`, `Clearance at the ${cl.side} of ${it.tag ?? def?.name.en ?? ''} is less than ${fmtM(depth)} m`),
          at: { x: it.x, y: it.y },
        });
    }
  }
  return out;
}
const sideTh = (s: string) => (s === 'front' ? 'ด้านหน้า' : s === 'back' ? 'ด้านหลัง' : s === 'left' ? 'ด้านซ้าย' : 'ด้านขวา');

function clearanceRule(id: string, th: string, en: string, depth: number): LintRule {
  return { id, severity: 'warning', group: 'usability', defaultEnabled: true, threshold: depth, label: L2(th, en), check: (c) => clearanceIssues(c, id) };
}

/** Door / window / opening serving a room, plus whether the room is on its swing side. */
function doorsOf(lc: LevelCtx, roomId: Id) {
  const room = lc.level.rooms.find((r) => r.id === roomId)!;
  return lc.openingsOf(room).filter((x) => x.o.category === 'door');
}

export const RULES: LintRule[] = [
  {
    id: 'LAW-BED-AREA',
    severity: 'error',
    group: 'law',
    defaultEnabled: true,
    threshold: 2500,
    label: L2('ห้องนอนต้องมีพื้นที่ ≥ 8 ตร.ม. และด้านแคบ ≥ 2.50 ม.', 'Bedroom ≥ 8 m² with shortest side ≥ 2.50 m'),
    reference: REF55_20,
    check: (c) =>
      rooms(c)
        .filter((r) => BEDROOMS.includes(r.roomType))
        .flatMap((r) => {
          const a = c.lc.areaM2(r);
          const s = c.lc.shortSide(r);
          const minSide = c.threshold(2500);
          if (a === 0 || (a >= 8 && s >= minSide - 0.5)) return [];
          return [
            {
              entityIds: [r.id],
              message: L2(`${r.name}: พื้นที่ ${a.toFixed(2)} ตร.ม. ด้านแคบ ${fmtM(s)} ม. (ต้อง ≥ 8 ตร.ม. และ ≥ ${fmtM(minSide)} ม.)`, `${r.name}: ${a.toFixed(2)} m², shortest side ${fmtM(s)} m (needs ≥ 8 m² and ≥ ${fmtM(minSide)} m)`),
              at: c.lc.resolved(r)?.center,
            },
          ];
        }),
  },
  {
    id: 'LAW-HEIGHT',
    severity: 'error',
    group: 'law',
    defaultEnabled: true,
    threshold: 2600,
    label: L2('ความสูงพื้นถึงพื้นห้องพักอาศัย ≥ 2.60 ม.', 'Floor-to-floor height of habitable rooms ≥ 2.60 m'),
    reference: REF55_22,
    check: (c) => {
      const min = c.threshold(2600);
      const hab = rooms(c).filter((r) => HABITABLE.includes(r.roomType));
      if (!hab.length || c.lc.level.height >= min) return [];
      return [{ entityIds: hab.map((r) => r.id), message: L2(`ความสูงชั้น ${fmtM(c.lc.level.height)} ม. ต่ำกว่า ${fmtM(min)} ม.`, `Storey height ${fmtM(c.lc.level.height)} m is below ${fmtM(min)} m`) }];
    },
  },
  {
    id: 'LAW-VENT',
    severity: 'error',
    group: 'law',
    defaultEnabled: true,
    threshold: 10,
    label: L2('ช่องเปิดสู่ภายนอก ≥ 10% ของพื้นที่ห้อง (หรือมีระบบระบายอากาศ)', 'Openings to the outside ≥ 10% of room area (or mechanical ventilation)'),
    reference: REF39_13,
    check: (c) =>
      rooms(c)
        .filter((r) => HABITABLE.includes(r.roomType) && !r.mechanicalVentilation)
        .flatMap((r) => {
          const a = c.lc.areaM2(r);
          if (a === 0) return [];
          const open = c.lc.openingsOf(r).filter((x) => x.exterior).reduce((s, x) => s + (x.o.width * x.o.height) / 1e6, 0);
          const pct = (open / a) * 100;
          const min = c.threshold(10);
          if (pct >= min) return [];
          return [{ entityIds: [r.id], message: L2(`${r.name}: ช่องเปิดสู่ภายนอก ${pct.toFixed(1)}% (ต้อง ≥ ${min}%)`, `${r.name}: openings to the outside ${pct.toFixed(1)}% (needs ≥ ${min}%)`), at: c.lc.resolved(r)?.center }];
        }),
  },
  {
    id: 'LAW-BATH',
    severity: 'error',
    group: 'law',
    defaultEnabled: true,
    label: L2('ห้องน้ำ: ขนาด ความสูง การระบายอากาศ ความลาดพื้น', 'Bathroom size, height, ventilation, floor slope'),
    reference: REF39_9,
    check: (c) =>
      rooms(c)
        .filter((r) => BATHS.includes(r.roomType))
        .flatMap((r) => {
          const lc = c.lc;
          const a = lc.areaM2(r);
          if (a === 0) return [];
          const probs: Lang2[] = [];
          const minA = r.roomType === 'wc' ? 0.9 : 1.5;
          if (a < minA) probs.push(L2(`พื้นที่ ${a.toFixed(2)} < ${minA} ตร.ม.`, `area ${a.toFixed(2)} < ${minA} m²`));
          if (r.roomType === 'wc' && lc.shortSide(r) < 899.5) probs.push(L2('ความกว้างภายใน < 0.90 ม.', 'internal width < 0.90 m'));
          if (r.ceiling.height < 2000) probs.push(L2('ความสูงภายใน < 2.00 ม.', 'internal height < 2.00 m'));
          const vent = lc.openingsOf(r).filter((x) => x.exterior).reduce((s, x) => s + (x.o.width * x.o.height) / 1e6, 0);
          const fan = lc.mepIn(r).some((m) => m.kind === 'exhaust-fan');
          if (vent / a < 0.1 && !fan && !r.mechanicalVentilation) probs.push(L2('ช่องระบายอากาศ < 10% และไม่มีพัดลมดูดอากาศ', 'ventilation < 10% and no exhaust fan'));
          if (r.floorSlope !== undefined && r.floorSlope < 0.01) probs.push(L2('พื้นลาดเอียงน้อยกว่า 1:100', 'floor slope less than 1:100'));
          if (!probs.length) return [];
          return [{ entityIds: [r.id], message: L2(`${r.name}: ${probs.map((p) => p.th).join(', ')}`, `${r.name}: ${probs.map((p) => p.en).join(', ')}`), at: lc.resolved(r)?.center }];
        }),
  },
  clearanceRule('USE-BED-WALKWAY', 'ทางเดินรอบเตียง ≥ 0.60 ม.', 'Walkway around the bed ≥ 0.60 m', 600),
  clearanceRule('USE-WARDROBE-FRONT', 'พื้นที่หน้าตู้ (บานเปิด 0.90 / บานเลื่อน 0.60 ม.)', 'Space in front of wardrobes (hinged 0.90 / sliding 0.60 m)', 900),
  clearanceRule('USE-CHAIR-BACK', 'พื้นที่หลังเก้าอี้ ≥ 0.75 ม.', 'Space behind chairs ≥ 0.75 m', 750),
  clearanceRule('USE-KITCHEN-AISLE', 'ทางเดินในครัว ≥ 0.90 ม.', 'Kitchen aisle ≥ 0.90 m', 900),
  clearanceRule('USE-APPLIANCE-FRONT', 'พื้นที่หน้าเครื่องใช้ไฟฟ้า ≥ 0.90 ม.', 'Space in front of appliances ≥ 0.90 m', 900),
  clearanceRule('USE-SOFA-TABLE', 'ระยะโซฟาถึงโต๊ะกลาง ≥ 0.45 ม.', 'Sofa to coffee table ≥ 0.45 m', 450),
  clearanceRule('BATH-WC-FRONT', 'พื้นที่หน้าชักโครก ≥ 0.60 ม.', 'Space in front of the WC ≥ 0.60 m', 600),
  clearanceRule('BATH-WC-SIDE', 'ระยะข้างชักโครก ≥ 0.20 ม.', 'Space beside the WC ≥ 0.20 m', 200),
  clearanceRule('BATH-BASIN-FRONT', 'พื้นที่หน้าอ่างล้างหน้า ≥ 0.60 ม.', 'Space in front of basins ≥ 0.60 m', 600),
  {
    id: 'USE-COLLISION',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('เฟอร์นิเจอร์ชนกันหรือทะลุผนัง', 'Furniture collides or goes into a wall'),
    check: (c) =>
      itemCollisions(c.lc.level, (it) => !!c.lc.catalog(it)?.noCollide).map((col) => {
        const a = c.lc.level.items.find((i) => i.id === col.a);
        const wall = !c.lc.level.items.some((i) => i.id === col.b);
        return {
          entityIds: [col.a, col.b],
          message: wall ? L2(`${a?.tag ?? ''} ทะลุผนัง`, `${a?.tag ?? ''} goes into a wall`) : L2('เฟอร์นิเจอร์ชนกัน', 'Furniture overlaps'),
          at: a ? { x: a.x, y: a.y } : undefined,
        };
      }),
  },
  {
    id: 'USE-OUTSIDE-ROOM',
    severity: 'info',
    group: 'drawing',
    defaultEnabled: true,
    label: L2('วัตถุอยู่นอกห้อง', 'Object outside any room'),
    check: (c) =>
      c.lc.rooms.length === 0
        ? []
        : c.lc.level.items
            .filter((it) => !it.hidden && c.lc.catalog(it)?.category !== 'outdoor' && !c.lc.roomAt({ x: it.x, y: it.y }))
            .map((it) => ({ entityIds: [it.id], message: L2(`${it.tag ?? ''} อยู่นอกห้อง`, `${it.tag ?? ''} is outside any room`), at: { x: it.x, y: it.y } })),
  },
  {
    id: 'USE-DOOR-WIDTH',
    severity: 'info',
    group: 'usability',
    defaultEnabled: true,
    threshold: 800,
    label: L2('ประตูห้องนอน ≥ 0.80 ม. / ห้องน้ำ ≥ 0.70 ม.', 'Bedroom door ≥ 0.80 m / bathroom door ≥ 0.70 m'),
    check: (c) =>
      rooms(c).flatMap((r) => {
        const min = BEDROOMS.includes(r.roomType) ? c.threshold(800) : BATHS.includes(r.roomType) ? 700 : 0;
        if (!min) return [];
        const doors = doorsOf(c.lc, r.id);
        // a bedroom door that leads into a bathroom only needs the bathroom width
        const minFor = (d: (typeof doors)[number]) => {
          if (!BEDROOMS.includes(r.roomType)) return min;
          const off = d.g.wall.half + 60;
          const mid = (d.g.t0 + d.g.t1) / 2;
          const other = [c.lc.roomAt(d.g.P(mid, off)), c.lc.roomAt(d.g.P(mid, -off))].find((x) => x && x.room.id !== r.id);
          return other && BATHS.includes(other.room.roomType) ? 700 : min;
        };
        return doors
          .filter((d) => d.o.width < minFor(d))
          .map((d) => ({ entityIds: [d.o.id], message: L2(`ประตู ${d.o.tag} กว้าง ${fmtM(d.o.width)} ม. (แนะนำ ≥ ${fmtM(minFor(d))} ม.)`, `Door ${d.o.tag} is ${fmtM(d.o.width)} m wide (≥ ${fmtM(min)} m recommended)`), at: d.g.center }));
      }),
  },
  {
    id: 'USE-DOOR-SWING',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('วงเปิดประตูไม่ชนเฟอร์นิเจอร์/สวิตช์', 'Door swing does not hit furniture or switches'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      for (const g of c.lc.openings.values()) {
        if (g.o.category !== 'door' || !/swing|pivot/.test(g.o.type)) continue;
        const side = g.o.opensTo === 'right' ? -1 : 1;
        const leaves = /double/.test(g.o.type) ? 2 : 1;
        const W = (g.t1 - g.t0) / leaves;
        const polys: Vec2[][] = [];
        for (let k = 0; k < leaves; k++) {
          const atStart = leaves === 2 ? k === 0 : g.o.hinge !== 'end';
          const ht = atStart ? g.t0 : g.t1;
          const dir = atStart ? 1 : -1;
          const pts: Vec2[] = [g.P(ht, side * g.wall.half)];
          for (let i = 0; i <= 8; i++) {
            const ang = (i / 8) * (Math.PI / 2);
            pts.push(g.P(ht + dir * W * Math.cos(ang), side * (g.wall.half + W * Math.sin(ang))));
          }
          polys.push(pts);
        }
        for (const it of c.lc.level.items) {
          const def = c.lc.catalog(it);
          if (it.hidden || def?.noCollide || def?.mount === 'host' || it.z > 2000) continue;
          if (polys.some((p) => overlapArea(p, itemFootprint(it)) > 2500)) out.push({ entityIds: [g.o.id, it.id], message: L2(`วงเปิดประตู ${g.o.tag} ชน ${it.tag ?? def?.name.th ?? ''}`, `Door ${g.o.tag} swing hits ${it.tag ?? def?.name.en ?? ''}`), at: g.center });
        }
        for (const m of c.lc.level.mep) {
          if (!isSwitch(m.kind)) continue;
          if (polys.some((p) => pointInPolygon(c.lc.mepProbe(m), p))) out.push({ entityIds: [g.o.id, m.id], message: L2(`สวิตช์อยู่หลังบานประตู ${g.o.tag}`, `A switch sits behind door ${g.o.tag}`), at: m });
        }
      }
      return out;
    },
  },
  {
    id: 'USE-WINDOW-BLOCKED',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('หน้าต่างถูกเฟอร์นิเจอร์สูงบัง', 'Window blocked by tall furniture'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      for (const g of c.lc.openings.values()) {
        if (g.o.category !== 'window') continue;
        for (const side of [1, -1]) {
          const zone = [g.P(g.t0, side * g.wall.half), g.P(g.t1, side * g.wall.half), g.P(g.t1, side * (g.wall.half + 250)), g.P(g.t0, side * (g.wall.half + 250))];
          for (const it of c.lc.level.items) {
            const def = c.lc.catalog(it);
            if (it.hidden || def?.noCollide || def?.category === 'window-dressing') continue;
            if (it.z + it.h <= g.o.sill + 50 || it.z >= g.o.sill + g.o.height) continue;
            if (overlapArea(zone, itemFootprint(it)) > 1000) out.push({ entityIds: [g.o.id, it.id], message: L2(`หน้าต่าง ${g.o.tag} ถูก ${it.tag ?? def?.name.th ?? ''} บัง`, `Window ${g.o.tag} is blocked by ${it.tag ?? def?.name.en ?? ''}`), at: g.center });
          }
        }
      }
      return out;
    },
  },
  {
    id: 'USE-OUTLET-BLOCKED',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('เต้ารับถูกเฟอร์นิเจอร์บัง', 'Outlet blocked by furniture'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      for (const m of c.lc.level.mep) {
        if (!isOutlet(m.kind) && !isSwitch(m.kind)) continue;
        const probe = c.lc.mepProbe(m);
        for (const it of c.lc.level.items) {
          const def = c.lc.catalog(it);
          if (it.hidden || def?.noCollide || def?.category === 'window-dressing') continue;
          if (m.z < it.z || m.z > it.z + it.h) continue;
          if (pointInPolygon(probe, itemFootprint(it))) out.push({ entityIds: [m.id, it.id], message: L2(`จุดไฟฟ้าที่ ${fmtM(m.z)} ม. ถูก ${it.tag ?? def?.name.th ?? ''} บัง`, `Electrical point at ${fmtM(m.z)} m is blocked by ${it.tag ?? def?.name.en ?? ''}`), at: m });
        }
      }
      return out;
    },
  },
  {
    id: 'USE-SWITCH-DOOR',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    threshold: 600,
    label: L2('มีสวิตช์ข้างประตู', 'Switch beside the door'),
    check: (c) =>
      rooms(c)
        .filter((r) => HABITABLE.includes(r.roomType) || BATHS.includes(r.roomType))
        .flatMap((r) => {
          const doors = doorsOf(c.lc, r.id);
          if (!doors.length) return [];
          const sw = c.lc.mepIn(r).filter((m) => isSwitch(m.kind));
          const near = doors.some((d) => sw.some((s) => Math.min(dist(s, d.g.P(d.g.t0, 0)), dist(s, d.g.P(d.g.t1, 0))) <= c.threshold(600) + d.g.wall.half));
          return near ? [] : [{ entityIds: [r.id], message: L2(`${r.name}: ไม่มีสวิตช์ข้างประตู`, `${r.name}: no switch beside the door`), at: doors[0].g.center }];
        }),
  },
  {
    id: 'USE-BEDSIDE-OUTLET',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('มีเต้ารับข้างเตียงทั้งสองข้าง', 'Bedside outlets on both sides'),
    check: (c) =>
      rooms(c)
        .filter((r) => BEDROOMS.includes(r.roomType))
        .flatMap((r) => c.lc.itemsIn(r).filter((it) => it.catalogId === 'bed' && !bedsideOutlets(c.lc, it).ok).map((it) => ({ entityIds: [it.id], message: L2(`${it.tag ?? 'เตียง'}: ไม่มีเต้ารับข้างเตียงครบสองข้าง`, `${it.tag ?? 'Bed'}: missing bedside outlets on both sides`), at: { x: it.x, y: it.y } }))),
  },
  {
    id: 'USE-BTU',
    severity: 'warning',
    group: 'usability',
    defaultEnabled: true,
    label: L2('BTU แอร์ไม่น้อยกว่าค่าประมาณ', 'AC BTU at least the estimate'),
    check: (c) =>
      rooms(c).flatMap((r) => {
        const units = c.lc.mepIn(r).filter((m) => m.kind === 'ac-indoor');
        if (!units.length) return [];
        const have = units.reduce((s, m) => s + Number(m.params.btu ?? 0), 0);
        const need = btuEstimate(c.lc.project.settings.btuPerSqm, c.lc.areaM2(r), r.sunExposure === 'afternoon' || !!r.topFloor);
        return have >= need ? [] : [{ entityIds: [r.id, ...units.map((u) => u.id)], message: L2(`${r.name}: แอร์ ${have} BTU < ค่าประมาณ ${need} BTU`, `${r.name}: AC ${have} BTU < estimate ${need} BTU`), at: units[0] }];
      }),
  },
  {
    id: 'DRAW-OPENING',
    severity: 'error',
    group: 'drawing',
    defaultEnabled: true,
    label: L2('ช่องเปิดซ้อนกันหรือเกินปลายผนัง', 'Openings overlap or run past the wall end'),
    check: (c) =>
      [...c.lc.openings.values()]
        .filter((g) => g.issue)
        .map((g) => ({ entityIds: [g.o.id], message: g.issue === 'overlap' ? L2(`${g.o.tag} ซ้อนกับช่องเปิดอื่น`, `${g.o.tag} overlaps another opening`) : L2(`${g.o.tag} เกินปลายผนัง`, `${g.o.tag} runs past the wall end`), at: g.center })),
  },
  {
    id: 'DRAW-ORPHAN-DIM',
    severity: 'warning',
    group: 'drawing',
    defaultEnabled: true,
    label: L2('เส้นบอกขนาดหลุดจากวัตถุ', 'Orphaned dimension'),
    check: (c) =>
      c.lc.level.annotations
        .filter((a) => (a.kind === 'dim-linear' && (resolveAnchor(c.lc.level, a.a) === null || resolveAnchor(c.lc.level, a.b) === null)) || (a.kind === 'dim-chain' && a.anchors.some((x) => resolveAnchor(c.lc.level, x) === null)))
        .map((a) => ({ entityIds: [a.id], message: L2('เส้นบอกขนาดอ้างอิงวัตถุที่ถูกลบ', 'Dimension refers to a deleted object') })),
  },
  {
    id: 'USE-BEAM-BED',
    severity: 'info',
    group: 'usability',
    defaultEnabled: true,
    label: L2('ไม่มีคานพาดเหนือหัวเตียง', 'No beam above the bed head'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      const beams = c.lc.level.structure.filter((s) => s.kind === 'beam' && s.b);
      for (const it of c.lc.level.items.filter((i) => i.catalogId === 'bed')) {
        const T = itemTransform(it);
        const zone = rectPoly(-it.w / 2, -it.d / 2, it.w / 2, -it.d / 2 + 600).map(T.p2);
        for (const b of beams) {
          const a = b.a,
            e = b.b!;
          const n = { x: -(e.y - a.y), y: e.x - a.x };
          const L = Math.hypot(n.x, n.y) || 1;
          const off = { x: (n.x / L) * (b.w / 2), y: (n.y / L) * (b.w / 2) };
          const poly = [{ x: a.x + off.x, y: a.y + off.y }, { x: e.x + off.x, y: e.y + off.y }, { x: e.x - off.x, y: e.y - off.y }, { x: a.x - off.x, y: a.y - off.y }];
          if (overlapArea(zone, poly) > 1000) out.push({ entityIds: [it.id, b.id], message: L2('มีคานพาดเหนือหัวเตียง', 'A beam runs above the bed head'), at: { x: it.x, y: it.y } });
        }
      }
      return out;
    },
  },
  {
    id: 'LAW-STAIR',
    severity: 'error',
    group: 'law',
    defaultEnabled: true,
    threshold: 800,
    label: L2('บันได: กว้าง ≥ 0.80 ม. ลูกตั้ง ≤ 20 ซม. ลูกนอน ≥ 22 ซม. ช่วงสูงเกิน 3 ม. ต้องมีชานพัก', 'Stair: width ≥ 0.80 m, riser ≤ 200, tread ≥ 220, landing every 3 m of rise'),
    reference: REF55_23,
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      const lvls = c.lc.project.levels;
      const above = lvls[lvls.findIndex((l) => l.id === c.lc.level.id) + 1];
      for (const st of c.lc.level.stairs) {
        const riser = st.rise / Math.max(1, st.riserCount);
        const probs: Lang2[] = [];
        const minW = c.threshold(800);
        if (st.width < minW) probs.push(L2(`กว้าง ${fmtM(st.width)} < ${fmtM(minW)} ม.`, `width ${fmtM(st.width)} < ${fmtM(minW)} m`));
        if (riser > 200 + 0.5) probs.push(L2(`ลูกตั้ง ${Math.round(riser)} > 200 มม.`, `riser ${Math.round(riser)} > 200 mm`));
        if (st.tread < 220) probs.push(L2(`ลูกนอน ${st.tread} < 220 มม.`, `tread ${st.tread} < 220 mm`));
        if (st.kind === 'straight' && st.rise > 3000) probs.push(L2('ช่วงสูงเกิน 3.00 ม. โดยไม่มีชานพัก', 'rises more than 3.00 m without a landing'));
        if (st.kind !== 'straight') {
          const f1 = st.firstFlight * riser,
            f2 = (st.riserCount - st.firstFlight) * riser;
          if (Math.max(f1, f2) > 3000) probs.push(L2('ช่วงบันไดสูงเกิน 3.00 ม. โดยไม่มีชานพัก', 'a flight rises more than 3.00 m without a landing'));
        }
        const head = c.lc.level.height - (above?.slabThickness ?? 0);
        if (above && head < 1900) probs.push(L2(`ระยะศีรษะ ${fmtM(head)} < 1.90 ม.`, `headroom ${fmtM(head)} < 1.90 m`));
        if (probs.length) out.push({ entityIds: [st.id], message: L2(`บันได: ${probs.map((p) => p.th).join(', ')}`, `Stair: ${probs.map((p) => p.en).join(', ')}`), at: st.origin });
      }
      return out;
    },
  },
  // optional feng shui hints
  {
    id: 'FS-BED-DOOR',
    severity: 'info',
    group: 'optional',
    defaultEnabled: false,
    label: L2('ฮวงจุ้ย: ปลายเตียงหันตรงประตู', 'Feng shui: foot of the bed faces the door'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      for (const it of c.lc.level.items.filter((i) => i.catalogId === 'bed')) {
        const zone = clearanceZone(it, 'front', 6000);
        for (const g of c.lc.openings.values())
          if (g.o.category === 'door' && pointInPolygon(g.center, zone)) out.push({ entityIds: [it.id, g.o.id], message: L2('ปลายเตียงหันตรงประตู', 'Foot of the bed faces the door'), at: { x: it.x, y: it.y } });
      }
      return out;
    },
  },
  {
    id: 'FS-MIRROR-BED',
    severity: 'info',
    group: 'optional',
    defaultEnabled: false,
    label: L2('ฮวงจุ้ย: กระจกหันเข้าหาเตียง', 'Feng shui: mirror facing the bed'),
    check: (c) => {
      const out: ReturnType<LintRule['check']> = [];
      const beds = c.lc.level.items.filter((i) => i.catalogId === 'bed');
      for (const m of c.lc.level.items.filter((i) => /mirror/.test(i.catalogId))) {
        const zone = clearanceZone(m, 'front', 5000);
        for (const b of beds) if (pointInPolygon({ x: b.x, y: b.y }, zone)) out.push({ entityIds: [m.id, b.id], message: L2('กระจกหันเข้าหาเตียง', 'A mirror faces the bed'), at: { x: m.x, y: m.y } });
      }
      return out;
    },
  },
];

/** AC size estimate: area × btuPerSqm, +15% for afternoon sun or top floor, rounded up to 1,000. */
export function btuEstimate(btuPerSqm: number, areaM2: number, hot: boolean): number {
  return Math.ceil((areaM2 * btuPerSqm * (hot ? 1.15 : 1)) / 1000) * 1000;
}

/** Outlets within 700 mm of each side of the bed head (wall outlets, any height up to 1.2 m). */
export function bedsideOutlets(lc: LevelCtx, bed: Item): { left: boolean; right: boolean; ok: boolean } {
  const T = itemTransform(bed);
  const headL = T.p2({ x: -bed.w / 2 - 250, y: -bed.d / 2 });
  const headR = T.p2({ x: bed.w / 2 + 250, y: -bed.d / 2 });
  const outs = lc.level.mep.filter((m) => isOutlet(m.kind) && m.z <= 1200 && !isFloorMep(m.kind));
  const left = outs.some((m) => dist(m, headL) <= 700);
  const right = outs.some((m) => dist(m, headR) <= 700);
  return { left, right, ok: left && right };
}
