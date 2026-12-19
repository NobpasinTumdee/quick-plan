import type { BoqSettings, Id, Lang2, Level, MepKind, Project, Room } from '../model/types';
import { LevelCtx, isOutlet, isSwitch } from '../lint/context';
import { getCatalogDef, itemSolids } from '../../catalog';
import { dist } from '../geometry/vec';
import { perimeter as polyPerimeter } from '../geometry/polygon';
import { CEILING_KINDS } from '../mep/symbols';

/** Pure quantity formulas (spec §15). All lengths in mm, areas returned in m². */
export const boqFormulas = {
  tiles(areaM2: number, tileW: number, tileH: number, waste: number): number {
    const tileM2 = (tileW * tileH) / 1e6;
    return tileM2 > 0 ? Math.ceil((areaM2 / tileM2) * (1 + waste)) : 0;
  },
  wallpaperRolls(wallM2: number, s: Pick<BoqSettings, 'wallpaperRollW' | 'wallpaperRollL' | 'wallpaperEfficiency'>): number {
    const roll = (s.wallpaperRollW * s.wallpaperRollL) / 1e6;
    return wallM2 > 0 ? Math.ceil(wallM2 / (roll * s.wallpaperEfficiency)) : 0;
  },
  /** curtain fabric width (mm) */
  curtainFabric(windowW: number, sideExt: number, fullness: number): number {
    return Math.round((windowW + 2 * sideExt) * fullness);
  },
};

export interface WallFace {
  wallId: Id;
  side: 'left' | 'right';
  length: number;
  materialId: Id;
  toHeight?: number;
  baseMaterialId?: Id;
  /** opening area on this face, m² */
  openingM2: number;
  doorWidths: number;
}

export interface RoomQuantities {
  levelId: Id;
  room: Room;
  areaM2: number;
  perimeter: number;
  ceilingM2: number;
  faces: WallFace[];
  /** gross wall area to ceiling height, m² */
  wallGrossM2: number;
  /** paintable area (not tiled / wallpapered) m² */
  paintM2: number;
  wallpaperM2: number;
  wallTileM2: number;
  skirting: number;
  floorTiles: number;
  wallpaperRolls: number;
  electricalPoints: number;
}

const isTile = (id?: Id) => !!id && /tile|ceramic|stone/.test(id);
const isWallpaper = (id?: Id) => !!id && /wallpaper/.test(id);

export function roomFaces(lc: LevelCtx, room: Room): WallFace[] {
  const out: WallFace[] = [];
  const geo = lc.wallGeo();
  for (const w of lc.level.walls) {
    const g = geo.walls.get(w.id);
    if (!g) continue;
    for (const side of ['left', 'right'] as const) {
      const s = side === 'left' ? 1 : -1;
      const off = g.half + 60;
      const mid = { x: (g.a.x + g.b.x) / 2 + g.n.x * off * s, y: (g.a.y + g.b.y) / 2 + g.n.y * off * s };
      if (lc.roomAt(mid)?.room.id !== room.id) continue;
      const length = side === 'left' ? dist(g.leftA, g.leftB) : dist(g.rightA, g.rightB);
      const fin = side === 'left' ? w.finishLeft : w.finishRight;
      let openingM2 = 0,
        doorWidths = 0;
      for (const og of lc.openings.values()) {
        if (og.wall.id !== w.id) continue;
        openingM2 += (og.o.width * Math.min(og.o.height, Math.max(0, room.ceiling.height - og.o.sill))) / 1e6;
        if (og.o.category === 'door' || og.o.sill === 0) doorWidths += og.o.width;
      }
      out.push({ wallId: w.id, side, length, materialId: fin.materialId, toHeight: fin.toHeight, baseMaterialId: fin.baseMaterialId, openingM2, doorWidths });
    }
  }
  return out;
}

export function roomQuantities(p: Project, lc: LevelCtx, room: Room): RoomQuantities {
  const b = p.settings.boq;
  const r = lc.resolved(room);
  const areaM2 = lc.areaM2(room);
  const H = room.ceiling.height;
  const faces = roomFaces(lc, room);
  let gross = 0,
    paint = 0,
    paper = 0,
    tile = 0,
    doors = 0;
  for (const f of faces) {
    const g = (f.length * H) / 1e6;
    gross += g;
    doors += f.doorWidths;
    const net = Math.max(0, g - f.openingM2);
    // finish up to toHeight with the face material, above it the base material (or the same when unset)
    const lowH = f.toHeight && f.toHeight < H ? f.toHeight : H;
    const lowShare = lowH / H;
    const parts: [Id | undefined, number][] = [
      [f.materialId, net * lowShare],
      [f.toHeight && f.toHeight < H ? (f.baseMaterialId ?? 'mat-paint-white') : undefined, net * (1 - lowShare)],
    ];
    for (const [m, a] of parts) {
      if (!m || a <= 0) continue;
      if (isTile(m)) tile += a;
      else if (isWallpaper(m)) paper += a;
      else paint += a;
    }
  }
  const pat = room.floorPattern;
  const diag = pat ? pat.angle % 90 !== 0 : false;
  const floorTiles = isTile(room.floorMaterialId) ? boqFormulas.tiles(areaM2, pat?.tileW ?? 600, pat?.tileH ?? 600, diag ? b.tileWasteDiagonal : b.tileWaste) : 0;
  // drop ceilings add their vertical step faces
  const ceilingM2 = areaM2 + room.ceiling.drops.reduce((s, d) => s + (polyPerimeter(d.polygon) * Math.abs(H - d.height)) / 1e6, 0);
  return {
    levelId: lc.level.id,
    room,
    areaM2,
    perimeter: r?.perimeter ?? 0,
    ceilingM2,
    faces,
    wallGrossM2: gross,
    paintM2: paint,
    wallpaperM2: paper,
    wallTileM2: tile,
    skirting: Math.max(0, (r?.perimeter ?? 0) - doors),
    floorTiles,
    wallpaperRolls: boqFormulas.wallpaperRolls(paper, b),
    electricalPoints: lc.mepIn(room).length,
  };
}

// ---------- schedules ----------
export interface Column {
  key: string;
  label: Lang2;
  num?: boolean;
}
export interface Table {
  id: 'rooms' | 'openings' | 'furniture' | 'electrical' | 'boq';
  title: Lang2;
  columns: Column[];
  rows: (string | number)[][];
  /** entity id per row for click-to-select (optional) */
  ids?: (Id | null)[];
}

const C = (key: string, th: string, en: string, num = false): Column => ({ key, label: { th, en }, num });
const r2 = (n: number) => Math.round(n * 100) / 100;
const m = (mm: number) => r2(mm / 1000);

type Lang = 'th' | 'en';
const matName = (p: Project, id: Id | undefined, lang: Lang) => (id ? (p.materials.find((x) => x.id === id)?.name[lang] ?? id) : '');

function levelsOf(p: Project): { level: Level; lc: LevelCtx }[] {
  return p.levels.map((level) => ({ level, lc: new LevelCtx(p, level) }));
}

export function roomSchedule(p: Project, lang: Lang): Table {
  const rows: Table['rows'] = [];
  const ids: Id[] = [];
  for (const { level, lc } of levelsOf(p))
    for (const room of level.rooms) {
      const q = roomQuantities(p, lc, room);
      const wallMats = [...new Set(q.faces.map((f) => matName(p, f.materialId, lang)))].join(', ');
      rows.push([room.name, room.roomType, r2(q.areaM2), m(q.perimeter), m(room.ceiling.height), matName(p, room.floorMaterialId, lang), wallMats, matName(p, room.ceiling.materialId, lang)]);
      ids.push(room.id);
    }
  return {
    id: 'rooms',
    title: { th: 'ตารางห้อง', en: 'Room schedule' },
    columns: [C('name', 'ห้อง', 'Room'), C('type', 'ประเภท', 'Type'), C('area', 'พื้นที่สุทธิ (ตร.ม.)', 'Net area (m²)', true), C('perim', 'เส้นรอบรูป (ม.)', 'Perimeter (m)', true), C('ch', 'ฝ้าสูง (ม.)', 'Ceiling (m)', true), C('floor', 'วัสดุพื้น', 'Floor'), C('walls', 'วัสดุผนัง', 'Walls'), C('ceil', 'วัสดุฝ้า', 'Ceiling')],
    rows,
    ids,
  };
}

export function openingSchedule(p: Project, lang: Lang): Table {
  const groups = new Map<string, { row: (string | number)[]; qty: number; id: Id }>();
  for (const { level, lc } of levelsOf(p))
    for (const g of lc.openings.values()) {
      const o = g.o;
      const off = g.wall.half + 60;
      const mid = (g.t0 + g.t1) / 2;
      const roomsAt = [lc.roomAt(g.P(mid, off)), lc.roomAt(g.P(mid, -off))].filter(Boolean).map((r) => r!.room.name);
      const key = `${o.tag}|${o.type}|${o.width}|${o.height}|${o.sill}`;
      const ex = groups.get(key);
      if (ex) {
        ex.qty++;
        continue;
      }
      groups.set(key, {
        row: [o.tag ?? '', o.type, `${o.width}×${o.height}`, o.sill, 0, roomsAt.join(' / '), matName(p, o.frame.materialId, lang), o.category === 'door' ? matName(p, 'mat-door-wood', lang) : '', matName(p, o.glassMaterialId, lang)],
        qty: 1,
        id: o.id,
      });
      void level;
    }
  const list = [...groups.values()].sort((a, b) => String(a.row[0]).localeCompare(String(b.row[0]), undefined, { numeric: true }));
  return {
    id: 'openings',
    title: { th: 'ตารางประตู–หน้าต่าง', en: 'Door/window schedule' },
    columns: [C('tag', 'รหัส', 'Tag'), C('type', 'ชนิด', 'Type'), C('size', 'ก×ส (มม.)', 'W×H (mm)'), C('sill', 'ขอบล่าง (มม.)', 'Sill (mm)', true), C('qty', 'จำนวน', 'Qty', true), C('room', 'ห้อง', 'Room'), C('frame', 'วงกบ', 'Frame'), C('leaf', 'บาน', 'Leaf'), C('glass', 'กระจก', 'Glass')],
    rows: list.map((g) => {
      const r = [...g.row];
      r[4] = g.qty;
      return r;
    }),
    ids: list.map((g) => g.id),
  };
}

export function furnitureSchedule(p: Project, lang: Lang): Table {
  const rows: Table['rows'] = [];
  const ids: Id[] = [];
  for (const { level, lc } of levelsOf(p))
    for (const it of level.items) {
      const def = getCatalogDef(it.catalogId, p);
      const mats = itemSolids(it, p).map((x) => x.materialId);
      rows.push([it.tag ?? '', def?.name[lang] ?? it.catalogId, `${it.w}×${it.d}×${it.h}`, 1, lc.roomAt({ x: it.x, y: it.y })?.room.name ?? '', [...new Set(mats.map((x) => matName(p, x, lang)))].join(', ')]);
      ids.push(it.id);
    }
  return {
    id: 'furniture',
    title: { th: 'ตารางเฟอร์นิเจอร์', en: 'Furniture schedule' },
    columns: [C('tag', 'รหัส', 'Tag'), C('name', 'ชื่อ', 'Name'), C('size', 'ก×ล×ส (มม.)', 'W×D×H (mm)'), C('qty', 'จำนวน', 'Qty', true), C('room', 'ห้อง', 'Room'), C('mat', 'วัสดุ', 'Material')],
    rows,
    ids,
  };
}

/** Nominal load per point (W), used for the electrical schedule total. */
export const MEP_WATTS: Partial<Record<MepKind, number>> = {
  outlet: 180,
  'outlet-usb': 180,
  'outlet-wp': 180,
  'outlet-ac': 1500,
  'outlet-heater': 3500,
  'light-ceiling': 24,
  downlight: 9,
  'cove-light': 12,
  'wardrobe-light': 6,
  'wall-light': 9,
  'ceiling-fan': 75,
  'exhaust-fan': 25,
  'water-heater': 3500,
};

export function electricalSchedule(p: Project, lang: Lang, kindLabel: (k: MepKind) => string): Table {
  const rows: Table['rows'] = [];
  for (const { level, lc } of levelsOf(p)) {
    const byRoom = new Map<string, Map<string, { kind: MepKind; n: number; circuits: Set<string>; z: Set<number> }>>();
    for (const mp of level.mep) {
      const room = lc.roomAt(lc.mepProbe(mp))?.room.name ?? (lang === 'th' ? '(นอกห้อง)' : '(outside)');
      if (!byRoom.has(room)) byRoom.set(room, new Map());
      const g = byRoom.get(room)!;
      const e = g.get(mp.kind) ?? { kind: mp.kind, n: 0, circuits: new Set(), z: new Set() };
      e.n++;
      if (mp.circuit) e.circuits.add(mp.circuit);
      e.z.add(mp.z);
      g.set(mp.kind, e);
    }
    for (const [room, g] of byRoom)
      for (const e of g.values()) {
        const w = (MEP_WATTS[e.kind] ?? 0) * e.n;
        const zText = CEILING_KINDS.includes(e.kind) ? (lang === 'th' ? 'ฝ้า' : 'ceiling') : [...e.z].map((z) => m(z).toFixed(2)).join(', ');
        rows.push([room, kindLabel(e.kind), e.n, zText, [...e.circuits].join(', '), w]);
      }
  }
  const total = rows.reduce((s, r) => s + Number(r[5]), 0);
  rows.push([lang === 'th' ? 'รวม' : 'Total', '', rows.reduce((s, r) => s + Number(r[2]), 0), '', '', total]);
  return {
    id: 'electrical',
    title: { th: 'ตารางไฟฟ้า', en: 'Electrical schedule' },
    columns: [C('room', 'ห้อง', 'Room'), C('kind', 'ชนิด', 'Type'), C('n', 'จำนวน', 'Count', true), C('z', 'ความสูง (ม.)', 'Height (m)'), C('circuit', 'วงจร', 'Circuit'), C('w', 'วัตต์รวม', 'Total W', true)],
    rows,
  };
}

export function boqTable(p: Project, lang: Lang): Table {
  const b = p.settings.boq;
  const rows: Table['rows'] = [];
  const th = lang === 'th';
  const add = (room: string, item: string, qty: number, unit: string, note = '') => rows.push([room, item, r2(qty), unit, note]);
  for (const { level, lc } of levelsOf(p)) {
    for (const room of level.rooms) {
      const q = roomQuantities(p, lc, room);
      const n = room.name;
      add(n, th ? 'พื้น ' + matName(p, room.floorMaterialId, lang) : 'Floor ' + matName(p, room.floorMaterialId, lang), q.areaM2, th ? 'ตร.ม.' : 'm²');
      if (q.floorTiles) add(n, th ? 'กระเบื้องพื้น' : 'Floor tiles', q.floorTiles, th ? 'แผ่น' : 'pcs', `+${Math.round((room.floorPattern && room.floorPattern.angle % 90 ? b.tileWasteDiagonal : b.tileWaste) * 100)}%`);
      if (q.paintM2 > 0) add(n, th ? 'ทาสีผนัง' : 'Wall paint', q.paintM2, th ? 'ตร.ม.' : 'm²');
      if (q.wallTileM2 > 0) {
        add(n, th ? 'กระเบื้องผนัง' : 'Wall tiles', q.wallTileM2, th ? 'ตร.ม.' : 'm²');
        add(n, th ? 'กระเบื้องผนัง (แผ่น 300×600)' : 'Wall tiles (300×600 pcs)', boqFormulas.tiles(q.wallTileM2, 300, 600, b.tileWaste), th ? 'แผ่น' : 'pcs');
      }
      if (q.wallpaperM2 > 0) add(n, th ? 'วอลเปเปอร์' : 'Wallpaper', q.wallpaperRolls, th ? 'ม้วน' : 'rolls', `${r2(q.wallpaperM2)} ${th ? 'ตร.ม.' : 'm²'}`);
      if (!/bath|wc/.test(room.roomType)) add(n, th ? 'บัวเชิงผนัง' : 'Skirting', q.skirting / 1000, th ? 'ม.' : 'm');
      add(n, th ? 'ฝ้า ' + matName(p, room.ceiling.materialId, lang) : 'Ceiling ' + matName(p, room.ceiling.materialId, lang), q.ceilingM2, th ? 'ตร.ม.' : 'm²');
      if (q.electricalPoints) add(n, th ? 'จุดไฟฟ้า/สุขาภิบาล' : 'Service points', q.electricalPoints, th ? 'จุด' : 'pts');
    }
    // curtains per window
    for (const g of lc.openings.values()) {
      const c = g.o.curtain;
      const dressing = level.items.find((it) => getCatalogDef(it.catalogId, p)?.category === 'window-dressing' && dist({ x: it.x, y: it.y }, g.center) < g.o.width / 2 + g.wall.half + 400);
      if (!c && !dressing) continue;
      const fullness = c?.fullness ?? Number(dressing?.params.fullness ?? b.curtainFullness);
      const ext = c?.extend ?? b.curtainSideExtension;
      add(lc.roomAt(g.P((g.t0 + g.t1) / 2, g.wall.half + 60))?.room.name ?? '', (th ? 'ผ้าม่าน ' : 'Curtain fabric ') + (g.o.tag ?? ''), boqFormulas.curtainFabric(g.o.width, ext, fullness) / 1000, th ? 'ม.' : 'm', `×${fullness}`);
    }
    // wardrobe hanging rails
    for (const it of level.items) {
      if (it.catalogId !== 'wardrobe' && it.catalogId !== 'walkin-shelving') continue;
      const types = (it.params.moduleTypes as unknown as string[] | undefined) ?? [];
      const modules = Number(it.params.modules ?? (types.length || 1));
      const hanging = types.length ? types.filter((t) => t === 'long' || t === 'double').reduce((s, t) => s + (t === 'double' ? 2 : 1), 0) : modules;
      add(lc.roomAt({ x: it.x, y: it.y })?.room.name ?? '', (th ? 'ราวแขวนผ้า ' : 'Hanging rail ') + (it.tag ?? ''), ((it.w / modules) * hanging) / 1000, th ? 'ม.' : 'm');
    }
  }
  return {
    id: 'boq',
    title: { th: 'ประมาณการวัสดุ (BOQ)', en: 'Bill of quantities' },
    columns: [C('room', 'ห้อง', 'Room'), C('item', 'รายการ', 'Item'), C('qty', 'ปริมาณ', 'Qty', true), C('unit', 'หน่วย', 'Unit'), C('note', 'หมายเหตุ', 'Note')],
    rows,
  };
}

export const countOutlets = (lc: LevelCtx, room: Room) => lc.mepIn(room).filter((x) => isOutlet(x.kind)).length;
export const countSwitches = (lc: LevelCtx, room: Room) => lc.mepIn(room).filter((x) => isSwitch(x.kind)).length;
