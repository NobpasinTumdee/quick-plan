// Quick Plan document model. All lengths are integer millimetres.

export type Id = string;
export type Mm = number;
export interface Vec2 {
  x: Mm;
  y: Mm;
}
export interface Vec3 {
  x: Mm;
  y: Mm;
  z: Mm;
}

export type DisplayUnit = 'mm' | 'cm' | 'm';
export type Lang2 = { th: string; en: string };

export interface Project {
  schemaVersion: 1;
  id: Id;
  name: string;
  createdAt: string;
  updatedAt: string;
  meta: { owner?: string; designer?: string; address?: string; drawingNo?: string; notes?: string };
  settings: ProjectSettings;
  levels: Level[];
  materials: Material[];
  layers: Layer[];
  customCatalog: CustomItemDef[];
  views: ViewDef[];
  sheets: Sheet[];
  assets: AssetRef[];
  lintIgnores: string[];
  lastExportedAt?: string;
}

export interface AssetRef {
  id: Id;
  name: string;
  mime: string;
  /** present only while serialised inside a .json export (data URL); in IndexedDB the blob lives in the assets store */
  dataUrl?: string;
}

export interface Level {
  id: Id;
  name: string;
  elevation: Mm;
  height: Mm;
  slabThickness: Mm;
  defaultCeilingHeight: Mm;
  cutPlaneHeight: Mm;
  nodes: WallNode[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  items: Item[];
  structure: StructElement[];
  stairs: Stair[];
  mep: MepPoint[];
  wires: Wire[];
  annotations: Annotation[];
  underlay?: Underlay;
}

export interface Underlay {
  assetId: Id;
  /** mm per image pixel */
  scale: number;
  rotation: number;
  offset: Vec2;
  opacity: number;
  locked: boolean;
}

export interface WallNode {
  id: Id;
  x: Mm;
  y: Mm;
}

export type WallKind = 'exterior' | 'interior' | 'partition';

export interface Wall {
  id: Id;
  a: Id;
  b: Id;
  thickness: Mm;
  height: Mm | 'level';
  baseOffset: Mm;
  kind: WallKind;
  presetId: string;
  finishLeft: WallFinish;
  finishRight: WallFinish;
  layerId: Id;
  locked?: boolean;
}

export interface WallFinish {
  materialId: Id;
  toHeight?: Mm;
  baseMaterialId?: Id;
}

export type DoorType =
  | 'single-swing'
  | 'double-swing'
  | 'unequal-double'
  | 'sliding'
  | 'sliding-double'
  | 'pocket'
  | 'bifold'
  | 'folding'
  | 'barn'
  | 'glass-swing';
export type WindowType =
  | 'sliding-2'
  | 'sliding-3'
  | 'sliding-4'
  | 'casement'
  | 'casement-double'
  | 'awning'
  | 'fixed'
  | 'louver'
  | 'bay'
  | 'corner';
export type OpeningCategory = 'door' | 'window' | 'opening';
export type OpeningType = DoorType | WindowType | 'void' | 'arch';

export interface CurtainSpec {
  type: 'pinch-pleat' | 'wave' | 'roller' | 'venetian' | 'sheer-blackout';
  extend: Mm;
  box: boolean;
  fullness: number;
}

export interface Opening {
  id: Id;
  wallId: Id;
  category: OpeningCategory;
  type: OpeningType;
  offset: Mm;
  width: Mm;
  height: Mm;
  sill: Mm;
  hinge?: 'start' | 'end';
  opensTo?: 'left' | 'right';
  swingAngle?: number;
  frame: { width: Mm; depth: Mm; materialId: Id };
  leafCount: 1 | 2 | 3 | 4;
  glassMaterialId?: Id;
  params: Record<string, number | string | boolean>;
  curtain?: CurtainSpec;
  tag: string;
  layerId: Id;
}

export type RoomType =
  | 'bedroom'
  | 'master-bedroom'
  | 'kids-bedroom'
  | 'bathroom'
  | 'wc'
  | 'living'
  | 'dining'
  | 'kitchen'
  | 'study'
  | 'laundry'
  | 'walk-in-closet'
  | 'corridor'
  | 'balcony'
  | 'storage'
  | 'garage'
  | 'other';

export interface DropCeiling {
  id: Id;
  polygon: Vec2[];
  height: Mm;
}

export interface Room {
  id: Id;
  name: string;
  roomType: RoomType;
  boundary: { mode: 'auto'; seed: Vec2 } | { mode: 'manual'; polygon: Vec2[] };
  floorMaterialId: Id;
  floorOffset: Mm;
  floorPattern?: { tileW: Mm; tileH: Mm; angle: number; origin: Vec2; grout: Mm };
  ceiling: {
    height: Mm;
    type: 'flat' | 'drop' | 'tray' | 'exposed';
    drops: DropCeiling[];
    materialId: Id;
    coveLight?: boolean;
  };
  skirting?: { height: Mm; materialId: Id };
  mechanicalVentilation?: boolean;
  sunExposure?: 'none' | 'morning' | 'afternoon';
  topFloor?: boolean;
  floorSlope?: number;
  checklist: Record<string, 'done' | 'na'>;
  tagPosition?: Vec2;
}

export type ParamValue = number | string | boolean;
export type ParamArray = ParamValue[];
export type ItemParams = Record<string, ParamValue | ParamArray>;

export interface Item {
  id: Id;
  catalogId: string;
  x: Mm;
  y: Mm;
  z: Mm;
  rotation: number;
  mirrored: boolean;
  w: Mm;
  d: Mm;
  h: Mm;
  params: ItemParams;
  materialOverrides?: Record<string, Id>;
  opacity?: number;
  label?: string;
  tag?: string;
  hostId?: Id;
  wallMount?: { wallId: Id; side: 'left' | 'right' };
  layerId: Id;
  locked?: boolean;
  hidden?: boolean;
  groupId?: Id;
}

export interface StructElement {
  id: Id;
  kind: 'column-rect' | 'column-round' | 'beam';
  /** column: centre; beam: start */
  a: Vec2;
  /** beam end */
  b?: Vec2;
  w: Mm;
  d: Mm;
  /** column height (or 'level'), beam: depth below soffit... soffit level stored separately */
  h: Mm | 'level';
  /** beam soffit (underside) height above FFL */
  soffit?: Mm;
  rotation: number;
  materialId: Id;
  layerId: Id;
}

export interface Stair {
  id: Id;
  kind: 'straight' | 'L' | 'U';
  origin: Vec2;
  rotation: number;
  width: Mm;
  /** total rise (defaults to level height) */
  rise: Mm;
  riserCount: number;
  tread: Mm;
  /** L/U: number of risers in the first flight */
  firstFlight: number;
  landing: Mm;
  turn: 'left' | 'right';
  materialId: Id;
  layerId: Id;
}

export type MepKind =
  | 'outlet'
  | 'outlet-usb'
  | 'outlet-wp'
  | 'outlet-ac'
  | 'outlet-heater'
  | 'outlet-curtain'
  | 'tv'
  | 'lan'
  | 'switch-1'
  | 'switch-2'
  | 'switch-3'
  | 'switch-2way'
  | 'dimmer'
  | 'light-ceiling'
  | 'downlight'
  | 'cove-light'
  | 'wall-light'
  | 'reading-light'
  | 'night-light'
  | 'wardrobe-light'
  | 'ceiling-fan'
  | 'ac-indoor'
  | 'ac-outdoor'
  | 'exhaust-fan'
  | 'smoke'
  | 'wifi'
  | 'cctv'
  | 'db'
  | 'water-cold'
  | 'water-hot'
  | 'waste'
  | 'floor-drain'
  | 'vent'
  | 'water-heater';

export interface MepPoint {
  id: Id;
  kind: MepKind;
  x: Mm;
  y: Mm;
  z: Mm;
  wallMount?: { wallId: Id; side: 'left' | 'right' };
  rotation: number;
  circuit?: string;
  params: { gang?: 1 | 2 | 3; usb?: boolean; watt?: number; btu?: number; ip?: string; [k: string]: unknown };
  layerId: Id;
}

export interface Wire {
  id: Id;
  from: Id;
  to: Id;
  bulge: number;
}

export type AnchorRef =
  | { t: 'node'; id: Id }
  | { t: 'wallCorner'; wallId: Id; side: 'left' | 'right'; end: 'a' | 'b' }
  | { t: 'wallFace'; wallId: Id; side: 'left' | 'right'; at: number }
  | { t: 'openingEdge'; id: Id; edge: 'start' | 'end' }
  | { t: 'itemPoint'; id: Id; point: 'left' | 'right' | 'front' | 'back' | 'center' }
  | { t: 'free'; p: Vec2 };

export type DimDir = 'aligned' | 'horizontal' | 'vertical';

export type Annotation =
  | { id: Id; kind: 'dim-linear'; a: AnchorRef; b: AnchorRef; dir: DimDir; offset: Mm; text?: string; viewId?: Id; auto?: boolean }
  | { id: Id; kind: 'dim-chain'; anchors: AnchorRef[]; dir: DimDir; offset: Mm; viewId?: Id; auto?: boolean }
  | { id: Id; kind: 'dim-angular'; center: AnchorRef; a: AnchorRef; b: AnchorRef; radius: Mm; viewId?: Id }
  | { id: Id; kind: 'dim-radius'; center: Vec2; r: Mm; angle: number; viewId?: Id }
  | { id: Id; kind: 'level-mark'; p: Vec2; value: Mm; viewId?: Id }
  | { id: Id; kind: 'text'; p: Vec2; text: string; size: number; rotation: number; viewId?: Id }
  | { id: Id; kind: 'leader'; points: Vec2[]; text: string; viewId?: Id }
  | { id: Id; kind: 'north-arrow' | 'scale-bar'; p: Vec2; viewId?: Id }
  | { id: Id; kind: 'grid-line'; label: string; a: Vec2; b: Vec2; viewId?: Id }
  | { id: Id; kind: 'section-marker' | 'elevation-marker'; viewIds: Id[]; p: Vec2; viewId?: Id }
  | { id: Id; kind: 'revision-cloud'; polygon: Vec2[]; note?: string; viewId?: Id };

export type AnnotationKind = Annotation['kind'];

export interface ViewStyle {
  mode: 'line' | 'shaded';
  hiddenLines: 'hide' | 'dashed' | 'show';
  showHatch: boolean;
  showMep: boolean;
  showDims: boolean;
  autoAnnotate: boolean;
}

export type ViewSubject = { type: 'level' | 'room' | 'selection'; ids: Id[] };

export type ViewDef =
  | { id: Id; kind: 'plan' | 'rcp'; levelId: Id; name: string; scale: number; style: ViewStyle }
  | {
      id: Id;
      kind: 'section';
      levelIds: Id[] | 'all';
      name: string;
      /** marker label (e.g. 1, A) */
      tag?: string;
      line: [Vec2, Vec2];
      look: 'left' | 'right';
      depth: Mm | 'infinite';
      scale: number;
      style: ViewStyle;
    }
  | {
      id: Id;
      kind: 'elevation';
      levelIds: Id[] | 'all';
      name: string;
      /** marker label (A–D for interior elevations, N/E/S/W outside) */
      tag?: string;
      origin: Vec2;
      angle: number;
      width?: Mm;
      depth: Mm;
      interior: boolean;
      roomId?: Id;
      scale: number;
      style: ViewStyle;
    }
  | {
      id: Id;
      kind: 'ortho3';
      name: string;
      subject: ViewSubject;
      frontAngle: number;
      projection: 'first' | 'third';
      projectionLines: boolean;
      scale: number;
      style: ViewStyle;
    }
  | { id: Id; kind: 'iso'; name: string; subject: ViewSubject; angle: number; scale: number; style: ViewStyle };

export type ViewKind = ViewDef['kind'];

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1';

export interface Viewport {
  id: Id;
  viewId: Id;
  x: Mm;
  y: Mm;
  scale: number;
  crop?: { x: Mm; y: Mm; w: Mm; h: Mm };
}

export interface Sheet {
  id: Id;
  number: string;
  name: string;
  paper: PaperSize;
  orientation: 'portrait' | 'landscape';
  viewports: Viewport[];
  titleBlock: Record<string, string>;
}

export interface Material {
  id: Id;
  name: Lang2;
  color: string;
  opacity: number;
  render: 'opaque' | 'glass' | 'translucent' | 'wire';
  hatch: HatchId;
  cutHatch?: HatchId;
  category: 'wall' | 'floor' | 'ceiling' | 'furniture' | 'glass' | 'metal' | 'fabric' | 'other';
  /** price per unit for BOQ (optional) */
  code?: string;
}

export type HatchId =
  | 'none'
  | 'solid'
  | 'brick'
  | 'concrete'
  | 'block'
  | 'wood'
  | 'tile-grid'
  | 'insulation'
  | 'earth'
  | 'glass';

export interface Layer {
  id: Id;
  code: string;
  name: Lang2;
  color: string;
  visible: boolean;
  locked: boolean;
  printable: boolean;
  lineweight?: number;
}

export interface WallPreset {
  id: string;
  name: Lang2;
  thickness: Mm;
  cutHatch: HatchId;
  materialId: Id;
  kind: WallKind;
}

export interface DimStyle {
  textHeight: number;
  terminator: 'tick' | 'arrow' | 'dot';
  tickSize: number;
  arrowSize: number;
  extOffset: number;
  extBeyond: number;
  textGap: number;
  rowSpacing: number;
}

export interface SnapSettings {
  grid: boolean;
  endpoint: boolean;
  midpoint: boolean;
  face: boolean;
  perpendicular: boolean;
  angle: boolean;
  angleStep: number;
  objects: boolean;
}

export interface BoqSettings {
  tileWaste: number;
  tileWasteDiagonal: number;
  wallpaperRollW: Mm;
  wallpaperRollL: Mm;
  wallpaperEfficiency: number;
  curtainFullness: number;
  curtainSideExtension: Mm;
}

export interface ProjectSettings {
  displayUnit: DisplayUnit;
  precision: number;
  dimStyle: DimStyle;
  gridSize: Mm;
  snap: SnapSettings;
  projection: 'first' | 'third';
  northAngle: number;
  wallPresets: WallPreset[];
  lint: Record<string, { enabled: boolean; threshold?: number }>;
  btuPerSqm: number;
  boq: BoqSettings;
  nudge: Mm;
  nudgeBig: Mm;
  planScale: number;
  splitOnCross: boolean;
}

// ---------- Catalog ----------
export type CatalogCategory =
  | 'bed'
  | 'storage'
  | 'table'
  | 'seating'
  | 'decor'
  | 'sanitary'
  | 'bath-accessory'
  | 'kitchen'
  | 'appliance'
  | 'laundry'
  | 'outdoor'
  | 'kids'
  | 'window-dressing';

export type ParamDef =
  | { key: string; kind: 'number'; label: Lang2; min?: number; max?: number; step?: number; default: number; length?: boolean }
  | { key: string; kind: 'bool'; label: Lang2; default: boolean }
  | { key: string; kind: 'select'; label: Lang2; options: { value: string; label: Lang2 }[]; default: string }
  | {
      key: string;
      kind: 'list';
      label: Lang2;
      options: { value: string; label: Lang2 }[];
      default: string[];
      /** list length follows another numeric param */
      lengthFrom?: string;
    };

export interface ClearanceDef {
  id: string;
  side: 'front' | 'back' | 'left' | 'right';
  depth: Mm;
  recommended?: Mm;
  /** lint rule id this clearance belongs to */
  rule: string;
  /** optional: only when param matches */
  when?: { key: string; values: ParamValue[] };
  /** width of the zone; default = item side length */
  width?: Mm;
}

export interface SuggestedMep {
  kind: MepKind;
  /** local position relative to item centre (x right, y front) */
  at: Vec2;
  z: Mm;
  note?: Lang2;
}

export type Solid =
  | { kind: 'box'; part: string; min: Vec3; max: Vec3; materialId: Id }
  | { kind: 'cyl'; part: string; center: Vec3; r: Mm; h: Mm; axis: 'x' | 'y' | 'z'; materialId: Id }
  | {
      kind: 'prism';
      part: string;
      profile: Vec2[];
      plane: 'xy' | 'xz' | 'yz';
      from: Mm;
      to: Mm;
      materialId: Id;
    };

export interface CatalogItemDef {
  id: string;
  category: CatalogCategory;
  name: Lang2;
  keywords: string[];
  defaults: { w: Mm; d: Mm; h: Mm; z?: Mm };
  sizePresets?: { label: string; w: Mm; d: Mm; h?: Mm }[];
  params?: ParamDef[];
  mount: 'floor' | 'wall' | 'ceiling' | 'host';
  snapToWall: boolean;
  /** item never collides (rugs) */
  noCollide?: boolean;
  tagPrefix?: string;
  canHost?: { topZ: (p: ResolvedItem) => Mm };
  clearances?: ClearanceDef[];
  suggestedMep?: SuggestedMep[];
  build: (p: ResolvedItem) => Solid[];
  planSymbol?: (p: ResolvedItem) => import('../projection/prim').Prim2D[];
  /** derived quantities (e.g. hanging rail length) */
  quantities?: (p: ResolvedItem) => Record<string, number>;
  /** keeps item sizes consistent when params change (e.g. bed size preset) */
  onParamChange?: (p: ResolvedItem, key: string) => Partial<Pick<Item, 'w' | 'd' | 'h' | 'z'>> | null;
}

/** Item dims + params handed to catalog functions. */
export interface ResolvedItem {
  w: Mm;
  d: Mm;
  h: Mm;
  params: ItemParams;
  materials: Record<string, Id>;
}

export interface SolidTemplate {
  kind: 'box';
  part: string;
  min: [string, string, string];
  max: [string, string, string];
  materialId: Id;
}

export interface CustomItemDef {
  id: string;
  category: CatalogCategory;
  name: Lang2;
  keywords: string[];
  defaults: { w: Mm; d: Mm; h: Mm; z?: Mm };
  sizePresets?: { label: string; w: Mm; d: Mm; h?: Mm }[];
  params?: ParamDef[];
  mount: 'floor' | 'wall' | 'ceiling' | 'host';
  snapToWall: boolean;
  clearances?: ClearanceDef[];
  suggestedMep?: SuggestedMep[];
  solids: SolidTemplate[];
}
