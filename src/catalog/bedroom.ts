import type { CatalogItemDef, ResolvedItem, Solid } from '../core/model/types';
import type { Prim2D } from '../core/projection/prim';
import { box, cyl } from '../core/scene/solids';
import { L, bool, clr, mat, num, p, pl, sel } from './helpers';

// ---------- bed ----------
export const BED_SIZES: Record<string, { w: number; l: number; th: string; en: string }> = {
  '3ft': { w: 900, l: 1900, th: '3 ฟุต', en: '3 ft' },
  '3.5ft': { w: 1050, l: 2000, th: '3.5 ฟุต', en: '3.5 ft' },
  '5ft': { w: 1500, l: 2000, th: '5 ฟุต', en: '5 ft' },
  '6ft': { w: 1800, l: 2000, th: '6 ฟุต', en: '6 ft' },
};

function bedDims(size: string) {
  const s = BED_SIZES[size] ?? BED_SIZES['5ft'];
  return { w: s.w + 100, d: s.l + 150 };
}

function buildBed(r: ResolvedItem): Solid[] {
  const { w, d } = r;
  const style = p(r, 'frameStyle', 'legs');
  const headH = p(r, 'headboardH', 1100);
  const frameH = 300;
  const mt = 250;
  const fm = mat(r, 'frame', 'mat-wood-light');
  const out: Solid[] = [];
  const y0 = -d / 2;
  out.push(box('headboard', -w / 2, y0, 0, w / 2, y0 + 80, headH, mat(r, 'headboard', 'mat-fabric-beige')));
  if (style === 'legs') {
    out.push(box('frame', -w / 2, y0 + 80, 150, w / 2, d / 2, frameH, fm));
    for (const [x, y] of [
      [-w / 2 + 40, y0 + 120],
      [w / 2 - 40, y0 + 120],
      [-w / 2 + 40, d / 2 - 40],
      [w / 2 - 40, d / 2 - 40],
    ])
      out.push(box('frame', x - 30, y - 30, 0, x + 30, y + 30, 150, fm));
  } else {
    out.push(box('frame', -w / 2, y0 + 80, 0, w / 2, d / 2, frameH, fm));
  }
  const mw = w - 100;
  out.push(box('mattress', -mw / 2, y0 + 100, frameH, mw / 2, d / 2 - 50, frameH + mt, mat(r, 'mattress', 'mat-mattress')));
  const pillows = mw >= 1300 ? 2 : 1;
  const pw = pillows === 2 ? mw / 2 - 60 : mw - 120;
  for (let i = 0; i < pillows; i++) {
    const cx = pillows === 2 ? (i ? mw / 4 : -mw / 4) : 0;
    out.push(box('bedding', cx - pw / 2, y0 + 130, frameH + mt, cx + pw / 2, y0 + 130 + 420, frameH + mt + 120, mat(r, 'bedding', 'mat-bedding')));
  }
  out.push(box('bedding', -mw / 2 - 10, y0 + 700, frameH + mt, mw / 2 + 10, d / 2 - 40, frameH + mt + 40, mat(r, 'bedding', 'mat-bedding')));
  return out;
}

function bedPlan(r: ResolvedItem): Prim2D[] {
  const { w, d } = r;
  const y0 = -d / 2;
  const mw = w - 100;
  const out: Prim2D[] = [pl.rect(-w / 2, y0, w / 2, d / 2), pl.rect(-w / 2, y0, w / 2, y0 + 80, true), pl.rect(-mw / 2, y0 + 100, mw / 2, d / 2 - 50, true)];
  const pillows = mw >= 1300 ? 2 : 1;
  const pw = pillows === 2 ? mw / 2 - 60 : mw - 120;
  for (let i = 0; i < pillows; i++) {
    const cx = pillows === 2 ? (i ? mw / 4 : -mw / 4) : 0;
    out.push(pl.rrect(cx - pw / 2, y0 + 130, cx + pw / 2, y0 + 550, 60, true));
  }
  // blanket with folded corner
  out.push(pl.line(-mw / 2, y0 + 700, mw / 2, y0 + 700));
  out.push(pl.line(mw / 2 - 350, y0 + 700, mw / 2, y0 + 1050));
  return out;
}

export const bed: CatalogItemDef = {
  id: 'bed',
  category: 'bed',
  name: L('เตียงนอน', 'Bed'),
  keywords: ['bed', 'เตียง', 'ที่นอน', 'mattress', '6 ฟุต', '5 ฟุต', 'king', 'queen'],
  defaults: { w: 1600, d: 2150, h: 1100 },
  sizePresets: Object.entries(BED_SIZES).map(([k, v]) => ({ label: `${v.th} (${v.w}×${v.l})`, ...bedDims(k) })),
  params: [
    sel('size', 'ขนาดที่นอน', 'Mattress size', Object.entries(BED_SIZES).map(([k, v]) => [k, `${v.th} ${v.w}×${v.l}`, `${v.en} ${v.w}×${v.l}`]), '5ft'),
    sel('frameStyle', 'แบบโครงเตียง', 'Frame style', [
      ['legs', 'มีขา', 'Legs'],
      ['solid', 'ฐานทึบ', 'Solid base'],
      ['drawers', 'มีลิ้นชัก', 'Drawers'],
      ['hydraulic', 'ไฮดรอลิกเก็บของ', 'Hydraulic storage'],
    ], 'legs'),
    num('headboardH', 'ความสูงหัวเตียง', 'Headboard height', 1100, { min: 600, max: 1600 }),
  ],
  mount: 'floor',
  snapToWall: true,
  tagPrefix: 'F',
  clearances: [
    clr('bed-left', 'left', 600, 'USE-BED-WALKWAY', 750),
    clr('bed-right', 'right', 600, 'USE-BED-WALKWAY', 750),
    clr('bed-foot', 'front', 600, 'USE-BED-WALKWAY', 900),
  ],
  suggestedMep: [
    { kind: 'outlet-usb', at: { x: -1, y: -1 }, z: 650 },
    { kind: 'outlet-usb', at: { x: 1, y: -1 }, z: 650 },
  ],
  build: buildBed,
  planSymbol: bedPlan,
  onParamChange: (r, key) => {
    if (key === 'size') return bedDims(String(r.params.size));
    if (key === 'headboardH') return { h: Number(r.params.headboardH) };
    return null;
  },
  quantities: (r) => ({ mattressW: r.w - 100 }),
};

// ---------- wardrobe ----------
export const WARDROBE_MODULES: [string, string, string][] = [
  ['long', 'แขวนยาว', 'Long hanging'],
  ['double', 'แขวน 2 ชั้น', 'Double hanging'],
  ['shelves', 'ชั้นวาง', 'Shelves'],
  ['drawers', 'ลิ้นชัก', 'Drawers'],
];

function wardrobeModules(r: ResolvedItem): string[] {
  const n = Math.max(1, Number(r.params.modules ?? r.params.doors ?? 2));
  const list = Array.isArray(r.params.moduleTypes) ? (r.params.moduleTypes as string[]) : [];
  return Array.from({ length: n }, (_, i) => list[i] ?? (i % 2 ? 'shelves' : 'long'));
}

function buildWardrobe(r: ResolvedItem): Solid[] {
  const { w, d, h } = r;
  const body = mat(r, 'body', 'mat-laminate-white');
  const door = mat(r, 'door', p(r, 'mirror', false) ? 'mat-mirror' : 'mat-laminate-white');
  const plinth = p(r, 'plinth', 100);
  const doorType = p(r, 'doorType', 'hinged');
  const t = 18;
  const out: Solid[] = [];
  const y0 = -d / 2;
  const front = doorType === 'sliding' ? d / 2 - 80 : d / 2 - 20;
  out.push(box('body', -w / 2, y0, plinth, -w / 2 + t, front, h, body));
  out.push(box('body', w / 2 - t, y0, plinth, w / 2, front, h, body));
  out.push(box('body', -w / 2, y0, h - t, w / 2, front, h, body));
  out.push(box('body', -w / 2, y0, plinth, w / 2, front, plinth + t, body));
  out.push(box('body', -w / 2, y0, plinth, w / 2, y0 + 8, h, body));
  if (plinth > 0) out.push(box('body', -w / 2 + 20, y0, 0, w / 2 - 20, front - 30, plinth, body));
  const mods = wardrobeModules(r);
  const mw = (w - 2 * t) / mods.length;
  const top = p(r, 'topCabinet', false) ? h - 450 : h - t;
  if (p(r, 'topCabinet', false)) out.push(box('body', -w / 2, y0, top - t, w / 2, front, top, body));
  mods.forEach((m, i) => {
    const x0 = -w / 2 + t + i * mw;
    const x1 = x0 + mw;
    if (i > 0) out.push(box('body', x0 - t / 2, y0, plinth, x0 + t / 2, front, top, body));
    const yc = (y0 + front) / 2;
    if (m === 'long') {
      out.push(box('body', x0, y0, top - 300 - t, x1, front, top - 300, body));
      out.push(cyl('rail', x0, yc, top - 360, 12, mw, 'mat-steel', 'x'));
    } else if (m === 'double') {
      const mid = plinth + (top - plinth) / 2;
      out.push(box('body', x0, y0, top - 300 - t, x1, front, top - 300, body));
      out.push(cyl('rail', x0, yc, top - 360, 12, mw, 'mat-steel', 'x'));
      out.push(box('body', x0, y0, mid - t, x1, front, mid, body));
      out.push(cyl('rail', x0, yc, mid - 60, 12, mw, 'mat-steel', 'x'));
    } else if (m === 'shelves') {
      const n = 5;
      for (let k = 1; k < n; k++) {
        const z = plinth + ((top - plinth) * k) / n;
        out.push(box('body', x0, y0, z - t, x1, front, z, body));
      }
    } else if (m === 'drawers') {
      const n = 4;
      const dh = 220;
      for (let k = 0; k < n; k++) out.push(box('drawer', x0 + 5, y0 + 20, plinth + t + k * dh + 5, x1 - 5, front - 5, plinth + t + (k + 1) * dh - 5, body));
      out.push(box('body', x0, y0, plinth + t + n * dh, x1, front, plinth + t + n * dh + t, body));
    }
  });
  // doors
  const doors = Math.max(1, Number(r.params.doors ?? 2));
  if (doorType === 'hinged' || doorType === 'glass') {
    const dw = w / doors;
    for (let i = 0; i < doors; i++)
      out.push(box('door', -w / 2 + i * dw + 2, front, plinth, -w / 2 + (i + 1) * dw - 2, front + 20, h, doorType === 'glass' ? 'mat-glass' : door));
  } else if (doorType === 'sliding') {
    const dw = w / doors + 40;
    for (let i = 0; i < doors; i++) {
      const x0 = Math.max(-w / 2, -w / 2 + i * (w / doors) - 20);
      const track = i % 2 ? 0 : 35;
      out.push(box('door', x0, front + track, plinth, Math.min(w / 2, x0 + dw), front + track + 25, h, door));
    }
  }
  return out;
}

function wardrobePlan(r: ResolvedItem): Prim2D[] {
  const { w, d } = r;
  const doorType = p(r, 'doorType', 'hinged');
  const doors = Math.max(1, Number(r.params.doors ?? 2));
  const y0 = -d / 2;
  const front = doorType === 'sliding' ? d / 2 - 80 : d / 2 - 20;
  const out: Prim2D[] = [pl.rect(-w / 2, y0, w / 2, front)];
  const mods = wardrobeModules(r);
  const t = 18;
  const mw = (w - 2 * t) / mods.length;
  const yc = (y0 + front) / 2;
  mods.forEach((m, i) => {
    const x0 = -w / 2 + t + i * mw;
    const x1 = x0 + mw;
    if (i > 0) out.push(pl.line(x0, y0, x0, front, false));
    if (m === 'long' || m === 'double') {
      out.push(pl.line(x0 + 30, yc, x1 - 30, yc, true, 'dashed'));
      for (let x = x0 + 80; x < x1 - 60; x += 120) out.push(pl.line(x, yc - 160, x + 40, yc + 160, true));
    } else if (m === 'shelves') {
      out.push(pl.line(x0, y0, x1, front, true));
    } else if (m === 'drawers') {
      out.push(pl.line(x0, front - 60, x1, front - 60, true));
      out.push(pl.line(x0, front - 120, x1, front - 120, true));
    }
  });
  if (doorType === 'sliding') {
    const dw = w / doors + 40;
    for (let i = 0; i < doors; i++) {
      const x0 = Math.max(-w / 2, -w / 2 + i * (w / doors) - 20);
      const track = i % 2 ? 0 : 35;
      out.push(pl.rect(x0, front + track, Math.min(w / 2, x0 + dw), front + track + 25, true));
    }
  } else if (doorType === 'hinged' || doorType === 'glass') {
    const dw = w / doors;
    out.push(pl.line(-w / 2, front + 20, w / 2, front + 20, false));
    for (let i = 0; i < doors; i++) {
      const hingeLeft = i % 2 === 0;
      const hx = hingeLeft ? -w / 2 + i * dw : -w / 2 + (i + 1) * dw;
      out.push(pl.arc(hx, front + 20, dw, hingeLeft ? 0 : 90, hingeLeft ? 90 : 180));
    }
  }
  return out;
}

export const wardrobe: CatalogItemDef = {
  id: 'wardrobe',
  category: 'storage',
  name: L('ตู้เสื้อผ้า', 'Wardrobe'),
  keywords: ['wardrobe', 'closet', 'ตู้เสื้อผ้า', 'ตู้', 'built-in', 'บิวท์อิน'],
  defaults: { w: 1800, d: 600, h: 2400 },
  sizePresets: [
    { label: '1.20 × 0.60', w: 1200, d: 600 },
    { label: '1.80 × 0.60', w: 1800, d: 600 },
    { label: '2.40 × 0.65 (บานเลื่อน)', w: 2400, d: 650 },
  ],
  params: [
    sel('doorType', 'ประเภทบาน', 'Door type', [
      ['hinged', 'บานเปิด', 'Hinged'],
      ['sliding', 'บานเลื่อน', 'Sliding'],
      ['open', 'ไม่มีบาน', 'Open'],
      ['glass', 'บานกระจก', 'Glass'],
    ], 'hinged'),
    num('doors', 'จำนวนบาน', 'Doors', 2, { min: 1, max: 8, step: 1, length: false }),
    num('modules', 'จำนวนช่อง', 'Modules', 2, { min: 1, max: 8, step: 1, length: false }),
    { key: 'moduleTypes', kind: 'list', label: L('ช่องภายใน', 'Interior modules'), options: WARDROBE_MODULES.map(([v, t, e]) => ({ value: v, label: L(t, e) })), default: ['long', 'shelves'], lengthFrom: 'modules' },
    num('plinth', 'ฐานรอง', 'Plinth', 100, { min: 0, max: 200 }),
    bool('topCabinet', 'ตู้บน', 'Top cabinet', false),
    bool('mirror', 'บานกระจกเงา', 'Mirror doors', false),
    bool('toCeiling', 'สูงจรดฝ้า', 'Up to ceiling', false),
  ],
  mount: 'floor',
  snapToWall: true,
  tagPrefix: 'F',
  clearances: [
    clr('wr-front-hinged', 'front', 900, 'USE-WARDROBE-FRONT', 900, { key: 'doorType', values: ['hinged', 'glass'] }),
    clr('wr-front-sliding', 'front', 600, 'USE-WARDROBE-FRONT', 600, { key: 'doorType', values: ['sliding', 'open'] }),
  ],
  suggestedMep: [{ kind: 'wardrobe-light', at: { x: 0, y: 0 }, z: 2200 }],
  build: buildWardrobe,
  planSymbol: wardrobePlan,
  onParamChange: (r, key) => {
    if (key === 'doorType') return { d: r.params.doorType === 'sliding' ? Math.max(r.d, 650) : r.d };
    return null;
  },
  quantities: (r) => {
    const mods = wardrobeModules(r);
    const mw = (r.w - 36) / mods.length;
    let rail = 0;
    for (const m of mods) rail += m === 'long' ? mw : m === 'double' ? 2 * mw : 0;
    return { hangingRail: Math.round(rail) };
  },
};

// ---------- simple box furniture ----------
function simpleCabinet(r: ResolvedItem, body: string, opts: { legs?: number; drawers?: number; top?: string } = {}): Solid[] {
  const { w, d, h } = r;
  const out: Solid[] = [];
  const legs = opts.legs ?? 0;
  if (legs > 0)
    for (const [x, y] of [
      [-w / 2 + 30, -d / 2 + 30],
      [w / 2 - 30, -d / 2 + 30],
      [-w / 2 + 30, d / 2 - 30],
      [w / 2 - 30, d / 2 - 30],
    ])
      out.push(box('legs', x - 20, y - 20, 0, x + 20, y + 20, legs, mat(r, 'legs', body)));
  out.push(box('body', -w / 2, -d / 2, legs, w / 2, d / 2, h - (opts.top ? 20 : 0), mat(r, 'body', body)));
  if (opts.top) out.push(box('top', -w / 2, -d / 2, h - 20, w / 2, d / 2, h, mat(r, 'top', opts.top)));
  const n = opts.drawers ?? 0;
  for (let i = 0; i < n; i++) {
    const zz = legs + ((h - legs) * i) / n;
    out.push(box('front', -w / 2 + 15, d / 2, zz + 10, w / 2 - 15, d / 2 + 15, zz + (h - legs) / n - 10, mat(r, 'front', body)));
  }
  return out;
}

function table(r: ResolvedItem, top: string, legsMat = top, round = false): Solid[] {
  const { w, d, h } = r;
  const t = 30;
  const out: Solid[] = [];
  if (round) {
    out.push(cyl('top', 0, 0, h - t, w / 2, t, mat(r, 'top', top)));
    out.push(cyl('legs', 0, 0, 0, 50, h - t, mat(r, 'legs', legsMat)));
    out.push(cyl('legs', 0, 0, 0, w / 5, 20, mat(r, 'legs', legsMat)));
    return out;
  }
  out.push(box('top', -w / 2, -d / 2, h - t, w / 2, d / 2, h, mat(r, 'top', top)));
  for (const [x, y] of [
    [-w / 2 + 40, -d / 2 + 40],
    [w / 2 - 40, -d / 2 + 40],
    [-w / 2 + 40, d / 2 - 40],
    [w / 2 - 40, d / 2 - 40],
  ])
    out.push(box('legs', x - 25, y - 25, 0, x + 25, y + 25, h - t, mat(r, 'legs', legsMat)));
  return out;
}

export function chairSolids(r: ResolvedItem, seat = 450, fabric = 'mat-fabric-grey', frame = 'mat-black-metal'): Solid[] {
  const { w, d, h } = r;
  return [
    ...[
      [-w / 2 + 40, -d / 2 + 40],
      [w / 2 - 40, -d / 2 + 40],
      [-w / 2 + 40, d / 2 - 40],
      [w / 2 - 40, d / 2 - 40],
    ].map(([x, y]) => box('frame', x - 15, y - 15, 0, x + 15, y + 15, seat - 40, mat(r, 'frame', frame))),
    box('seat', -w / 2 + 20, -d / 2 + 20, seat - 40, w / 2 - 20, d / 2 - 20, seat, mat(r, 'seat', fabric)),
    box('back', -w / 2 + 20, -d / 2, seat, w / 2 - 20, -d / 2 + 40, h, mat(r, 'back', fabric)),
  ];
}

function sofa(r: ResolvedItem, fabric: string): Solid[] {
  const { w, d, h } = r;
  const arm = 150;
  const seat = 430;
  return [
    box('base', -w / 2, -d / 2, 80, w / 2, d / 2, 280, mat(r, 'fabric', fabric)),
    box('seat', -w / 2 + arm, -d / 2 + 200, 280, w / 2 - arm, d / 2, seat, mat(r, 'fabric', fabric)),
    box('back', -w / 2, -d / 2, 280, w / 2, -d / 2 + 200, h, mat(r, 'fabric', fabric)),
    box('arm', -w / 2, -d / 2, 280, -w / 2 + arm, d / 2, 620, mat(r, 'fabric', fabric)),
    box('arm', w / 2 - arm, -d / 2, 280, w / 2, d / 2, 620, mat(r, 'fabric', fabric)),
    box('legs', -w / 2 + 40, -d / 2 + 40, 0, w / 2 - 40, d / 2 - 40, 80, mat(r, 'legs', 'mat-wood-dark')),
  ];
}
export function sofaPlan(r: ResolvedItem, seats: number): Prim2D[] {
  const { w, d } = r;
  const arm = 150;
  const out: Prim2D[] = [pl.rect(-w / 2, -d / 2, w / 2, d / 2), pl.line(-w / 2 + arm, -d / 2 + 200, w / 2 - arm, -d / 2 + 200, false)];
  out.push(pl.line(-w / 2 + arm, -d / 2 + 200, -w / 2 + arm, d / 2, false), pl.line(w / 2 - arm, -d / 2 + 200, w / 2 - arm, d / 2, false));
  const sw = (w - 2 * arm) / seats;
  for (let i = 1; i < seats; i++) out.push(pl.line(-w / 2 + arm + i * sw, -d / 2 + 200, -w / 2 + arm + i * sw, d / 2));
  return out;
}

const def = (d: CatalogItemDef) => d;

export const BEDROOM: CatalogItemDef[] = [
  bed,
  def({
    id: 'headboard-panel', category: 'decor', name: L('แผงหัวเตียงบุผ้า', 'Upholstered headboard panel'), keywords: ['headboard', 'panel', 'หัวเตียง', 'ผนังหัวเตียง'],
    defaults: { w: 2400, d: 50, h: 1200 }, mount: 'wall', snapToWall: true, tagPrefix: 'F',
    build: (r) => [box('panel', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'panel', 'mat-panel-fabric'))],
  }),
  def({
    id: 'bedside-table', category: 'storage', name: L('โต๊ะข้างเตียง', 'Bedside table'), keywords: ['bedside', 'nightstand', 'โต๊ะข้างเตียง', 'หัวเตียง'],
    defaults: { w: 450, d: 400, h: 550 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    params: [num('drawers', 'จำนวนลิ้นชัก', 'Drawers', 2, { min: 1, max: 2, step: 1, length: false })],
    canHost: { topZ: (r) => r.h },
    build: (r) => simpleCabinet(r, 'mat-wood-light', { legs: 100, drawers: Number(r.params.drawers ?? 2) }),
  }),
  wardrobe,
  def({
    id: 'walkin-shelving', category: 'storage', name: L('ชั้นวางห้องแต่งตัว', 'Walk-in closet shelving'), keywords: ['walk-in', 'closet', 'ห้องแต่งตัว', 'ชั้นวาง'],
    defaults: { w: 1500, d: 500, h: 2400 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    sizePresets: [{ label: '0.45', w: 1500, d: 450 }, { label: '0.60', w: 1500, d: 600 }],
    clearances: [clr('wic-front', 'front', 900, 'USE-WARDROBE-FRONT', 900)],
    build: (r) => buildWardrobe({ ...r, params: { doorType: 'open', modules: Math.max(1, Math.round(r.w / 500)), moduleTypes: ['long', 'double', 'shelves', 'long'], plinth: 50 } }),
    planSymbol: (r) => wardrobePlan({ ...r, params: { doorType: 'open', modules: Math.max(1, Math.round(r.w / 500)), moduleTypes: ['long', 'double', 'shelves', 'long'] } }),
    quantities: (r) => wardrobe.quantities!({ ...r, params: { modules: Math.max(1, Math.round(r.w / 500)), moduleTypes: ['long', 'double', 'shelves', 'long'] } }),
  }),
  def({
    id: 'drawer-island', category: 'storage', name: L('ตู้ลิ้นชักกลางห้อง', 'Drawer island'), keywords: ['island', 'drawer', 'ไอส์แลนด์', 'ลิ้นชัก'],
    defaults: { w: 900, d: 600, h: 900 }, mount: 'floor', snapToWall: false, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    build: (r) => simpleCabinet(r, 'mat-laminate-white', { drawers: 4, top: 'mat-stone' }),
  }),
  def({
    id: 'dressing-table', category: 'table', name: L('โต๊ะเครื่องแป้ง', 'Dressing table'), keywords: ['dressing', 'vanity', 'โต๊ะเครื่องแป้ง', 'แต่งหน้า'],
    defaults: { w: 1000, d: 450, h: 750 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    clearances: [clr('dt-front', 'front', 750, 'USE-CHAIR-BACK', 750)],
    suggestedMep: [{ kind: 'outlet', at: { x: 0.4, y: -1 }, z: 1000 }],
    build: (r) => [...table(r, 'mat-wood-light'), box('drawer', -r.w / 2 + 40, -r.d / 2 + 20, r.h - 150, r.w / 2 - 40, r.d / 2 - 10, r.h - 30, mat(r, 'top', 'mat-wood-light'))],
  }),
  def({
    id: 'wall-mirror', category: 'decor', name: L('กระจกแขวนผนัง', 'Wall mirror'), keywords: ['mirror', 'กระจก', 'กระจกเงา'],
    defaults: { w: 600, d: 30, h: 800, z: 1100 }, mount: 'wall', snapToWall: true,
    build: (r) => [box('frame', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'frame', 'mat-wood-dark')), box('mirror', -r.w / 2 + 30, r.d / 2, 30, r.w / 2 - 30, r.d / 2 + 2, r.h - 30, mat(r, 'mirror', 'mat-mirror'))],
  }),
  def({
    id: 'stool', category: 'seating', name: L('สตูล', 'Stool'), keywords: ['stool', 'สตูล', 'เก้าอี้'],
    defaults: { w: 400, d: 350, h: 450 }, mount: 'floor', snapToWall: false,
    build: (r) => [box('legs', -r.w / 2 + 30, -r.d / 2 + 30, 0, r.w / 2 - 30, r.d / 2 - 30, r.h - 60, mat(r, 'legs', 'mat-wood-dark')), box('seat', -r.w / 2, -r.d / 2, r.h - 60, r.w / 2, r.d / 2, r.h, mat(r, 'seat', 'mat-fabric-beige'))],
  }),
  def({
    id: 'desk', category: 'table', name: L('โต๊ะทำงาน', 'Desk'), keywords: ['desk', 'โต๊ะ', 'โต๊ะทำงาน', 'โต๊ะคอม'],
    defaults: { w: 1200, d: 600, h: 750 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    sizePresets: [{ label: '1.00 × 0.50', w: 1000, d: 500 }, { label: '1.20 × 0.60', w: 1200, d: 600 }, { label: '1.50 × 0.70', w: 1500, d: 700 }],
    clearances: [clr('desk-chair', 'front', 750, 'USE-CHAIR-BACK', 900)],
    suggestedMep: [{ kind: 'outlet', at: { x: 0.4, y: -1 }, z: 1000 }],
    build: (r) => table(r, 'mat-wood-light', 'mat-black-metal'),
  }),
  def({
    id: 'desk-chair', category: 'seating', name: L('เก้าอี้ทำงาน', 'Desk chair'), keywords: ['chair', 'เก้าอี้', 'office'],
    defaults: { w: 600, d: 600, h: 1000 }, mount: 'floor', snapToWall: false,
    build: (r) => [
      cyl('base', 0, 0, 0, r.w / 2 - 20, 40, mat(r, 'base', 'mat-black-metal')),
      cyl('base', 0, 0, 40, 25, 370, mat(r, 'base', 'mat-black-metal')),
      box('seat', -r.w / 2 + 70, -r.d / 2 + 70, 410, r.w / 2 - 70, r.d / 2 - 50, 470, mat(r, 'seat', 'mat-fabric-grey')),
      box('back', -r.w / 2 + 90, -r.d / 2 + 40, 520, r.w / 2 - 90, -r.d / 2 + 90, r.h, mat(r, 'seat', 'mat-fabric-grey')),
    ],
    planSymbol: (r) => [pl.circle(0, 0, r.w / 2 - 20, true), pl.rrect(-r.w / 2 + 70, -r.d / 2 + 70, r.w / 2 - 70, r.d / 2 - 50, 60), pl.rrect(-r.w / 2 + 90, -r.d / 2 + 40, r.w / 2 - 90, -r.d / 2 + 90, 20)],
  }),
  def({
    id: 'bookshelf', category: 'storage', name: L('ชั้นหนังสือ', 'Bookshelf'), keywords: ['bookshelf', 'bookcase', 'ชั้นหนังสือ', 'ชั้นวาง'],
    defaults: { w: 800, d: 300, h: 1800 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    build: (r) => {
      const out = [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, -r.d / 2 + 10, r.h, mat(r, 'body', 'mat-wood-light')), box('body', -r.w / 2, -r.d / 2, 0, -r.w / 2 + 18, r.d / 2, r.h, mat(r, 'body', 'mat-wood-light')), box('body', r.w / 2 - 18, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-wood-light'))];
      for (let k = 0; k <= 5; k++) out.push(box('body', -r.w / 2, -r.d / 2, (r.h - 18) * (k / 5), r.w / 2, r.d / 2, (r.h - 18) * (k / 5) + 18, mat(r, 'body', 'mat-wood-light')));
      return out;
    },
  }),
  def({
    id: 'wall-shelf', category: 'storage', name: L('ชั้นติดผนัง', 'Wall shelf'), keywords: ['shelf', 'ชั้นลอย', 'ชั้นติดผนัง'],
    defaults: { w: 800, d: 250, h: 30, z: 1500 }, mount: 'wall', snapToWall: true, canHost: { topZ: (r) => r.h },
    build: (r) => [box('shelf', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'shelf', 'mat-wood-light'))],
  }),
  def({
    id: 'chest-drawers', category: 'storage', name: L('ตู้ลิ้นชัก', 'Chest of drawers'), keywords: ['chest', 'drawers', 'ตู้ลิ้นชัก'],
    defaults: { w: 800, d: 450, h: 1000 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    clearances: [clr('chest-front', 'front', 900, 'USE-WARDROBE-FRONT', 900)],
    build: (r) => simpleCabinet(r, 'mat-wood-light', { legs: 80, drawers: 4 }),
  }),
  def({
    id: 'tv-cabinet', category: 'storage', name: L('ตู้วางทีวี', 'TV cabinet'), keywords: ['tv', 'cabinet', 'ตู้ทีวี', 'ชั้นวางทีวี'],
    defaults: { w: 1500, d: 400, h: 450 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    build: (r) => simpleCabinet(r, 'mat-wood-dark', { legs: 100, drawers: 1 }),
  }),
  def({
    id: 'tv', category: 'decor', name: L('ทีวีติดผนัง', 'Wall-mounted TV'), keywords: ['tv', 'ทีวี', 'television', 'จอ'],
    defaults: { w: 1230, d: 60, h: 710, z: 745 },
    sizePresets: [{ label: '43"', w: 960, d: 60, h: 560 }, { label: '55"', w: 1230, d: 60, h: 710 }, { label: '65"', w: 1450, d: 60, h: 830 }],
    mount: 'wall', snapToWall: true,
    suggestedMep: [{ kind: 'outlet', at: { x: 0.3, y: -1 }, z: 1100 }, { kind: 'tv', at: { x: -0.1, y: -1 }, z: 1100 }, { kind: 'lan', at: { x: -0.3, y: -1 }, z: 1100 }],
    build: (r) => [box('screen', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'screen', 'mat-screen'))],
  }),
  def({
    id: 'bench', category: 'seating', name: L('ม้านั่งปลายเตียง', 'Bench (foot of bed)'), keywords: ['bench', 'ม้านั่ง', 'ปลายเตียง'],
    defaults: { w: 1200, d: 400, h: 450 }, mount: 'floor', snapToWall: false, tagPrefix: 'F',
    build: (r) => [...table({ ...r, h: r.h - 60 }, 'mat-wood-dark'), box('cushion', -r.w / 2, -r.d / 2, r.h - 60, r.w / 2, r.d / 2, r.h, mat(r, 'cushion', 'mat-fabric-beige'))],
  }),
  def({
    id: 'armchair', category: 'seating', name: L('อาร์มแชร์', 'Armchair'), keywords: ['armchair', 'อาร์มแชร์', 'โซฟาเดี่ยว'],
    defaults: { w: 750, d: 800, h: 850 }, mount: 'floor', snapToWall: false, tagPrefix: 'F',
    build: (r) => sofa(r, 'mat-fabric-grey'), planSymbol: (r) => sofaPlan(r, 1),
  }),
  def({
    id: 'sofa-2', category: 'seating', name: L('โซฟา 2 ที่นั่ง', '2-seat sofa'), keywords: ['sofa', 'โซฟา', 'couch'],
    defaults: { w: 1500, d: 850, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    build: (r) => sofa(r, 'mat-fabric-grey'), planSymbol: (r) => sofaPlan(r, 2),
  }),
  def({
    id: 'rug', category: 'decor', name: L('พรม', 'Rug'), keywords: ['rug', 'carpet', 'พรม'],
    defaults: { w: 1600, d: 2300, h: 10 }, sizePresets: [{ label: '1.60 × 2.30', w: 1600, d: 2300 }, { label: '2.00 × 3.00', w: 2000, d: 3000 }],
    mount: 'floor', snapToWall: false, noCollide: true,
    build: (r) => [box('rug', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'rug', 'mat-rug'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true, false), pl.rect(-r.w / 2 + 60, -r.d / 2 + 60, r.w / 2 - 60, r.d / 2 - 60, true, false)],
  }),
  def({
    id: 'floor-mirror', category: 'decor', name: L('กระจกเงาเต็มตัว', 'Full-length mirror'), keywords: ['mirror', 'กระจกเต็มตัว', 'กระจกเงา'],
    defaults: { w: 500, d: 30, h: 1600 }, mount: 'floor', snapToWall: true,
    build: (r) => [box('frame', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'frame', 'mat-wood-dark')), box('mirror', -r.w / 2 + 25, r.d / 2, 25, r.w / 2 - 25, r.d / 2 + 2, r.h - 25, mat(r, 'mirror', 'mat-mirror'))],
  }),
  def({
    id: 'clothes-rack', category: 'storage', name: L('ราวแขวนผ้า', 'Clothes rack'), keywords: ['rack', 'ราวแขวน', 'ราวตากผ้า'],
    defaults: { w: 1000, d: 450, h: 1600 }, mount: 'floor', snapToWall: false,
    build: (r) => [box('base', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, 40, mat(r, 'frame', 'mat-black-metal')), cyl('frame', -r.w / 2 + 20, 0, 40, 15, r.h - 40, mat(r, 'frame', 'mat-black-metal')), cyl('frame', r.w / 2 - 20, 0, 40, 15, r.h - 40, mat(r, 'frame', 'mat-black-metal')), cyl('rail', -r.w / 2, 0, r.h - 20, 15, r.w, mat(r, 'frame', 'mat-black-metal'), 'x')],
  }),
  def({
    id: 'laundry-basket', category: 'decor', name: L('ตะกร้าผ้า', 'Laundry basket'), keywords: ['basket', 'ตะกร้า', 'ตะกร้าผ้า'],
    defaults: { w: 400, d: 400, h: 600 }, mount: 'floor', snapToWall: false,
    build: (r) => [cyl('basket', 0, 0, 0, r.w / 2, r.h, mat(r, 'basket', 'mat-rug'))],
  }),
  def({
    id: 'air-purifier', category: 'decor', name: L('เครื่องฟอกอากาศ', 'Air purifier'), keywords: ['purifier', 'ฟอกอากาศ'],
    defaults: { w: 350, d: 350, h: 600 }, mount: 'floor', snapToWall: false,
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-plastic-white'))],
  }),
  def({
    id: 'plant', category: 'decor', name: L('ต้นไม้ในกระถาง', 'Potted plant'), keywords: ['plant', 'ต้นไม้', 'กระถาง'],
    defaults: { w: 400, d: 400, h: 1200 }, mount: 'floor', snapToWall: false,
    build: (r) => [cyl('pot', 0, 0, 0, r.w / 3, 350, mat(r, 'pot', 'mat-ceramic')), cyl('plant', 0, 0, 350, r.w / 2, r.h - 350, mat(r, 'plant', 'mat-plant'))],
    planSymbol: (r) => [pl.circle(0, 0, r.w / 2, true), pl.circle(0, 0, r.w / 3, true), pl.line(-r.w / 2, 0, r.w / 2, 0), pl.line(0, -r.w / 2, 0, r.w / 2)],
  }),
  def({
    id: 'floor-lamp', category: 'decor', name: L('โคมไฟตั้งพื้น', 'Floor lamp'), keywords: ['lamp', 'โคมไฟ', 'ตั้งพื้น'],
    defaults: { w: 400, d: 400, h: 1600 }, mount: 'floor', snapToWall: false,
    build: (r) => [cyl('base', 0, 0, 0, 140, 30, mat(r, 'base', 'mat-black-metal')), cyl('base', 0, 0, 30, 12, r.h - 330, mat(r, 'base', 'mat-black-metal')), cyl('shade', 0, 0, r.h - 300, r.w / 2, 300, mat(r, 'shade', 'mat-fabric-beige'))],
  }),
  def({
    id: 'table-lamp', category: 'decor', name: L('โคมไฟตั้งโต๊ะ', 'Table lamp'), keywords: ['lamp', 'โคมไฟ', 'หัวเตียง'],
    defaults: { w: 300, d: 300, h: 450 }, mount: 'host', snapToWall: false,
    build: (r) => [cyl('base', 0, 0, 0, 80, 200, mat(r, 'base', 'mat-ceramic')), cyl('shade', 0, 0, 200, r.w / 2, r.h - 200, mat(r, 'shade', 'mat-fabric-beige'))],
  }),
  def({
    id: 'crib', category: 'kids', name: L('เตียงเด็กอ่อน', 'Crib'), keywords: ['crib', 'cot', 'เตียงเด็ก', 'baby'],
    defaults: { w: 700, d: 1300, h: 900 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    build: (r) => [box('frame', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, 350, mat(r, 'frame', 'mat-wood-light')), box('mattress', -r.w / 2 + 50, -r.d / 2 + 50, 350, r.w / 2 - 50, r.d / 2 - 50, 450, mat(r, 'mattress', 'mat-mattress')), box('frame', -r.w / 2, -r.d / 2, 350, -r.w / 2 + 30, r.d / 2, r.h, mat(r, 'frame', 'mat-wood-light')), box('frame', r.w / 2 - 30, -r.d / 2, 350, r.w / 2, r.d / 2, r.h, mat(r, 'frame', 'mat-wood-light'))],
  }),
  def({
    id: 'bunk-bed', category: 'kids', name: L('เตียง 2 ชั้น', 'Bunk bed'), keywords: ['bunk', 'เตียงสองชั้น', 'เตียง 2 ชั้น'],
    defaults: { w: 1000, d: 2000, h: 1700 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    clearances: [clr('bunk-side', 'right', 600, 'USE-BED-WALKWAY', 750)],
    build: (r) => [
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => box('frame', sx * (r.w / 2 - 30) - 30, sy * (r.d / 2 - 30) - 30, 0, sx * (r.w / 2 - 30) + 30, sy * (r.d / 2 - 30) + 30, r.h, mat(r, 'frame', 'mat-wood-light'))),
      box('mattress', -r.w / 2 + 50, -r.d / 2 + 50, 250, r.w / 2 - 50, r.d / 2 - 50, 400, mat(r, 'mattress', 'mat-mattress')),
      box('mattress', -r.w / 2 + 50, -r.d / 2 + 50, 1150, r.w / 2 - 50, r.d / 2 - 50, 1300, mat(r, 'mattress', 'mat-mattress')),
      box('frame', -r.w / 2, -r.d / 2, 1050, r.w / 2, r.d / 2, 1150, mat(r, 'frame', 'mat-wood-light')),
    ],
  }),
  def({
    id: 'curtain', category: 'window-dressing', name: L('ผ้าม่าน', 'Curtain'), keywords: ['curtain', 'ผ้าม่าน', 'ม่าน', 'blind', 'มู่ลี่'],
    defaults: { w: 1800, d: 150, h: 2590, z: 0 }, mount: 'wall', snapToWall: true, noCollide: true,
    params: [
      sel('type', 'แบบม่าน', 'Type', [
        ['pinch-pleat', 'ม่านจีบ', 'Pinch pleat'],
        ['wave', 'ม่านลอน', 'Wave'],
        ['roller', 'ม่านม้วน', 'Roller blind'],
        ['venetian', 'มู่ลี่', 'Venetian'],
        ['sheer-blackout', 'ม่านโปร่ง + ทึบ', 'Sheer + blackout'],
      ], 'wave'),
      bool('box', 'กล่องม่าน 200×200', 'Curtain box 200×200', true),
      num('fullness', 'ความฟู (เท่า)', 'Fullness (×)', 2.2, { min: 1, max: 3, step: 0.1, length: false }),
    ],
    build: (r) => {
      const out: Solid[] = [];
      const boxOn = p(r, 'box', true);
      if (boxOn) out.push(box('box', -r.w / 2, -r.d / 2, r.h - 200, r.w / 2, r.d / 2 + 50, r.h, mat(r, 'box', 'mat-ceiling-gypsum')));
      out.push(box('fabric', -r.w / 2, -r.d / 2 + 40, 10, r.w / 2, -r.d / 2 + 90, r.h - (boxOn ? 200 : 40), mat(r, 'fabric', 'mat-curtain')));
      return out;
    },
    planSymbol: (r) => {
      const out: Prim2D[] = [];
      const y = -r.d / 2 + 65;
      const pts = [];
      for (let x = -r.w / 2; x <= r.w / 2; x += 50) pts.push({ x, y: y + (Math.round((x + r.w / 2) / 50) % 2 ? 25 : -25) });
      out.push({ t: 'polyline', pts, s: { lw: 0.13 } });
      if (p(r, 'box', true)) out.push({ t: 'polyline', pts: [{ x: -r.w / 2, y: -r.d / 2 }, { x: -r.w / 2, y: r.d / 2 + 50 }, { x: r.w / 2, y: r.d / 2 + 50 }, { x: r.w / 2, y: -r.d / 2 }], s: { lw: 0.18, dash: 'hidden' } });
      return out;
    },
    quantities: (r) => ({ fabricWidth: Math.round(r.w * Number(r.params.fullness ?? 2.2)) }),
  }),
];

export { simpleCabinet, table, sofa };
