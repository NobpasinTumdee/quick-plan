import type { CatalogItemDef, ResolvedItem, Solid } from '../core/model/types';
import type { Prim2D } from '../core/projection/prim';
import { box, cyl } from '../core/scene/solids';
import { L, bool, clr, mat, num, p, pl, sel } from './helpers';
import { chairSolids, simpleCabinet, sofa, sofaPlan, table } from './bedroom';

const def = (d: CatalogItemDef) => d;

function counter(r: ResolvedItem, opts: { sink?: boolean; hob?: boolean } = {}): Solid[] {
  const { w, d, h } = r;
  const out: Solid[] = [
    box('plinth', -w / 2, -d / 2, 0, w / 2, d / 2 - 50, 100, mat(r, 'carcass', 'mat-laminate-grey')),
    box('carcass', -w / 2, -d / 2, 100, w / 2, d / 2 - 20, h - 40, mat(r, 'carcass', 'mat-laminate-white')),
    box('top', -w / 2, -d / 2, h - 40, w / 2, d / 2, h, mat(r, 'top', 'mat-stone')),
  ];
  const doors = Math.max(1, Math.round(w / 450));
  for (let i = 0; i < doors; i++) out.push(box('door', -w / 2 + (i * w) / doors + 2, d / 2 - 20, 102, -w / 2 + ((i + 1) * w) / doors - 2, d / 2, h - 42, mat(r, 'door', 'mat-laminate-white')));
  if (opts.sink) out.push(box('sink', -200, -d / 2 + 80, h - 200, 200, d / 2 - 80, h, 'mat-steel'));
  if (opts.hob) out.push(box('hob', -300, -d / 2 + 60, h, 300, d / 2 - 60, h + 10, 'mat-screen'));
  return out;
}
function counterPlan(r: ResolvedItem, opts: { sink?: boolean; hob?: boolean } = {}): Prim2D[] {
  const { w, d } = r;
  const out: Prim2D[] = [pl.rect(-w / 2, -d / 2, w / 2, d / 2)];
  if (opts.sink) out.push(pl.rrect(-200, -d / 2 + 80, 200, d / 2 - 80, 40, true), pl.circle(0, 0, 25, true));
  if (opts.hob) for (const [x, y] of [[-150, -90], [150, -90], [-150, 110], [150, 110]]) out.push(pl.circle(x, y, x < 0 ? 90 : 70, true, false));
  return out;
}

export const LIVING: CatalogItemDef[] = [
  def({
    id: 'sofa-3', category: 'seating', name: L('โซฟา 3 ที่นั่ง', '3-seat sofa'), keywords: ['sofa', 'โซฟา', 'couch', '3 ที่นั่ง'],
    defaults: { w: 2100, d: 900, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    clearances: [clr('sofa-front', 'front', 450, 'USE-SOFA-TABLE', 450)],
    build: (r) => sofa(r, 'mat-fabric-grey'), planSymbol: (r) => sofaPlan(r, 3),
  }),
  def({
    id: 'sofa-l', category: 'seating', name: L('โซฟาตัวแอล', 'L-shaped sofa'), keywords: ['sofa', 'l-shape', 'sectional', 'โซฟาตัวแอล'],
    defaults: { w: 2600, d: 1600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    params: [sel('side', 'ฝั่งเชส', 'Chaise side', [['right', 'ขวา', 'Right'], ['left', 'ซ้าย', 'Left']], 'right')],
    build: (r) => {
      const right = p(r, 'side', 'right') === 'right';
      const main = sofa({ ...r, d: 900 }, 'mat-fabric-grey').map((s) => (s.kind === 'box' ? { ...s, min: { ...s.min, y: s.min.y - r.d / 2 + 450 }, max: { ...s.max, y: s.max.y - r.d / 2 + 450 } } : s));
      const cx = right ? r.w / 2 - 450 : -r.w / 2 + 450;
      main.push(box('seat', cx - 450, -r.d / 2 + 900, 80, cx + 450, r.d / 2, 430, mat(r, 'fabric', 'mat-fabric-grey')));
      return main;
    },
    planSymbol: (r) => {
      const right = p(r, 'side', 'right') === 'right';
      const cx = right ? r.w / 2 - 450 : -r.w / 2 + 450;
      const out = sofaPlan({ ...r, d: 900 }, 3).map((pr) => shiftY(pr, -r.d / 2 + 450));
      out.push(pl.rect(cx - 450, -r.d / 2 + 900, cx + 450, r.d / 2));
      return out;
    },
  }),
  def({
    id: 'coffee-table', category: 'table', name: L('โต๊ะกลาง', 'Coffee table'), keywords: ['coffee table', 'โต๊ะกลาง', 'โต๊ะรับแขก'],
    defaults: { w: 1100, d: 600, h: 420 }, mount: 'floor', snapToWall: false, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    build: (r) => table(r, 'mat-wood-light'),
  }),
  def({
    id: 'side-table', category: 'table', name: L('โต๊ะข้างโซฟา', 'Side table'), keywords: ['side table', 'โต๊ะข้าง'],
    defaults: { w: 450, d: 450, h: 550 }, mount: 'floor', snapToWall: false, canHost: { topZ: (r) => r.h },
    build: (r) => table(r, 'mat-wood-dark', 'mat-black-metal', true),
    planSymbol: (r) => [pl.circle(0, 0, r.w / 2)],
  }),
  def({
    id: 'dining-table', category: 'table', name: L('โต๊ะอาหาร', 'Dining table'), keywords: ['dining table', 'โต๊ะอาหาร', 'โต๊ะกินข้าว'],
    defaults: { w: 1600, d: 900, h: 750 }, mount: 'floor', snapToWall: false, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    sizePresets: [{ label: '4 ที่ 1.20 × 0.80', w: 1200, d: 800 }, { label: '6 ที่ 1.60 × 0.90', w: 1600, d: 900 }, { label: '8 ที่ 2.00 × 1.00', w: 2000, d: 1000 }],
    params: [sel('shape', 'รูปทรง', 'Shape', [['rect', 'สี่เหลี่ยม', 'Rectangular'], ['round', 'กลม', 'Round']], 'rect')],
    clearances: [clr('dt-a', 'front', 750, 'USE-CHAIR-BACK', 900), clr('dt-b', 'back', 750, 'USE-CHAIR-BACK', 900)],
    build: (r) => table(r, 'mat-wood-light', 'mat-wood-light', p(r, 'shape', 'rect') === 'round'),
    planSymbol: (r) => (p(r, 'shape', 'rect') === 'round' ? [pl.circle(0, 0, r.w / 2)] : [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2)]),
  }),
  def({
    id: 'dining-chair', category: 'seating', name: L('เก้าอี้ทานอาหาร', 'Dining chair'), keywords: ['chair', 'เก้าอี้'],
    defaults: { w: 450, d: 500, h: 850 }, mount: 'floor', snapToWall: false,
    build: (r) => chairSolids(r, 450, 'mat-wood-light', 'mat-wood-light'),
    planSymbol: (r) => [pl.rect(-r.w / 2 + 20, -r.d / 2 + 20, r.w / 2 - 20, r.d / 2 - 20), pl.rect(-r.w / 2 + 20, -r.d / 2, r.w / 2 - 20, -r.d / 2 + 40, true)],
  }),
  def({
    id: 'sideboard', category: 'storage', name: L('ตู้ไซด์บอร์ด', 'Sideboard'), keywords: ['sideboard', 'buffet', 'ไซด์บอร์ด', 'ตู้โชว์'],
    defaults: { w: 1600, d: 450, h: 800 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    build: (r) => simpleCabinet(r, 'mat-wood-dark', { legs: 150 }),
  }),
  def({
    id: 'shoe-cabinet', category: 'storage', name: L('ตู้รองเท้า', 'Shoe cabinet'), keywords: ['shoe', 'ตู้รองเท้า'],
    defaults: { w: 1000, d: 350, h: 1100 }, mount: 'floor', snapToWall: true, tagPrefix: 'F', canHost: { topZ: (r) => r.h },
    build: (r) => simpleCabinet(r, 'mat-laminate-white', { legs: 100 }),
  }),
  def({
    id: 'kitchen-base', category: 'kitchen', name: L('ตู้ครัวล่าง', 'Kitchen base cabinet'), keywords: ['kitchen', 'base', 'counter', 'ตู้ครัว', 'เคาน์เตอร์'],
    defaults: { w: 1200, d: 600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'K', canHost: { topZ: (r) => r.h },
    clearances: [clr('kb-front', 'front', 900, 'USE-KITCHEN-AISLE', 1050)],
    build: (r) => counter(r), planSymbol: (r) => counterPlan(r),
  }),
  def({
    id: 'kitchen-sink', category: 'kitchen', name: L('ตู้ครัวพร้อมซิงค์', 'Sink cabinet'), keywords: ['sink', 'ซิงค์', 'อ่างล้างจาน'],
    defaults: { w: 900, d: 600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'K',
    clearances: [clr('ks-front', 'front', 900, 'USE-KITCHEN-AISLE', 1050)],
    suggestedMep: [{ kind: 'water-cold', at: { x: -0.1, y: -1 }, z: 550 }, { kind: 'waste', at: { x: 0.1, y: -1 }, z: 450 }],
    build: (r) => counter(r, { sink: true }), planSymbol: (r) => counterPlan(r, { sink: true }),
  }),
  def({
    id: 'kitchen-hob', category: 'kitchen', name: L('ตู้ครัวพร้อมเตา', 'Hob cabinet'), keywords: ['hob', 'stove', 'cooktop', 'เตา', 'เตาไฟฟ้า', 'เตาแก๊ส'],
    defaults: { w: 800, d: 600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'K',
    params: [sel('fuel', 'ชนิดเตา', 'Fuel', [['induction', 'เตาไฟฟ้า/อินดักชัน', 'Induction'], ['gas', 'เตาแก๊ส', 'Gas']], 'induction')],
    clearances: [clr('kh-front', 'front', 900, 'USE-KITCHEN-AISLE', 1050)],
    suggestedMep: [{ kind: 'outlet-heater', at: { x: 0, y: -1 }, z: 300 }],
    build: (r) => counter(r, { hob: true }), planSymbol: (r) => counterPlan(r, { hob: true }),
  }),
  def({
    id: 'kitchen-wall', category: 'kitchen', name: L('ตู้แขวน', 'Wall cabinet'), keywords: ['wall cabinet', 'ตู้แขวน', 'ตู้ลอย'],
    defaults: { w: 1200, d: 350, h: 700, z: 1500 }, mount: 'wall', snapToWall: true, tagPrefix: 'K',
    build: (r) => [box('carcass', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'carcass', 'mat-laminate-white'))],
    planSymbol: (r) => [{ ...pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true, false), s: { lw: 0.18, dash: 'hidden' } } as Prim2D, { ...pl.line(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true), s: { lw: 0.13, dash: 'hidden' } } as Prim2D],
  }),
  def({
    id: 'hood', category: 'appliance', name: L('เครื่องดูดควัน', 'Cooker hood'), keywords: ['hood', 'ดูดควัน'],
    defaults: { w: 900, d: 500, h: 600, z: 1550 }, mount: 'wall', snapToWall: true, tagPrefix: 'E',
    suggestedMep: [{ kind: 'outlet', at: { x: 0, y: -1 }, z: 2100 }],
    build: (r) => [box('hood', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, 150, mat(r, 'hood', 'mat-steel')), box('chimney', -150, -r.d / 2, 150, 150, -r.d / 2 + 250, r.h, mat(r, 'hood', 'mat-steel'))],
    planSymbol: (r) => [{ ...pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true, false), s: { lw: 0.18, dash: 'hidden' } } as Prim2D],
  }),
  def({
    id: 'fridge', category: 'appliance', name: L('ตู้เย็น', 'Refrigerator'), keywords: ['fridge', 'refrigerator', 'ตู้เย็น'],
    defaults: { w: 700, d: 700, h: 1800 }, mount: 'floor', snapToWall: true, tagPrefix: 'E',
    sizePresets: [{ label: '1 ประตู 0.55', w: 550, d: 600, h: 1450 }, { label: '2 ประตู 0.70', w: 700, d: 700, h: 1800 }, { label: 'Side-by-side 0.90', w: 900, d: 750, h: 1800 }],
    clearances: [clr('fr-front', 'front', 900, 'USE-APPLIANCE-FRONT', 1000)],
    suggestedMep: [{ kind: 'outlet', at: { x: 0.6, y: -1 }, z: 300 }],
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-appliance'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.line(-r.w / 2, r.d / 2 - 60, r.w / 2, r.d / 2 - 60), pl.text(0, 0, 'REF')],
  }),
  def({
    id: 'microwave', category: 'appliance', name: L('ไมโครเวฟ', 'Microwave'), keywords: ['microwave', 'ไมโครเวฟ', 'oven', 'เตาอบ'],
    defaults: { w: 500, d: 400, h: 300 }, mount: 'host', snapToWall: true, tagPrefix: 'E',
    suggestedMep: [{ kind: 'outlet', at: { x: 0.6, y: -1 }, z: 1100 }],
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-appliance'))],
  }),
  def({
    id: 'island', category: 'kitchen', name: L('ไอส์แลนด์ครัว', 'Kitchen island'), keywords: ['island', 'ไอส์แลนด์', 'bar', 'บาร์'],
    defaults: { w: 1800, d: 900, h: 900 }, mount: 'floor', snapToWall: false, tagPrefix: 'K', canHost: { topZ: (r) => r.h },
    params: [bool('overhang', 'ยื่นนั่งได้', 'Seating overhang', true)],
    clearances: [clr('is-a', 'front', 900, 'USE-KITCHEN-AISLE', 1050), clr('is-b', 'back', 900, 'USE-KITCHEN-AISLE', 1050)],
    build: (r) => counter(r),
  }),
  def({
    id: 'bar-stool', category: 'seating', name: L('เก้าอี้บาร์', 'Bar stool'), keywords: ['bar stool', 'เก้าอี้บาร์', 'สตูลบาร์'],
    defaults: { w: 400, d: 400, h: 750 }, mount: 'floor', snapToWall: false,
    build: (r) => [cyl('base', 0, 0, 0, 180, 20, 'mat-black-metal'), cyl('base', 0, 0, 20, 25, r.h - 60, 'mat-black-metal'), cyl('seat', 0, 0, r.h - 60, r.w / 2, 60, mat(r, 'seat', 'mat-leather'))],
    planSymbol: (r) => [pl.circle(0, 0, r.w / 2)],
  }),
  def({
    id: 'water-dispenser', category: 'appliance', name: L('ตู้กดน้ำ', 'Water dispenser'), keywords: ['water', 'ตู้กดน้ำ', 'เครื่องกรองน้ำ'],
    defaults: { w: 350, d: 350, h: 1050 }, mount: 'floor', snapToWall: true,
    suggestedMep: [{ kind: 'outlet', at: { x: 0.5, y: -1 }, z: 300 }],
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-plastic-white'))],
  }),
  def({
    id: 'tall-pantry', category: 'kitchen', name: L('ตู้สูงเก็บของ', 'Tall pantry'), keywords: ['pantry', 'tall', 'ตู้สูง', 'ตู้เก็บของ'],
    defaults: { w: 600, d: 600, h: 2200 }, mount: 'floor', snapToWall: true, tagPrefix: 'K',
    clearances: [clr('tp-front', 'front', 900, 'USE-KITCHEN-AISLE', 1050)],
    build: (r) => simpleCabinet(r, 'mat-laminate-white', { legs: 100 }),
  }),
  def({
    id: 'desk-shelf-combo', category: 'kids', name: L('โต๊ะเขียนหนังสือเด็ก', 'Kids study desk'), keywords: ['kids desk', 'โต๊ะเด็ก', 'study'],
    defaults: { w: 1000, d: 550, h: 650 }, mount: 'floor', snapToWall: true, tagPrefix: 'F',
    params: [num('deskH', 'ความสูงโต๊ะ', 'Desk height', 650, { min: 500, max: 760 })],
    clearances: [clr('kd-chair', 'front', 750, 'USE-CHAIR-BACK', 900)],
    build: (r) => table({ ...r, h: p(r, 'deskH', 650) }, 'mat-wood-light'),
  }),
  def({
    id: 'toy-storage', category: 'kids', name: L('ชั้นเก็บของเล่น', 'Toy storage'), keywords: ['toy', 'ของเล่น', 'ชั้นเด็ก'],
    defaults: { w: 900, d: 350, h: 800 }, mount: 'floor', snapToWall: true,
    build: (r) => simpleCabinet(r, 'mat-laminate-white'),
  }),
  def({
    id: 'outdoor-set', category: 'outdoor', name: L('ชุดโต๊ะสนาม', 'Outdoor table set'), keywords: ['outdoor', 'garden', 'ระเบียง', 'โต๊ะสนาม'],
    defaults: { w: 800, d: 800, h: 720 }, mount: 'floor', snapToWall: false,
    build: (r) => table(r, 'mat-wood-dark', 'mat-black-metal', true),
    planSymbol: (r) => [pl.circle(0, 0, r.w / 2)],
  }),
  def({
    id: 'car', category: 'outdoor', name: L('รถยนต์', 'Car'), keywords: ['car', 'รถ', 'โรงรถ', 'garage'],
    defaults: { w: 1800, d: 4600, h: 1500 }, mount: 'floor', snapToWall: false,
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 150, r.w / 2, r.d / 2, 800, mat(r, 'body', 'mat-car')), box('cabin', -r.w / 2 + 100, -r.d / 2 + 1200, 800, r.w / 2 - 100, r.d / 2 - 1000, r.h, 'mat-glass')],
    planSymbol: (r) => [pl.rrect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, 300), pl.rrect(-r.w / 2 + 100, -r.d / 2 + 1200, r.w / 2 - 100, r.d / 2 - 1000, 150, true)],
  }),
];

function shiftY(pr: Prim2D, dy: number): Prim2D {
  const m = (p: { x: number; y: number }) => ({ x: p.x, y: p.y + dy });
  switch (pr.t) {
    case 'line':
      return { ...pr, a: m(pr.a), b: m(pr.b) };
    case 'polyline':
      return { ...pr, pts: pr.pts.map(m) };
    case 'polygon':
      return { ...pr, rings: pr.rings.map((r) => r.map(m)) };
    case 'arc':
    case 'circle':
      return { ...pr, c: m(pr.c) };
    case 'text':
      return { ...pr, p: m(pr.p) };
  }
}
