import type {
  BoqSettings,
  DimStyle,
  Layer,
  ProjectSettings,
  SnapSettings,
  ViewStyle,
  WallPreset,
} from './types';

export const DEFAULT_LAYERS: Layer[] = [
  ['A-WALL', 'ผนัง', 'Walls', '#1f2937', 0.5],
  ['A-DOOR', 'ประตู', 'Doors', '#9a3412', 0.25],
  ['A-WIND', 'หน้าต่าง', 'Windows', '#0e7490', 0.25],
  ['A-FURN', 'เฟอร์นิเจอร์', 'Furniture', '#4d7c0f', 0.18],
  ['A-FIXT', 'สุขภัณฑ์', 'Sanitary fixtures', '#0369a1', 0.18],
  ['A-FLOR', 'ลายพื้น', 'Floor patterns', '#78716c', 0.13],
  ['A-CLNG', 'ฝ้าเพดาน', 'Ceiling', '#7c3aed', 0.18],
  ['A-STRS', 'บันได', 'Stairs', '#92400e', 0.25],
  ['S-COLS', 'เสา', 'Columns', '#111827', 0.7],
  ['S-BEAM', 'คาน', 'Beams', '#374151', 0.18],
  ['E-POWR', 'เต้ารับไฟฟ้า', 'Power outlets', '#b91c1c', 0.18],
  ['E-LITE', 'แสงสว่าง', 'Lighting', '#ca8a04', 0.18],
  ['E-COMM', 'สื่อสาร (LAN/TV)', 'Communications', '#2563eb', 0.18],
  ['M-HVAC', 'ปรับอากาศ', 'HVAC', '#0891b2', 0.18],
  ['P-PLMB', 'ประปา/สุขาภิบาล', 'Plumbing', '#1d4ed8', 0.18],
  ['A-DIMS', 'เส้นบอกขนาด', 'Dimensions', '#334155', 0.15],
  ['A-ANNO', 'ข้อความ/สัญลักษณ์', 'Annotation', '#334155', 0.15],
  ['A-GRID', 'เส้นกริดอาคาร', 'Structural grid', '#64748b', 0.13],
  ['A-SITE', 'ผังบริเวณ', 'Site', '#15803d', 0.18],
  ['REF', 'ภาพอ้างอิง', 'Underlay', '#94a3b8', 0.13],
].map(([code, th, en, color, lw]) => ({
  id: `layer-${code}`,
  code: code as string,
  name: { th: th as string, en: en as string },
  color: color as string,
  visible: true,
  locked: false,
  printable: (code as string) !== 'REF',
  lineweight: lw as number,
}));

export const layerId = (code: string) => `layer-${code}`;

export const DEFAULT_WALL_PRESETS: WallPreset[] = [
  { id: 'brick-half', name: { th: 'อิฐมอญครึ่งแผ่น ฉาบสองด้าน', en: 'Half-brick clay brick, plastered' }, thickness: 100, cutHatch: 'brick', materialId: 'mat-brick', kind: 'interior' },
  { id: 'brick-full', name: { th: 'อิฐมอญเต็มแผ่น', en: 'Full-brick clay brick' }, thickness: 200, cutHatch: 'brick', materialId: 'mat-brick', kind: 'exterior' },
  { id: 'aac-75', name: { th: 'อิฐมวลเบา 7.5 ซม. ฉาบ', en: '7.5 cm AAC block, plastered' }, thickness: 100, cutHatch: 'block', materialId: 'mat-aac', kind: 'interior' },
  { id: 'aac-100', name: { th: 'อิฐมวลเบา 10 ซม. ฉาบ', en: '10 cm AAC block, plastered' }, thickness: 120, cutHatch: 'block', materialId: 'mat-aac', kind: 'interior' },
  { id: 'aac-200', name: { th: 'อิฐมวลเบา 20 ซม. (ผนังภายนอก)', en: '20 cm AAC block (exterior)' }, thickness: 220, cutHatch: 'block', materialId: 'mat-aac', kind: 'exterior' },
  { id: 'drywall', name: { th: 'ผนังเบายิปซัมโครงเหล็ก', en: 'Drywall, gypsum on steel studs' }, thickness: 100, cutHatch: 'insulation', materialId: 'mat-gypsum', kind: 'partition' },
  { id: 'concrete-150', name: { th: 'ผนังคอนกรีต 15 ซม.', en: 'Concrete wall 150' }, thickness: 150, cutHatch: 'concrete', materialId: 'mat-concrete', kind: 'exterior' },
  { id: 'concrete-200', name: { th: 'ผนังคอนกรีต 20 ซม.', en: 'Concrete wall 200' }, thickness: 200, cutHatch: 'concrete', materialId: 'mat-concrete', kind: 'exterior' },
];

export const DEFAULT_DIM_STYLE: DimStyle = {
  textHeight: 2.5,
  terminator: 'tick',
  tickSize: 2.5,
  arrowSize: 3,
  extOffset: 1.5,
  extBeyond: 2,
  textGap: 1,
  rowSpacing: 7,
};

export const DEFAULT_SNAP: SnapSettings = {
  grid: true,
  endpoint: true,
  midpoint: true,
  face: true,
  perpendicular: true,
  angle: true,
  angleStep: 15,
  objects: true,
};

export const DEFAULT_BOQ: BoqSettings = {
  tileWaste: 0.1,
  tileWasteDiagonal: 0.15,
  wallpaperRollW: 530,
  wallpaperRollL: 10000,
  wallpaperEfficiency: 0.85,
  curtainFullness: 2.2,
  curtainSideExtension: 250,
};

export function defaultSettings(): ProjectSettings {
  return {
    displayUnit: 'm',
    precision: 2,
    dimStyle: { ...DEFAULT_DIM_STYLE },
    gridSize: 100,
    snap: { ...DEFAULT_SNAP },
    projection: 'first',
    northAngle: 90,
    wallPresets: DEFAULT_WALL_PRESETS.map((p) => ({ ...p, name: { ...p.name } })),
    lint: {},
    btuPerSqm: 800,
    boq: { ...DEFAULT_BOQ },
    nudge: 10,
    nudgeBig: 100,
    planScale: 50,
    splitOnCross: true,
  };
}

export function defaultViewStyle(over: Partial<ViewStyle> = {}): ViewStyle {
  return {
    mode: 'line',
    hiddenLines: 'hide',
    showHatch: true,
    showMep: true,
    showDims: true,
    autoAnnotate: true,
    ...over,
  };
}

export const SCALES = [10, 20, 25, 50, 75, 100, 200] as const;
