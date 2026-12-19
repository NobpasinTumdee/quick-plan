import type { CatalogItemDef, Solid } from '../core/model/types';
import type { Prim2D } from '../core/projection/prim';
import { box, cyl } from '../core/scene/solids';
import { L, bool, clr, mat, num, p, pl, sel } from './helpers';

const def = (d: CatalogItemDef) => d;

export const BATHROOM: CatalogItemDef[] = [
  def({
    id: 'wc', category: 'sanitary', name: L('สุขภัณฑ์ชักโครก', 'Toilet (WC)'), keywords: ['toilet', 'wc', 'ชักโครก', 'โถส้วม', 'สุขภัณฑ์'],
    defaults: { w: 380, d: 700, h: 700 }, mount: 'floor', snapToWall: true, tagPrefix: 'S',
    params: [sel('type', 'ชนิด', 'Type', [['one-piece', 'ชิ้นเดียว', 'One-piece'], ['two-piece', 'สองชิ้น', 'Two-piece'], ['wall-hung', 'แขวนผนัง', 'Wall-hung']], 'one-piece'), bool('bidet', 'สายฉีดชำระ', 'Bidet spray', true)],
    clearances: [clr('wc-front', 'front', 600, 'BATH-WC-FRONT', 750), clr('wc-left', 'left', 200, 'BATH-WC-SIDE', 250), clr('wc-right', 'right', 200, 'BATH-WC-SIDE', 250)],
    suggestedMep: [{ kind: 'water-cold', at: { x: 0.6, y: -1 }, z: 200 }, { kind: 'waste', at: { x: 0, y: -0.3 }, z: 0 }, { kind: 'outlet-wp', at: { x: -0.8, y: -1 }, z: 500 }],
    build: (r) => {
      const wall = p(r, 'type', 'one-piece') === 'wall-hung';
      const c = mat(r, 'body', 'mat-ceramic');
      return [
        box('tank', -r.w / 2, -r.d / 2, wall ? 350 : 0, r.w / 2, -r.d / 2 + 180, r.h, c),
        wall ? box('bowl', -r.w / 2 + 20, -r.d / 2 + 180, 250, r.w / 2 - 20, r.d / 2, 400, c) : cyl('bowl', 0, r.d / 2 - 230, 0, r.w / 2 - 10, 400, c),
        box('seat', -r.w / 2 + 10, -r.d / 2 + 180, 400, r.w / 2 - 10, r.d / 2, 420, mat(r, 'seat', 'mat-plastic-white')),
      ];
    },
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, -r.d / 2 + 180), pl.ellipse(0, -r.d / 2 + 180 + (r.d - 180) / 2, r.w / 2 - 10, (r.d - 180) / 2, false, -r.d / 2 + 180), pl.ellipse(0, -r.d / 2 + 180 + (r.d - 180) / 2 + 20, r.w / 2 - 70, (r.d - 180) / 2 - 80, true)],
  }),
  def({
    id: 'basin-counter', category: 'sanitary', name: L('อ่างล้างหน้าบนเคาน์เตอร์', 'Countertop basin'), keywords: ['basin', 'sink', 'lavatory', 'อ่างล้างหน้า', 'เคาน์เตอร์'],
    defaults: { w: 800, d: 500, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'S', canHost: { topZ: (r) => r.h },
    params: [bool('cabinet', 'ตู้ใต้อ่าง', 'Vanity cabinet', true), sel('basin', 'แบบอ่าง', 'Basin', [['above', 'วางบน', 'Above counter'], ['under', 'ฝังใต้', 'Undermount']], 'above')],
    clearances: [clr('basin-front', 'front', 600, 'BATH-BASIN-FRONT', 750)],
    suggestedMep: [{ kind: 'water-cold', at: { x: 0.2, y: -1 }, z: 550 }, { kind: 'waste', at: { x: 0, y: -1 }, z: 450 }, { kind: 'outlet-wp', at: { x: 0.8, y: -1 }, z: 1100 }],
    build: (r) => {
      const out: Solid[] = [];
      if (p(r, 'cabinet', true)) out.push(box('cabinet', -r.w / 2, -r.d / 2, 150, r.w / 2, r.d / 2 - 20, r.h - 30, mat(r, 'cabinet', 'mat-laminate-white')));
      out.push(box('top', -r.w / 2, -r.d / 2, r.h - 30, r.w / 2, r.d / 2, r.h, mat(r, 'top', 'mat-stone')));
      if (p(r, 'basin', 'above') === 'above') out.push(cyl('basin', 0, 0, r.h, 210, 130, mat(r, 'basin', 'mat-ceramic')));
      out.push(box('faucet', -20, -r.d / 2 + 30, r.h, 20, -r.d / 2 + 160, r.h + 250, 'mat-steel'));
      return out;
    },
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.ellipse(0, 20, 210, 170, false), pl.circle(0, 20, 20, true), pl.rect(-20, -r.d / 2 + 30, 20, -r.d / 2 + 120, true)],
  }),
  def({
    id: 'basin-wall', category: 'sanitary', name: L('อ่างล้างหน้าแขวนผนัง', 'Wall-hung basin'), keywords: ['basin', 'อ่างล้างหน้า', 'แขวนผนัง'],
    defaults: { w: 500, d: 420, h: 200, z: 650 }, mount: 'wall', snapToWall: true, tagPrefix: 'S',
    clearances: [clr('basinw-front', 'front', 600, 'BATH-BASIN-FRONT', 750)],
    suggestedMep: [{ kind: 'water-cold', at: { x: 0.2, y: -1 }, z: 550 }, { kind: 'waste', at: { x: 0, y: -1 }, z: 450 }],
    build: (r) => [box('basin', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'basin', 'mat-ceramic')), box('faucet', -20, -r.d / 2 + 20, r.h, 20, -r.d / 2 + 140, r.h + 200, 'mat-steel')],
    planSymbol: (r) => [pl.rrect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, 80), pl.ellipse(0, 30, r.w / 2 - 60, r.d / 2 - 80, true), pl.circle(0, 30, 18, true)],
  }),
  def({
    id: 'mirror-cabinet', category: 'bath-accessory', name: L('ตู้กระจกเหนืออ่าง', 'Mirror cabinet'), keywords: ['mirror cabinet', 'ตู้กระจก', 'กระจกห้องน้ำ'],
    defaults: { w: 700, d: 150, h: 700, z: 1150 }, mount: 'wall', snapToWall: true,
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-laminate-white')), box('mirror', -r.w / 2, r.d / 2, 0, r.w / 2, r.d / 2 + 5, r.h, mat(r, 'mirror', 'mat-mirror'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, false, true), pl.line(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true)],
  }),
  def({
    id: 'shower-zone', category: 'sanitary', name: L('พื้นที่อาบน้ำ (ฝักบัว)', 'Shower zone'), keywords: ['shower', 'ฝักบัว', 'อาบน้ำ', 'rain shower'],
    defaults: { w: 900, d: 900, h: 2100 }, mount: 'floor', snapToWall: true, tagPrefix: 'S', noCollide: true,
    params: [sel('head', 'ฝักบัว', 'Shower head', [['hand', 'ฝักบัวสายอ่อน', 'Hand shower'], ['rain', 'Rain shower', 'Rain shower'], ['both', 'ทั้งสองแบบ', 'Both']], 'both'), bool('niche', 'ช่องวางของ (niche)', 'Wall niche', true), bool('heater', 'เครื่องทำน้ำอุ่น', 'Water heater', true), num('curb', 'ขอบกันน้ำ', 'Curb height', 0, { min: 0, max: 100 })],
    clearances: [clr('shower-min', 'front', 0, 'BATH-SHOWER-SIZE', 0)],
    suggestedMep: [{ kind: 'floor-drain', at: { x: 0.6, y: 0.6 }, z: 0 }, { kind: 'water-cold', at: { x: 0, y: -1 }, z: 1000 }, { kind: 'water-hot', at: { x: 0.15, y: -1 }, z: 1000 }, { kind: 'water-heater', at: { x: -0.3, y: -1 }, z: 1500 }],
    build: (r) => {
      const out: Solid[] = [];
      const curb = p(r, 'curb', 0);
      if (curb > 0) out.push(box('curb', -r.w / 2, r.d / 2 - 100, 0, r.w / 2, r.d / 2, curb, mat(r, 'curb', 'mat-stone')));
      const head = p(r, 'head', 'both');
      if (head !== 'hand') out.push(cyl('rain', 0, -r.d / 2 + 300, 2100, 125, 10, 'mat-steel'));
      if (head !== 'rain') out.push(box('hand', -r.w / 2 + 150, -r.d / 2, 800, -r.w / 2 + 180, -r.d / 2 + 60, 1900, 'mat-steel'));
      if (p(r, 'heater', true)) out.push(box('heater', r.w / 2 - 350, -r.d / 2, 1300, r.w / 2 - 100, -r.d / 2 + 90, 1650, mat(r, 'heater', 'mat-plastic-white')));
      return out;
    },
    planSymbol: (r) => {
      const out: Prim2D[] = [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true, false), pl.line(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, true), pl.line(r.w / 2, -r.d / 2, -r.w / 2, r.d / 2, true)];
      if (p(r, 'head', 'both') !== 'hand') out.push(pl.circle(0, -r.d / 2 + 300, 125, true, false));
      out.push(pl.text(0, r.d / 2 - 120, 'SH'));
      return out;
    },
  }),
  def({
    id: 'glass-partition', category: 'sanitary', name: L('ฉากกั้นอาบน้ำกระจก', 'Glass shower screen'), keywords: ['glass', 'partition', 'screen', 'ฉากกั้น', 'กระจกกั้น', 'shower screen'],
    defaults: { w: 900, d: 10, h: 2000 }, mount: 'floor', snapToWall: true, tagPrefix: 'S', noCollide: true,
    params: [sel('kind', 'แบบ', 'Kind', [['fixed', 'บานติดตาย', 'Fixed'], ['swing', 'บานเปิด', 'Swing door'], ['sliding', 'บานเลื่อน', 'Sliding']], 'fixed'), bool('frosted', 'กระจกฝ้า', 'Frosted', false)],
    build: (r) => [box('glass', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'glass', p(r, 'frosted', false) ? 'mat-glass-frosted' : 'mat-glass'))],
    planSymbol: (r) => {
      const out: Prim2D[] = [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2, false, false)];
      if (p(r, 'kind', 'fixed') === 'swing') out.push(pl.arc(-r.w / 2, r.d / 2, r.w, 0, 90));
      return out;
    },
  }),
  def({
    id: 'bathtub', category: 'sanitary', name: L('อ่างอาบน้ำ', 'Bathtub'), keywords: ['bathtub', 'tub', 'อ่างอาบน้ำ', 'อ่างแช่'],
    defaults: { w: 1600, d: 750, h: 600 }, mount: 'floor', snapToWall: true, tagPrefix: 'S',
    sizePresets: [{ label: '1.50 × 0.75', w: 1500, d: 750 }, { label: '1.70 × 0.75', w: 1700, d: 750 }],
    params: [sel('type', 'ชนิด', 'Type', [['built-in', 'ก่อฝัง', 'Built-in'], ['freestanding', 'ตั้งอิสระ', 'Freestanding']], 'built-in')],
    clearances: [clr('tub-front', 'front', 600, 'BATH-BASIN-FRONT', 750)],
    suggestedMep: [{ kind: 'water-cold', at: { x: -0.7, y: -1 }, z: 700 }, { kind: 'water-hot', at: { x: -0.6, y: -1 }, z: 700 }, { kind: 'waste', at: { x: -0.7, y: 0 }, z: 0 }],
    build: (r) => [box('tub', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'tub', 'mat-ceramic'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.rrect(-r.w / 2 + 80, -r.d / 2 + 80, r.w / 2 - 80, r.d / 2 - 80, 200, true), pl.circle(-r.w / 2 + 250, 0, 30, true)],
  }),
  def({
    id: 'towel-rail', category: 'bath-accessory', name: L('ราวแขวนผ้าเช็ดตัว', 'Towel rail'), keywords: ['towel', 'ราวผ้า', 'ผ้าเช็ดตัว'],
    defaults: { w: 600, d: 100, h: 50, z: 1200 }, mount: 'wall', snapToWall: true, noCollide: true,
    build: (r) => [cyl('rail', -r.w / 2, 0, r.h / 2, 12, r.w, mat(r, 'rail', 'mat-steel'), 'x')],
    planSymbol: (r) => [pl.line(-r.w / 2, 0, r.w / 2, 0, false), pl.line(-r.w / 2, -r.d / 2, -r.w / 2, 0, false), pl.line(r.w / 2, -r.d / 2, r.w / 2, 0, false)],
  }),
  def({
    id: 'tissue-holder', category: 'bath-accessory', name: L('ที่ใส่กระดาษชำระ', 'Toilet-roll holder'), keywords: ['tissue', 'toilet roll', 'กระดาษชำระ', 'ทิชชู'],
    defaults: { w: 150, d: 100, h: 100, z: 700 }, mount: 'wall', snapToWall: true, noCollide: true,
    build: (r) => [box('holder', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'holder', 'mat-steel'))],
  }),
  def({
    id: 'grab-bar', category: 'bath-accessory', name: L('ราวจับพยุงตัว', 'Grab bar'), keywords: ['grab bar', 'ราวจับ', 'ผู้สูงอายุ', 'accessible'],
    defaults: { w: 600, d: 80, h: 40, z: 800 }, mount: 'wall', snapToWall: true, noCollide: true,
    build: (r) => [cyl('bar', -r.w / 2, 0, r.h / 2, 16, r.w, mat(r, 'bar', 'mat-steel'), 'x')],
  }),
  def({
    id: 'urinal', category: 'sanitary', name: L('โถปัสสาวะ', 'Urinal'), keywords: ['urinal', 'โถปัสสาวะ'],
    defaults: { w: 380, d: 350, h: 650, z: 450 }, mount: 'wall', snapToWall: true, tagPrefix: 'S',
    clearances: [clr('ur-front', 'front', 600, 'BATH-WC-FRONT', 750)],
    build: (r) => [box('bowl', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'bowl', 'mat-ceramic'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, -r.d / 2 + 40), pl.ellipse(0, 0, r.w / 2, r.d / 2, false, -r.d / 2 + 40)],
  }),
  def({
    id: 'washing-machine', category: 'laundry', name: L('เครื่องซักผ้า', 'Washing machine'), keywords: ['washer', 'washing machine', 'เครื่องซักผ้า'],
    defaults: { w: 600, d: 600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'E', canHost: { topZ: (r) => r.h },
    params: [sel('load', 'แบบ', 'Type', [['front', 'ฝาหน้า', 'Front load'], ['top', 'ฝาบน', 'Top load']], 'front')],
    clearances: [clr('wm-front', 'front', 900, 'USE-APPLIANCE-FRONT', 900)],
    suggestedMep: [{ kind: 'outlet-wp', at: { x: 0.5, y: -1 }, z: 1100 }, { kind: 'water-cold', at: { x: -0.3, y: -1 }, z: 1000 }, { kind: 'floor-drain', at: { x: 0.8, y: 1.3 }, z: 0 }],
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-appliance')), cyl('door', 0, r.d / 2, 450, 170, 20, 'mat-glass', 'y')],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.circle(0, 30, r.w / 2 - 90, true, false), pl.text(0, 30, 'W')],
  }),
  def({
    id: 'dryer', category: 'laundry', name: L('เครื่องอบผ้า', 'Dryer'), keywords: ['dryer', 'เครื่องอบผ้า'],
    defaults: { w: 600, d: 600, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'E', canHost: { topZ: (r) => r.h },
    clearances: [clr('dr-front', 'front', 900, 'USE-APPLIANCE-FRONT', 900)],
    suggestedMep: [{ kind: 'outlet-wp', at: { x: 0.5, y: -1 }, z: 1100 }],
    build: (r) => [box('body', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h, mat(r, 'body', 'mat-appliance'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.circle(0, 30, r.w / 2 - 90, true, false), pl.text(0, 30, 'D')],
  }),
  def({
    id: 'laundry-sink', category: 'laundry', name: L('อ่างซักล้าง', 'Laundry sink'), keywords: ['laundry sink', 'อ่างซักผ้า', 'ซิงค์'],
    defaults: { w: 600, d: 500, h: 850 }, mount: 'floor', snapToWall: true, tagPrefix: 'S',
    suggestedMep: [{ kind: 'water-cold', at: { x: 0, y: -1 }, z: 1000 }, { kind: 'waste', at: { x: 0, y: -1 }, z: 450 }],
    build: (r) => [box('stand', -r.w / 2, -r.d / 2, 0, r.w / 2, r.d / 2, r.h - 250, mat(r, 'stand', 'mat-steel')), box('sink', -r.w / 2, -r.d / 2, r.h - 250, r.w / 2, r.d / 2, r.h, mat(r, 'sink', 'mat-steel'))],
    planSymbol: (r) => [pl.rect(-r.w / 2, -r.d / 2, r.w / 2, r.d / 2), pl.rrect(-r.w / 2 + 50, -r.d / 2 + 50, r.w / 2 - 50, r.d / 2 - 50, 40, true), pl.circle(0, 0, 25, true)],
  }),
];
