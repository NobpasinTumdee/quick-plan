import type { Material } from '../core/model/types';

const m = (
  id: string,
  th: string,
  en: string,
  color: string,
  category: Material['category'],
  hatch: Material['hatch'] = 'none',
  extra: Partial<Material> = {},
): Material => ({ id, name: { th, en }, color, opacity: 1, render: 'opaque', hatch, category, ...extra });

/** Built-in materials. Ids are stable (referenced by catalog items and templates). */
export const DEFAULT_MATERIALS: Material[] = [
  // walls
  m('mat-paint-white', 'สีทาผนังขาว', 'White paint', '#f4f2ee', 'wall'),
  m('mat-paint-warm', 'สีทาผนังโทนอุ่น', 'Warm paint', '#e9dfcf', 'wall'),
  m('mat-paint-sage', 'สีทาผนังเขียวเซจ', 'Sage paint', '#c9d3bf', 'wall'),
  m('mat-wallpaper', 'วอลเปเปอร์', 'Wallpaper', '#d8cdb8', 'wall'),
  m('mat-brick', 'อิฐมอญฉาบปูน', 'Clay brick, plastered', '#c9a58a', 'wall', 'none', { cutHatch: 'brick' }),
  m('mat-aac', 'อิฐมวลเบาฉาบปูน', 'AAC block, plastered', '#d9d6cf', 'wall', 'none', { cutHatch: 'block' }),
  m('mat-gypsum', 'ผนังเบายิปซัม', 'Gypsum drywall', '#ecebe7', 'wall', 'none', { cutHatch: 'insulation' }),
  m('mat-concrete', 'คอนกรีต', 'Concrete', '#b9b9b4', 'wall', 'none', { cutHatch: 'concrete' }),
  m('mat-wall-tile', 'กระเบื้องผนัง', 'Wall tile', '#e6eef0', 'wall', 'tile-grid'),
  m('mat-panel-fabric', 'แผงหุ้มผ้า', 'Upholstered panel', '#9a8f80', 'fabric'),
  // floors
  m('mat-floor-tile', 'กระเบื้องพื้น 60×60', 'Floor tile 60×60', '#e3ddd3', 'floor', 'tile-grid'),
  m('mat-floor-tile-anti', 'กระเบื้องกันลื่น 30×30', 'Anti-slip tile 30×30', '#cfd6d8', 'floor', 'tile-grid'),
  m('mat-laminate', 'พื้นลามิเนตลายไม้', 'Laminate (wood look)', '#c49a6c', 'floor', 'wood'),
  m('mat-spc', 'พื้น SPC', 'SPC flooring', '#b8936a', 'floor', 'wood'),
  m('mat-screed', 'พื้นปูนขัดมัน', 'Polished cement', '#a9aaa6', 'floor'),
  m('mat-slab', 'พื้นคอนกรีตเสริมเหล็ก', 'RC slab', '#b4b4b0', 'floor', 'none', { cutHatch: 'concrete' }),
  // ceiling
  m('mat-ceiling-gypsum', 'ฝ้ายิปซัมฉาบเรียบ', 'Gypsum ceiling', '#fafafa', 'ceiling'),
  m('mat-ceiling-moisture', 'ฝ้ายิปซัมกันชื้น', 'Moisture-resistant ceiling', '#f1f5f6', 'ceiling'),
  // furniture
  m('mat-wood-light', 'ไม้สีอ่อน', 'Light wood', '#d6b48c', 'furniture', 'wood'),
  m('mat-wood-dark', 'ไม้สีเข้ม', 'Dark wood', '#7a5434', 'furniture', 'wood'),
  m('mat-laminate-white', 'ลามิเนตขาว', 'White laminate', '#f0efeb', 'furniture'),
  m('mat-laminate-grey', 'ลามิเนตเทา', 'Grey laminate', '#a8a9a6', 'furniture'),
  m('mat-fabric-grey', 'ผ้าสีเทา', 'Grey fabric', '#8e9196', 'fabric'),
  m('mat-fabric-beige', 'ผ้าสีเบจ', 'Beige fabric', '#cdbfa6', 'fabric'),
  m('mat-mattress', 'ที่นอน', 'Mattress', '#f3f1ea', 'fabric'),
  m('mat-bedding', 'ผ้าปูที่นอน', 'Bedding', '#e8e4da', 'fabric'),
  m('mat-leather', 'หนัง', 'Leather', '#6b4a35', 'fabric'),
  m('mat-rug', 'พรม', 'Rug', '#b8a58a', 'fabric'),
  m('mat-ceramic', 'เซรามิกขาว', 'White ceramic', '#fbfbfb', 'other'),
  m('mat-stone', 'หินท็อป', 'Stone top', '#d9d6d0', 'other'),
  m('mat-steel', 'สแตนเลส', 'Stainless steel', '#bfc3c7', 'metal'),
  m('mat-black-metal', 'เหล็กพ่นสีดำ', 'Black metal', '#2e3033', 'metal'),
  m('mat-aluminium', 'อะลูมิเนียม', 'Aluminium', '#c7cbd0', 'metal'),
  m('mat-plastic-white', 'พลาสติกขาว', 'White plastic', '#f2f2f2', 'other'),
  m('mat-appliance', 'เครื่องใช้ไฟฟ้า', 'Appliance finish', '#dcdfe2', 'metal'),
  m('mat-screen', 'จอภาพ', 'Screen', '#1c1d20', 'other'),
  m('mat-plant', 'ต้นไม้', 'Plant', '#6f9a5b', 'other'),
  m('mat-car', 'รถยนต์', 'Car body', '#8796a8', 'metal'),
  // glass
  m('mat-glass', 'กระจกใส', 'Clear glass', '#bfe3f0', 'glass', 'glass', { opacity: 0.25, render: 'glass' }),
  m('mat-glass-frosted', 'กระจกฝ้า', 'Frosted glass', '#dfeef3', 'glass', 'glass', { opacity: 0.55, render: 'translucent' }),
  m('mat-mirror', 'กระจกเงา', 'Mirror', '#cfdce3', 'glass', 'glass'),
  m('mat-curtain', 'ผ้าม่าน', 'Curtain fabric', '#d8cbb5', 'fabric', 'none', { opacity: 0.85, render: 'translucent' }),
  m('mat-door-wood', 'บานประตูไม้', 'Wooden door leaf', '#b88a5e', 'furniture', 'wood'),
  m('mat-frame-wood', 'วงกบไม้', 'Wooden frame', '#9c7048', 'furniture'),
  m('mat-frame-alu', 'วงกบอะลูมิเนียม', 'Aluminium frame', '#9fa4aa', 'metal'),
  m('mat-device', 'หน้ากากอุปกรณ์ไฟฟ้า', 'Device plate', '#ffffff', 'other'),
];

export const MATERIAL_IDS = new Set(DEFAULT_MATERIALS.map((x) => x.id));
