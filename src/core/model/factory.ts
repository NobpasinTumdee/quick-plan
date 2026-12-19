import { DEFAULT_MATERIALS } from '../../catalog/materials';
import { DEFAULT_LAYERS, defaultSettings, defaultViewStyle } from './defaults';
import { newId } from './ids';
import type { Level, Project, ViewDef } from './types';

export function createLevel(name: string, elevation = 0, over: Partial<Level> = {}): Level {
  return {
    id: newId('lvl'),
    name,
    elevation,
    height: 3000,
    slabThickness: 150,
    defaultCeilingHeight: 2600,
    cutPlaneHeight: 1200,
    nodes: [],
    walls: [],
    openings: [],
    rooms: [],
    items: [],
    structure: [],
    stairs: [],
    mep: [],
    wires: [],
    annotations: [],
    ...over,
  };
}

export function planViewFor(level: Level, scale = 50): ViewDef {
  return { id: `view-plan-${level.id}`, kind: 'plan', levelId: level.id, name: level.name, scale, style: defaultViewStyle() };
}

export function createProject(name: string, levelName = 'ชั้น 1'): Project {
  const now = new Date().toISOString();
  const level = createLevel(levelName);
  return {
    schemaVersion: 1,
    id: newId('prj'),
    name,
    createdAt: now,
    updatedAt: now,
    meta: {},
    settings: defaultSettings(),
    levels: [level],
    materials: DEFAULT_MATERIALS.map((m) => ({ ...m, name: { ...m.name } })),
    layers: DEFAULT_LAYERS.map((l) => ({ ...l, name: { ...l.name } })),
    customCatalog: [],
    views: [planViewFor(level)],
    sheets: [],
    assets: [],
    lintIgnores: [],
  };
}

import type { Room, RoomType, Vec2 } from './types';

export const ROOM_DEFAULTS: Record<RoomType, { floor: string; ceiling: string; floorOffset: number; ceilingH?: number }> = {
  bedroom: { floor: 'mat-laminate', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  'master-bedroom': { floor: 'mat-laminate', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  'kids-bedroom': { floor: 'mat-laminate', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  bathroom: { floor: 'mat-floor-tile-anti', ceiling: 'mat-ceiling-moisture', floorOffset: -50, ceilingH: 2400 },
  wc: { floor: 'mat-floor-tile-anti', ceiling: 'mat-ceiling-moisture', floorOffset: -50, ceilingH: 2400 },
  living: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  dining: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  kitchen: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-moisture', floorOffset: 0 },
  study: { floor: 'mat-laminate', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  laundry: { floor: 'mat-floor-tile-anti', ceiling: 'mat-ceiling-moisture', floorOffset: -20 },
  'walk-in-closet': { floor: 'mat-laminate', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  corridor: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  balcony: { floor: 'mat-floor-tile-anti', ceiling: 'mat-ceiling-moisture', floorOffset: -50, ceilingH: 2400 },
  storage: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
  garage: { floor: 'mat-screed', ceiling: 'mat-ceiling-gypsum', floorOffset: -100 },
  other: { floor: 'mat-floor-tile', ceiling: 'mat-ceiling-gypsum', floorOffset: 0 },
};

export function createRoom(seed: Vec2, name: string, roomType: RoomType, ceilingHeight = 2600): Room {
  const d = ROOM_DEFAULTS[roomType];
  return {
    id: newId('room'),
    name,
    roomType,
    boundary: { mode: 'auto', seed: { x: Math.round(seed.x), y: Math.round(seed.y) } },
    floorMaterialId: d.floor,
    floorOffset: d.floorOffset,
    ceiling: { height: d.ceilingH ?? ceilingHeight, type: 'flat', drops: [], materialId: d.ceiling },
    skirting: roomType === 'bathroom' || roomType === 'wc' ? undefined : { height: 100, materialId: 'mat-wood-light' },
    sunExposure: 'none',
    checklist: {},
  };
}
