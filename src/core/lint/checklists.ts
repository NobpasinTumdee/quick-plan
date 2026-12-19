import type { Item, Lang2, MepPoint, Project, Room, RoomType } from '../model/types';
import { BATHS, BEDROOMS, L2, LevelCtx, isOutlet, isSwitch, type LintIssue } from './context';
import { runLint } from './runLint';
import { bedsideOutlets } from './rules';
import { itemTransform } from '../scene/solids';
import { dist } from '../geometry/vec';

export interface CheckCtx {
  lc: LevelCtx;
  room: Room;
  issues: LintIssue[];
  items: Item[];
  mep: MepPoint[];
}

export interface ChecklistItem {
  id: string;
  section: string;
  label: Lang2;
  /** auto items: true = done, false = not done, null = not applicable */
  auto?: (c: CheckCtx) => boolean | null;
}

export interface Checklist {
  id: string;
  roomTypes: RoomType[];
  sections: { id: string; title: Lang2 }[];
  items: ChecklistItem[];
}

const noIssue = (rule: string | string[]) => (c: CheckCtx) => {
  const rules = Array.isArray(rule) ? rule : [rule];
  const ids = new Set([c.room.id, ...c.items.map((i) => i.id), ...c.mep.map((m) => m.id), ...c.lc.openingsOf(c.room).map((o) => o.o.id)]);
  return !c.issues.some((i) => rules.includes(i.ruleId) && i.entityIds.some((e) => ids.has(e)));
};
const has = (c: CheckCtx, ...ids: string[]) => c.items.some((i) => ids.includes(i.catalogId));
const hasCat = (c: CheckCtx, ...cats: string[]) => c.items.some((i) => cats.includes(c.lc.catalog(i)?.category ?? ''));
const hasMep = (c: CheckCtx, f: (m: MepPoint) => boolean) => c.mep.some(f);
const m = (id: string, section: string, th: string, en: string): ChecklistItem => ({ id, section, label: L2(th, en) });
const a = (id: string, section: string, th: string, en: string, auto: ChecklistItem['auto']): ChecklistItem => ({ id, section, label: L2(th, en), auto });

const bedHead = (it: Item) => itemTransform(it).p2({ x: 0, y: -it.d / 2 });
const near = (c: CheckCtx, target: { x: number; y: number }, r: number, f: (m: MepPoint) => boolean) => c.mep.some((x) => f(x) && dist(x, target) <= r);

const switchByDoor = noIssue('USE-SWITCH-DOOR');

export const BEDROOM_CHECKLIST: Checklist = {
  id: 'bedroom',
  roomTypes: BEDROOMS,
  sections: [
    { id: 'A', title: L2('ก. ขนาดและโครงสร้าง', 'A. Size and structure') },
    { id: 'B', title: L2('ข. ประตูหน้าต่าง', 'B. Openings') },
    { id: 'C', title: L2('ค. เฟอร์นิเจอร์', 'C. Furniture') },
    { id: 'D', title: L2('ง. ระยะใช้งาน', 'D. Usage clearances') },
    { id: 'E', title: L2('จ. ไฟฟ้าและแสงสว่าง', 'E. Electrical and lighting') },
    { id: 'F', title: L2('ฉ. ปรับอากาศและระบายอากาศ', 'F. Air-conditioning and ventilation') },
    { id: 'H', title: L2('ซ. วัสดุตกแต่ง', 'H. Interior finishes') },
    { id: 'I', title: L2('ฌ. ชุดแบบที่ควรมี', 'I. Drawing set') },
  ],
  items: [
    a('bed-area', 'A', 'พื้นที่ ≥ 8 ตร.ม. ด้านแคบ ≥ 2.50 ม. (กฎกระทรวง 55 ข้อ 20)', 'Area ≥ 8 m², shortest side ≥ 2.50 m (MR 55 cl. 20)', noIssue('LAW-BED-AREA')),
    a('bed-height', 'A', 'ความสูงพื้นถึงพื้น ≥ 2.60 ม. (กฎกระทรวง 55 ข้อ 22)', 'Floor-to-floor ≥ 2.60 m (MR 55 cl. 22)', noIssue('LAW-HEIGHT')),
    a('bed-ceiling', 'A', 'กำหนดความสูงฝ้า / ฝ้าหลุม / ไฟหลืบ', 'Ceiling height / drop ceiling / cove lighting defined', (c) => c.room.ceiling.height > 0),
    a('bed-beam', 'A', 'ไม่มีคานพาดเหนือหัวเตียง', 'No beam above the bed head', (c) => (has(c, 'bed') ? noIssue('USE-BEAM-BED')(c) : null)),
    m('bed-walls', 'A', 'ผนังแต่ละด้าน: ชนิด ความหนา วัสดุผิว', 'Each wall: type, thickness, finish'),
    m('bed-floor', 'A', 'พื้น: วัสดุ ทิศลาย บัว ระดับพื้นเทียบทางเดิน', 'Floor: material, pattern direction, skirting, level vs corridor'),
    a('bed-door', 'B', 'ประตูกว้าง ≥ 0.80 ม. และวงเปิดไม่ชนสิ่งใด', 'Door ≥ 0.80 m and its swing hits nothing', (c) => noIssue(['USE-DOOR-WIDTH', 'USE-DOOR-SWING'])(c)),
    a('bed-vent', 'B', 'ช่องเปิดสู่ภายนอก ≥ 10% หรือมีระบบระบายอากาศ (กฎกระทรวง 39)', 'Openings to outside ≥ 10% or mechanical ventilation (MR 39)', noIssue('LAW-VENT')),
    m('bed-windows', 'B', 'หน้าต่าง: ความสูงขอบล่าง ทิศ (แดดบ่าย) มุ้งลวด เหล็กดัด', 'Windows: sill, orientation (afternoon sun), screens, grilles'),
    a('bed-win-blocked', 'B', 'หน้าต่างไม่ถูกเฟอร์นิเจอร์สูงบัง', 'Windows not blocked by tall furniture', noIssue('USE-WINDOW-BLOCKED')),
    m('bed-curtain', 'B', 'ผ้าม่าน / กล่องม่าน', 'Curtains / curtain box'),
    a('bed-furniture', 'C', 'เตียง โต๊ะข้างเตียง ตู้เสื้อผ้า', 'Bed, bedside tables, wardrobe', (c) => has(c, 'bed', 'bunk-bed', 'kids-bed') && has(c, 'bedside-table') && has(c, 'wardrobe', 'walkin-shelving')),
    m('bed-extra', 'C', 'โต๊ะเครื่องแป้ง โต๊ะทำงาน ทีวี ที่นั่ง พรม กระจกเต็มตัว ตะกร้าผ้า ที่เก็บกระเป๋า', 'Dressing table, desk, TV, seating, rug, full-length mirror, laundry basket, luggage'),
    a('bed-walkway', 'D', 'ทางเดินรอบเตียง ≥ 0.60 ม.', 'Walkway around the bed ≥ 0.60 m', (c) => (has(c, 'bed') ? noIssue('USE-BED-WALKWAY')(c) : null)),
    a('bed-wardrobe-front', 'D', 'หน้าตู้: บานเปิด ≥ 0.90 / บานเลื่อน ≥ 0.60 ม.', 'In front of wardrobe: hinged ≥ 0.90 / sliding ≥ 0.60 m', (c) => (has(c, 'wardrobe', 'chest-of-drawers') ? noIssue('USE-WARDROBE-FRONT')(c) : null)),
    a('bed-chair', 'D', 'หลังเก้าอี้ ≥ 0.75 ม.', 'Behind the chair ≥ 0.75 m', (c) => (has(c, 'desk', 'dressing-table') ? noIssue('USE-CHAIR-BACK')(c) : null)),
    a('bed-collide', 'D', 'ไม่มีเฟอร์นิเจอร์ชนกัน และวงเปิดประตูไม่ชน', 'No collisions and no door-swing clashes', noIssue(['USE-COLLISION', 'USE-DOOR-SWING'])),
    a('bed-switch-door', 'E', 'สวิตช์ข้างประตูฝั่งมือจับ', 'Switch beside the door', switchByDoor),
    a('bed-2way', 'E', 'สวิตช์ 2 ทางที่หัวเตียง', 'Two-way switch at the bed head', (c) => {
      const beds = c.items.filter((i) => i.catalogId === 'bed');
      return beds.length ? beds.some((b) => near(c, bedHead(b), b.w / 2 + 900, (x) => x.kind === 'switch-2way')) : null;
    }),
    a('bed-bedside-outlets', 'E', 'เต้ารับข้างเตียงทั้งสองข้าง', 'Bedside outlets on both sides', (c) => {
      const beds = c.items.filter((i) => i.catalogId === 'bed');
      return beds.length ? beds.every((b) => bedsideOutlets(c.lc, b).ok) : null;
    }),
    a('bed-desk-outlet', 'E', 'เต้ารับที่โต๊ะทำงาน/โต๊ะเครื่องแป้ง', 'Desk / dressing-table outlet', (c) => {
      const tables = c.items.filter((i) => ['desk', 'dressing-table'].includes(i.catalogId));
      return tables.length ? tables.every((t) => near(c, t, Math.max(t.w, t.d) / 2 + 600, (x) => isOutlet(x.kind))) : null;
    }),
    a('bed-tv', 'E', 'เต้ารับทีวี + จุด LAN/TV', 'TV outlet + LAN/TV point', (c) => {
      const tvs = c.items.filter((i) => i.catalogId === 'tv');
      return tvs.length ? tvs.every((t) => near(c, t, 1200, (x) => x.kind === 'tv' || x.kind === 'lan')) : null;
    }),
    a('bed-ac-outlet', 'E', 'เต้ารับแอร์แยกวงจร', 'Dedicated AC outlet', (c) => (hasMep(c, (x) => x.kind === 'ac-indoor') ? hasMep(c, (x) => x.kind === 'outlet-ac') : null)),
    a('bed-outlet-blocked', 'E', 'เต้ารับไม่ถูกเฟอร์นิเจอร์บัง', 'No outlet blocked by furniture', noIssue('USE-OUTLET-BLOCKED')),
    m('bed-lights', 'E', 'ไฟหลัก ไฟหลืบ ไฟอ่านหนังสือ ไฟตู้ ไฟกลางคืน Wi-Fi ม่านไฟฟ้า เครื่องตรวจจับควัน', 'Main light, cove, reading, wardrobe and night lights, Wi-Fi, motorised curtain, smoke detector'),
    a('bed-btu', 'F', 'BTU แอร์ ≥ ค่าประมาณ (ประมาณการ)', 'AC BTU ≥ estimate (estimate)', (c) => (hasMep(c, (x) => x.kind === 'ac-indoor') ? noIssue('USE-BTU')(c) : null)),
    a('bed-ac-airflow', 'F', 'ลมแอร์ไม่เป่าตรงหัวเตียง', 'AC airflow not aimed at the bed head', (c) => {
      const ac = c.mep.filter((x) => x.kind === 'ac-indoor');
      const beds = c.items.filter((i) => i.catalogId === 'bed');
      if (!ac.length || !beds.length) return null;
      return !ac.some((u) => beds.some((b) => dist(u, bedHead(b)) < 900));
    }),
    m('bed-cdu', 'F', 'ตำแหน่งคอยล์ร้อน + แนวท่อน้ำทิ้ง', 'Condensing unit location + condensate drain route'),
    m('bed-fan', 'F', 'พัดลมเพดาน: ระยะใบพัดถึงพื้น', 'Ceiling fan: blade clearance'),
    m('bed-palette', 'H', 'โทนสี/วัสดุ ผนังหัวเตียง ผ้าม่าน โคมไฟ', 'Palette, headboard wall, curtains, light fittings'),
    a('bed-set-elev', 'I', 'รูปด้านภายใน A–D และรูปตัดอย่างน้อย 1 รูป', 'Interior elevations A–D and at least one section', (c) => c.lc.project.views.filter((v) => v.kind === 'elevation' && v.roomId === c.room.id).length >= 4 && c.lc.project.views.some((v) => v.kind === 'section')),
    a('bed-set-ortho', 'I', 'ภาพฉาย 3 ด้านของงานบิวท์อิน', '3-view drawings of built-ins', (c) => c.lc.project.views.some((v) => v.kind === 'ortho3')),
    m('bed-set-plans', 'I', 'แปลนเฟอร์นิเจอร์ แปลนพื้น แปลนฝ้า แปลนไฟฟ้า + สัญลักษณ์ ตาราง BOQ', 'Furniture, floor, ceiling and electrical plans + legend, schedules, BOQ'),
  ],
};

export const BATHROOM_CHECKLIST: Checklist = {
  id: 'bathroom',
  roomTypes: BATHS,
  sections: [
    { id: 'A', title: L2('ก. กฎหมายและขนาด', 'A. Regulations and size') },
    { id: 'B', title: L2('ข. สุขภัณฑ์และงานระบบ', 'B. Fixtures and services') },
    { id: 'C', title: L2('ค. รายละเอียด', 'C. Details') },
  ],
  items: [
    a('bath-law', 'A', 'ขนาด ความสูง ≥ 2.00 ม. การระบายอากาศ ความลาดพื้น (กฎกระทรวง 39 ข้อ 9)', 'Size, height ≥ 2.00 m, ventilation, floor slope (MR 39 cl. 9)', noIssue('LAW-BATH')),
    a('bath-wc', 'B', 'ระยะรอบชักโครก', 'Toilet clearances', (c) => (has(c, 'wc') ? noIssue(['BATH-WC-FRONT', 'BATH-WC-SIDE'])(c) : null)),
    a('bath-shower', 'B', 'มีโซนอาบน้ำ', 'Shower zone', (c) => has(c, 'shower-zone', 'bathtub')),
    a('bath-drain', 'B', 'มีท่อระบายน้ำที่พื้น', 'Floor drain', (c) => hasMep(c, (x) => x.kind === 'floor-drain')),
    a('bath-heater', 'B', 'เต้ารับเครื่องทำน้ำอุ่น', 'Water-heater outlet', (c) => (has(c, 'shower-zone', 'bathtub') ? hasMep(c, (x) => x.kind === 'outlet-heater' || x.kind === 'water-heater') : null)),
    a('bath-fan', 'B', 'พัดลมดูดอากาศ', 'Exhaust fan', (c) => hasMep(c, (x) => x.kind === 'exhaust-fan')),
    a('bath-switch', 'B', 'สวิตช์ข้างประตู', 'Switch beside the door', switchByDoor),
    m('bath-zoning', 'C', 'แยกส่วนเปียก/แห้ง ระดับพื้นห้องน้ำ/ที่อาบน้ำ', 'Wet/dry zoning, floor levels'),
    m('bath-tiles', 'C', 'กระเบื้องผนัง (ความสูง)', 'Wall tiles (height)'),
    m('bath-extras', 'C', 'ไฟกันน้ำ ราวจับ ช่องวางของ จุดน้ำร้อน/เย็น/ทิ้ง/อากาศ', 'Waterproof lighting, grab bars, niches, hot/cold/waste/vent points'),
  ],
};

const generic = (id: string, types: RoomType[], title: Lang2, autoItems: ChecklistItem[], manual: [string, string, string][]): Checklist => ({
  id,
  roomTypes: types,
  sections: [
    { id: 'A', title: L2('ก. ตรวจอัตโนมัติ', 'A. Automatic checks') },
    { id: 'B', title },
  ],
  items: [...autoItems, ...manual.map(([i, th, en]) => m(i, 'B', th, en))],
});

const outletsAtLeast = (n: number) => (c: CheckCtx) => c.mep.filter((x) => isOutlet(x.kind)).length >= n;

export const CHECKLISTS: Checklist[] = [
  BEDROOM_CHECKLIST,
  BATHROOM_CHECKLIST,
  generic(
    'living',
    ['living', 'dining'],
    L2('ข. รายการที่ต้องตรวจเอง', 'B. Manual items'),
    [
      a('liv-vent', 'A', 'ช่องเปิดสู่ภายนอก ≥ 10%', 'Openings to outside ≥ 10%', noIssue('LAW-VENT')),
      a('liv-switch', 'A', 'สวิตช์ข้างประตู', 'Switch beside the door', switchByDoor),
      a('liv-outlets', 'A', 'เต้ารับอย่างน้อย 2 จุด', 'At least 2 outlets', outletsAtLeast(2)),
      a('liv-sofa', 'A', 'ระยะโซฟาถึงโต๊ะกลาง', 'Sofa to coffee table', (c) => (has(c, 'sofa-2', 'sofa-3', 'sofa-l') ? noIssue('USE-SOFA-TABLE')(c) : null)),
      a('liv-collide', 'A', 'ไม่มีเฟอร์นิเจอร์ชนกัน', 'No furniture collisions', noIssue('USE-COLLISION')),
    ],
    [
      ['liv-tv', 'ผนังทีวี เต้ารับ + จุด TV/LAN', 'TV wall, outlet + TV/LAN point'],
      ['liv-light', 'ไฟหลัก ไฟตกแต่ง', 'Main and accent lighting'],
      ['liv-curtain', 'ผ้าม่าน', 'Curtains'],
    ],
  ),
  generic(
    'kitchen',
    ['kitchen'],
    L2('ข. รายการที่ต้องตรวจเอง', 'B. Manual items'),
    [
      a('kit-aisle', 'A', 'ทางเดินในครัว ≥ 0.90 ม.', 'Kitchen aisle ≥ 0.90 m', noIssue('USE-KITCHEN-AISLE')),
      a('kit-fridge', 'A', 'พื้นที่หน้าตู้เย็น/เครื่องใช้', 'Space in front of appliances', noIssue('USE-APPLIANCE-FRONT')),
      a('kit-outlets', 'A', 'เต้ารับเหนือเคาน์เตอร์อย่างน้อย 2 จุด', 'At least 2 counter outlets', outletsAtLeast(2)),
      a('kit-switch', 'A', 'สวิตช์ข้างประตู', 'Switch beside the door', (c) => (c.lc.openingsOf(c.room).some((o) => o.o.category === 'door') ? switchByDoor(c) : null)),
    ],
    [
      ['kit-triangle', 'สามเหลี่ยมการทำงาน ซิงค์–เตา–ตู้เย็น', 'Work triangle sink–hob–fridge'],
      ['kit-hood', 'เครื่องดูดควัน + ท่อ', 'Cooker hood + duct'],
      ['kit-water', 'จุดน้ำดี/น้ำทิ้ง/แก๊ส', 'Water / waste / gas points'],
    ],
  ),
  generic(
    'study',
    ['study'],
    L2('ข. รายการที่ต้องตรวจเอง', 'B. Manual items'),
    [
      a('st-vent', 'A', 'ช่องเปิดสู่ภายนอก ≥ 10%', 'Openings to outside ≥ 10%', noIssue('LAW-VENT')),
      a('st-chair', 'A', 'หลังเก้าอี้ ≥ 0.75 ม.', 'Behind the chair ≥ 0.75 m', noIssue('USE-CHAIR-BACK')),
      a('st-outlet', 'A', 'เต้ารับที่โต๊ะทำงาน', 'Desk outlet', (c) => (has(c, 'desk') ? hasMep(c, (x) => isOutlet(x.kind)) : null)),
      a('st-switch', 'A', 'สวิตช์ข้างประตู', 'Switch beside the door', switchByDoor),
    ],
    [
      ['st-light', 'แสงสว่างบนโต๊ะทำงาน', 'Task lighting'],
      ['st-lan', 'จุด LAN / Wi-Fi', 'LAN / Wi-Fi point'],
    ],
  ),
  generic(
    'laundry',
    ['laundry'],
    L2('ข. รายการที่ต้องตรวจเอง', 'B. Manual items'),
    [
      a('ld-front', 'A', 'พื้นที่หน้าเครื่องซักผ้า ≥ 0.90 ม.', 'Space in front of the washer ≥ 0.90 m', noIssue('USE-APPLIANCE-FRONT')),
      a('ld-outlet', 'A', 'เต้ารับกันน้ำ', 'Weatherproof outlet', (c) => (hasCat(c, 'laundry', 'appliance') ? hasMep(c, (x) => x.kind === 'outlet-wp') : null)),
      a('ld-drain', 'A', 'ท่อระบายน้ำที่พื้น', 'Floor drain', (c) => hasMep(c, (x) => x.kind === 'floor-drain' || x.kind === 'waste')),
    ],
    [
      ['ld-water', 'จุดน้ำดี', 'Water point'],
      ['ld-dry', 'ที่ตากผ้า / ราวแขวน', 'Drying area / rail'],
    ],
  ),
];

export function checklistFor(type: RoomType): Checklist | undefined {
  return CHECKLISTS.find((c) => c.roomTypes.includes(type));
}

export type ItemState = 'done' | 'todo' | 'na';
export interface EvaluatedItem {
  item: ChecklistItem;
  state: ItemState;
  auto: boolean;
}
export interface EvaluatedChecklist {
  list: Checklist;
  items: EvaluatedItem[];
  /** 0..100 over applicable items */
  progress: number;
}

export function evaluateChecklist(p: Project, levelId: string, roomId: string, issues?: LintIssue[]): EvaluatedChecklist | null {
  const level = p.levels.find((l) => l.id === levelId);
  const room = level?.rooms.find((r) => r.id === roomId);
  if (!level || !room) return null;
  const list = checklistFor(room.roomType);
  if (!list) return null;
  const lc = new LevelCtx(p, level);
  const all = issues ?? runLint(p).issues;
  const c: CheckCtx = { lc, room, issues: all.filter((i) => i.levelId === levelId), items: lc.itemsIn(room), mep: lc.mepIn(room) };
  const items = list.items.map((item): EvaluatedItem => {
    const manual = room.checklist[item.id];
    if (item.auto) {
      if (manual === 'na') return { item, state: 'na', auto: true };
      const v = item.auto(c);
      return { item, state: v === null ? 'na' : v ? 'done' : 'todo', auto: true };
    }
    return { item, state: manual === 'done' ? 'done' : manual === 'na' ? 'na' : 'todo', auto: false };
  });
  const applicable = items.filter((i) => i.state !== 'na');
  const progress = applicable.length ? Math.round((applicable.filter((i) => i.state === 'done').length / applicable.length) * 100) : 100;
  return { list, items, progress };
}

export { isSwitch };
