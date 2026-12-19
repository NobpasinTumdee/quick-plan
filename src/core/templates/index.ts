import type { Project } from '../model/types';
import { createProject } from '../model/factory';
import { against, at, opening, rect, room, tagItems, thickenOuterWalls, wallProps, type Lang } from './builder';
import { createMep } from '../model/mepFactory';
import { newSheet, planViewFor } from '../sheets/compose';
import { newId } from '../model/ids';
import { interiorElevationViews, ortho3View, sectionView, frontAngleForItem, rcpViewFor } from '../projection/views';

export type TemplateId = 'blank' | 'bedroom' | 'master-suite' | 'bathrooms' | 'condo' | 'house';
export const TEMPLATE_IDS: TemplateId[] = ['blank', 'bedroom', 'master-suite', 'bathrooms', 'condo', 'house'];

const N = {
  th: { level: 'ชั้น 1', bed: 'ห้องนอน', master: 'ห้องนอนใหญ่', bath: 'ห้องน้ำ', wic: 'ห้องแต่งตัว', living: 'ห้องนั่งเล่น', kitchen: 'ครัว', bed2: 'ห้องนอน 2', bath2: 'ห้องน้ำ 2', bathS: 'ห้องน้ำเล็ก', bathL: 'ห้องน้ำใหญ่', dining: 'ทานอาหาร', elev: '{room} — รูปด้าน {letter}', section: 'รูปตัด {tag}', wardrobe3: 'ตู้เสื้อผ้า — ภาพฉาย 3 ด้าน', sheet: 'แปลนห้องนอนใหญ่และรูปด้าน', plan: 'แปลนเฟอร์นิเจอร์และไฟฟ้า' },
  en: { level: 'Level 1', bed: 'Bedroom', master: 'Master bedroom', bath: 'Bathroom', wic: 'Walk-in closet', living: 'Living room', kitchen: 'Kitchen', bed2: 'Bedroom 2', bath2: 'Bathroom 2', bathS: 'Small bathroom', bathL: 'Large bathroom', dining: 'Dining', elev: '{room} — elevation {letter}', section: 'Section {tag}', wardrobe3: 'Wardrobe — 3 views', sheet: 'Master suite plan and elevations', plan: 'Furniture and electrical plan' },
};

/** Post-processing hooks added by later phases (MEP, ceilings, views, sheets) per template. */
type Enhancer = (id: TemplateId, p: Project, lang: Lang) => void;
const enhancers: Enhancer[] = [];
export function registerTemplateEnhancer(e: Enhancer): void {
  enhancers.push(e);
}

export function createFromTemplate(id: TemplateId, name: string, lang: Lang = 'th'): Project {
  const n = N[lang];
  const p = createProject(name, n.level);
  const L = p.levels[0];
  const int = wallProps(p, 'brick-half');
  switch (id) {
    case 'blank':
      break;
    case 'bedroom': {
      const r = rect(0, 0, 3000, 3500);
      room(L, r, int, n.bed, 'bedroom');
      thickenOuterWalls(L, p, 'brick-full');
      opening(L, 'door', 'single-swing', { x: 700, y: -100 }, { x: 700, y: 500 }, { width: 800 });
      opening(L, 'window', 'sliding-2', { x: 1500, y: 3600 }, { x: 1500, y: 3000 }, { width: 1500, height: 1200, sill: 900 });
      break;
    }
    case 'master-suite': {
      const bed = rect(0, 0, 4000, 4500);
      const bath = rect(4100, 2100, 1800, 2400);
      const wic = rect(4100, 0, 1800, 2000);
      const mr = room(L, bed, int, n.master, 'master-bedroom')!;
      room(L, bath, int, n.bath, 'bathroom');
      room(L, wic, int, n.wic, 'walk-in-closet');
      thickenOuterWalls(L, p, 'brick-full');
      // openings
      opening(L, 'door', 'single-swing', { x: 1000, y: -100 }, { x: 1000, y: 500 }, { width: 800, hinge: 'end' });
      opening(L, 'door', 'sliding', { x: 4050, y: 2650 }, { x: 4500, y: 2650 }, { width: 700 });
      opening(L, 'opening', 'void', { x: 4050, y: 1000 }, { x: 4500, y: 1000 }, { width: 900, height: 2100 });
      opening(L, 'window', 'sliding-3', { x: -100, y: 2250 }, { x: 500, y: 2250 }, { width: 1800, height: 1200, sill: 900 });
      opening(L, 'window', 'louver', { x: 6000, y: 3900 }, { x: 5500, y: 3900 }, { width: 600, height: 500, sill: 1700 });
      // bedroom furniture
      const b = against(L, 'bed', bed, 'top', 2000, { params: { size: '6ft', frameStyle: 'legs', headboardH: 1100 } });
      const bw = b.w;
      against(L, 'bedside-table', bed, 'top', 2000 - bw / 2 - 275);
      against(L, 'bedside-table', bed, 'top', 2000 + bw / 2 + 275);
      at(L, 'rug', 2000, 4500 - 1300, 0, { w: 2000, d: 3000 });
      const wr = against(L, 'wardrobe', bed, 'bottom', 4000 - 1200, { w: 2400, d: 650, params: { doorType: 'sliding', doors: 4, modules: 4, moduleTypes: ['long', 'shelves', 'double', 'drawers'], plinth: 100 } });
      against(L, 'dressing-table', bed, 'left', 950);
      at(L, 'stool', 650, 950, 270);
      against(L, 'wall-mirror', bed, 'left', 950, { z: 1100 });
      against(L, 'curtain', bed, 'left', 2250, { w: 2400, params: { type: 'sheer-blackout', box: true, fullness: 2.2 } });
      // bathroom (wet zone at the far end, glass screen)
      against(L, 'shower-zone', bath, 'right', bath.y1 - 600, { w: 1200, d: 900 });
      at(L, 'glass-partition', bath.x1 - 900, bath.y1 - 600, 90, { w: 1200 });
      against(L, 'basin-counter', bath, 'top', bath.x0 + 500);
      against(L, 'mirror-cabinet', bath, 'top', bath.x0 + 500, { z: 1150 });
      against(L, 'wc', bath, 'right', bath.y0 + 600);
      against(L, 'tissue-holder', bath, 'bottom', bath.x1 - 450, { z: 700 });
      against(L, 'towel-rail', bath, 'left', bath.y0 + 1500, { z: 1200 });
      // walk-in closet
      against(L, 'walkin-shelving', wic, 'right', 800, { w: 1300, d: 450 });
      against(L, 'walkin-shelving', wic, 'top', wic.x0 + 650, { w: 1300, d: 450 });
      against(L, 'floor-mirror', wic, 'bottom', wic.x0 + 500);
      // MEP: bedside outlets, switches, lights, AC
      const bedEdge = bw / 2 + 275;
      for (const sx of [2000 - bedEdge, 2000 + bedEdge]) L.mep.push(createMep('outlet', { x: sx, y: bed.y1 }, 650, 180, { gang: 2 }));
      L.mep.push(createMep('switch-2way', { x: 2000 - bedEdge - 250, y: bed.y1 }, 1000, 180));
      L.mep.push(createMep('switch-2', { x: 450, y: bed.y0 }, 1200, 0));
      L.mep.push(createMep('outlet', { x: bed.x0, y: 950 }, 1100, 270));
      L.mep.push(createMep('outlet', { x: bed.x1, y: 3600 }, 300, 90));
      L.mep.push(createMep('outlet-ac', { x: bed.x1, y: 4000 }, 2200, 90));
      L.mep.push(createMep('light-ceiling', { x: 2000, y: 2250 }));
      L.mep.push(createMep('downlight', { x: bath.x0 + 600, y: bath.y0 + 1200 }));
      L.mep.push(createMep('exhaust-fan', { x: bath.x1 - 500, y: bath.y0 + 800 }));
      L.mep.push(createMep('switch-1', { x: bath.x0, y: bath.y0 + 300 }, 1200, 270));
      L.mep.push(createMep('outlet-wp', { x: bath.x0, y: bath.y1 - 900 }, 1250, 270));
      L.mep.push(createMep('light-ceiling', { x: wic.x0 + 900, y: wic.y0 + 1000 }));
      L.mep.push(createMep('floor-drain', { x: bath.x1 - 600, y: bath.y1 - 450 }));
      // views: interior elevations A–D, a section through bedroom + bathroom, wardrobe 3-view, RCP
      const tr = (k: string, ps: Record<string, string | number> = {}) => {
        const tpl = k === 'view.interiorName' ? n.elev : k === 'view.sectionName' ? n.section : k;
        return tpl.replace(/\{(\w+)\}/g, (_, x: string) => String(ps[x] ?? ''));
      };
      p.views.push(rcpViewFor(L));
      p.views.push(...interiorElevationViews(L, mr.id, tr));
      p.views.push(sectionView(L, { x: -600, y: 3300 }, { x: 6500, y: 3300 }, '1', tr, 'left'));
      p.views.push(ortho3View({ type: 'selection', ids: [wr.id] }, frontAngleForItem(wr.rotation), n.wardrobe3));
      // A3 sheet: plan 1:50, bed-wall elevation 1:50, section 1:100
      const plan = { ...planViewFor(L), name: n.plan };
      p.views.unshift(plan);
      const elevA = p.views.find((v) => v.kind === 'elevation' && v.tag === 'A')!;
      const sec = p.views.find((v) => v.kind === 'section')!;
      const sh = newSheet(p, 'A3', 'landscape');
      sh.name = n.sheet;
      sh.viewports.push({ id: newId('vp'), viewId: plan.id, x: 108, y: 118, scale: 50 });
      sh.viewports.push({ id: newId('vp'), viewId: elevA.id, x: 280, y: 72, scale: 50 });
      sh.viewports.push({ id: newId('vp'), viewId: sec.id, x: 280, y: 172, scale: 100 });
      p.sheets.push(sh);
      break;
    }
    case 'bathrooms': {
      const s = rect(0, 0, 1500, 2200);
      const l = rect(1600, 0, 2000, 2400);
      room(L, s, int, n.bathS, 'bathroom');
      room(L, l, int, n.bathL, 'bathroom');
      thickenOuterWalls(L, p, 'brick-full');
      opening(L, 'door', 'single-swing', { x: 750, y: -100 }, { x: 750, y: 500 }, { width: 700 });
      opening(L, 'door', 'single-swing', { x: 2600, y: -100 }, { x: 2600, y: 500 }, { width: 700 });
      against(L, 'shower-zone', s, 'top', 750, { w: 1500, d: 900 });
      at(L, 'glass-partition', 750, s.y1 - 900, 0, { w: 1500 });
      against(L, 'wc', s, 'left', 700);
      against(L, 'basin-wall', s, 'right', 700, { z: 650 });
      against(L, 'shower-zone', l, 'top', l.x0 + 1000, { w: 2000, d: 1000 });
      at(L, 'glass-partition', l.x0 + 1000, l.y1 - 1000, 0, { w: 2000 });
      against(L, 'wc', l, 'left', 750);
      against(L, 'basin-counter', l, 'right', 800, { w: 1000 });
      against(L, 'mirror-cabinet', l, 'right', 800, { z: 1150 });
      break;
    }
    case 'condo': {
      const liv = rect(0, 0, 3500, 5000);
      const bed = rect(3600, 2000, 3000, 3000);
      const bath = rect(3600, 0, 1800, 1900);
      room(L, liv, int, n.living, 'living');
      room(L, bed, int, n.bed, 'bedroom');
      room(L, bath, int, n.bath, 'bathroom');
      thickenOuterWalls(L, p, 'brick-full');
      opening(L, 'door', 'single-swing', { x: 600, y: -100 }, { x: 600, y: 500 }, { width: 900 });
      opening(L, 'door', 'single-swing', { x: 3550, y: 2600 }, { x: 4000, y: 2600 }, { width: 800 });
      opening(L, 'door', 'sliding', { x: 3550, y: 1100 }, { x: 4000, y: 1100 }, { width: 700 });
      opening(L, 'window', 'sliding-4', { x: 1750, y: 5100 }, { x: 1750, y: 4500 }, { width: 2400, height: 2100, sill: 100 });
      opening(L, 'window', 'sliding-2', { x: 5100, y: 5100 }, { x: 5100, y: 4500 }, { width: 1500, height: 1200, sill: 900 });
      against(L, 'kitchen-base', liv, 'left', 1600, { w: 1200 });
      against(L, 'kitchen-sink', liv, 'left', 2650, { w: 900 });
      against(L, 'kitchen-hob', liv, 'left', 3500, { w: 800 });
      against(L, 'fridge', liv, 'left', 4400 - 30);
      against(L, 'kitchen-wall', liv, 'left', 2650, { w: 2600, z: 1450 });
      against(L, 'sofa-3', liv, 'right', 3500);
      at(L, 'coffee-table', 2000, 3500, 90);
      against(L, 'shoe-cabinet', liv, 'bottom', 1700);
      against(L, 'bed', bed, 'right', 3500, { params: { size: '5ft' } });
      against(L, 'bedside-table', bed, 'right', 3500 - 800 - 260);
      against(L, 'wardrobe', bed, 'left', 3500, { w: 1800 });
      against(L, 'wc', bath, 'right', 600);
      against(L, 'basin-wall', bath, 'bottom', 4200, { z: 650 });
      against(L, 'shower-zone', bath, 'top', bath.x1 - 450, { w: 900, d: 900 });
      L.mep.push(createMep('exhaust-fan', { x: bath.x0 + 600, y: bath.y0 + 900 }));
      break;
    }
    case 'house': {
      const liv = rect(0, 0, 4500, 5000);
      const kit = rect(0, 5100, 3000, 3000);
      const din = rect(3100, 5100, 1400, 3000);
      const b1 = rect(4600, 4100, 3500, 4000);
      const b2 = rect(4600, 0, 3500, 3000);
      const ba1 = rect(4600, 3100, 1700, 900);
      const ba2 = rect(6400, 3100, 1700, 900);
      room(L, liv, int, n.living, 'living');
      room(L, kit, int, n.kitchen, 'kitchen');
      room(L, din, int, n.dining, 'dining');
      room(L, b1, int, n.master, 'master-bedroom');
      room(L, b2, int, n.bed2, 'bedroom');
      room(L, ba1, int, n.bath, 'bathroom');
      room(L, ba2, int, n.bath2, 'bathroom');
      thickenOuterWalls(L, p, 'aac-200');
      opening(L, 'door', 'double-swing', { x: 2250, y: -110 }, { x: 2250, y: 500 }, { width: 1600 });
      opening(L, 'opening', 'void', { x: 1500, y: 5050 }, { x: 1500, y: 5500 }, { width: 1200, height: 2100 });
      opening(L, 'door', 'single-swing', { x: 4550, y: 6000 }, { x: 5000, y: 6000 }, { width: 800 });
      opening(L, 'door', 'single-swing', { x: 4550, y: 1500 }, { x: 5000, y: 1500 }, { width: 800 });
      opening(L, 'door', 'sliding', { x: 5500, y: 4050 }, { x: 5500, y: 3500 }, { width: 700 });
      opening(L, 'door', 'sliding', { x: 7300, y: 3050 }, { x: 7300, y: 3500 }, { width: 700 });
      opening(L, 'window', 'sliding-4', { x: -110, y: 2500 }, { x: 500, y: 2500 }, { width: 2400, height: 1500, sill: 600 });
      opening(L, 'window', 'sliding-2', { x: 6350, y: 8210 }, { x: 6350, y: 7600 }, { width: 1500, height: 1200, sill: 900 });
      opening(L, 'window', 'sliding-2', { x: 6350, y: -110 }, { x: 6350, y: 500 }, { width: 1500, height: 1200, sill: 900 });
      opening(L, 'window', 'sliding-2', { x: 1500, y: 8210 }, { x: 1500, y: 7600 }, { width: 1200, height: 1100, sill: 1000 });
      opening(L, 'window', 'sliding-2', { x: 3800, y: 8210 }, { x: 3800, y: 7600 }, { width: 1000, height: 1200, sill: 900 });
      for (const ba of [ba1, ba2]) L.mep.push(createMep('exhaust-fan', { x: (ba.x0 + ba.x1) / 2, y: (ba.y0 + ba.y1) / 2 }));
      against(L, 'sofa-3', liv, 'left', 2500);
      at(L, 'coffee-table', 1600, 2500, 90);
      against(L, 'tv-cabinet', liv, 'right', 2500, { w: 1800 });
      against(L, 'kitchen-base', kit, 'top', 700, { w: 1200 });
      against(L, 'kitchen-sink', kit, 'top', 1750, { w: 900 });
      against(L, 'kitchen-hob', kit, 'left', 6500);
      against(L, 'fridge', kit, 'right', 7500);
      at(L, 'dining-table', 3800, 6650, 90, { w: 1600, d: 900 });
      against(L, 'bed', b1, 'right', 6100, { params: { size: '6ft' } });
      against(L, 'wardrobe', b1, 'left', 6100, { w: 2000 });
      against(L, 'bed', b2, 'right', 1500, { params: { size: '5ft' } });
      against(L, 'wardrobe', b2, 'left', 1500, { w: 1800 });
      break;
    }
  }
  tagItems(p);
  for (const e of enhancers) e(id, p, lang);
  return p;
}
