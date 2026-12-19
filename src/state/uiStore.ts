import { create } from 'zustand';
import type { Id, Vec2 } from '../core/model/types';
import type { SnapResult } from '../core/geometry/snap';

export type ToolId =
  | 'select'
  | 'hand'
  | 'wall'
  | 'room'
  | 'door'
  | 'window'
  | 'opening'
  | 'furniture'
  | 'column'
  | 'beam'
  | 'stair'
  | 'dimension'
  | 'measure'
  | 'text'
  | 'leader'
  | 'mep'
  | 'wire'
  | 'section'
  | 'elevation'
  | 'underlay';

export type ViewTab = 'plan' | 'rcp' | 'elevations' | 'sections' | 'ortho3' | '3d' | 'sheets';
export type LeftTab = 'objects' | 'library' | 'checks' | 'tables';
export type LocationLine = 'center' | 'left' | 'right';

export interface Camera {
  /** screen px per model mm */
  zoom: number;
  /** screen position of model origin */
  panX: number;
  panY: number;
}

export interface ToolOptions {
  wallPresetId: string;
  wallThickness: number;
  wallKind: 'exterior' | 'interior' | 'partition';
  locationLine: LocationLine;
  roomMode: 'rect' | 'polygon';
  roomWallPresetId: string;
  doorType: string;
  doorWidth: number;
  windowType: string;
  windowWidth: number;
  windowHeight: number;
  windowSill: number;
  openingType: 'void' | 'arch';
  catalogId: string | null;
  dimMode: 'aligned' | 'horizontal' | 'vertical' | 'chain' | 'angular' | 'radius' | 'level' | 'grid';
  mepKind: string;
  /** MEP tool in wiring mode (click switch → light) */
  mepWiring: boolean;
  columnShape: 'rect' | 'round';
  stairKind: 'straight' | 'L' | 'U';
}

export interface Guide {
  id: string;
  axis: 'x' | 'y';
  /** model coordinate */
  value: number;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

interface UiState {
  levelId: Id | null;
  viewTab: ViewTab;
  activeViewId: Id | null;
  leftTab: LeftTab;
  selection: Id[];
  hover: Id | null;
  tool: ToolId;
  toolOptions: ToolOptions;
  camera: Camera;
  viewport: { w: number; h: number };
  cursor: Vec2 | null;
  snap: SnapResult | null;
  showGrid: boolean;
  guides: Guide[];
  /** bumps whenever a tool wants its overlay re-rendered */
  toolTick: number;
  spaceDown: boolean;
  altDown: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  toasts: Toast[];
  dialog: { kind: string; payload?: unknown } | null;
  contextMenu: { x: number; y: number; model: Vec2 } | null;
  paletteOpen: boolean;
  highlight: Id[];

  set: (p: Partial<UiState>) => void;
  setTool: (t: ToolId) => void;
  setToolOptions: (p: Partial<ToolOptions>) => void;
  select: (ids: Id[], additive?: boolean) => void;
  clearSelection: () => void;
  setCamera: (c: Partial<Camera>) => void;
  tick: () => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 1;

export const useUi = create<UiState>((set, get) => ({
  levelId: null,
  viewTab: 'plan',
  activeViewId: null,
  leftTab: 'objects',
  selection: [],
  hover: null,
  tool: 'select',
  toolOptions: {
    wallPresetId: 'brick-half',
    wallThickness: 100,
    wallKind: 'interior',
    locationLine: 'center',
    roomMode: 'rect',
    roomWallPresetId: 'brick-half',
    doorType: 'single-swing',
    doorWidth: 800,
    windowType: 'sliding-2',
    windowWidth: 1200,
    windowHeight: 1100,
    windowSill: 900,
    openingType: 'void',
    catalogId: null,
    dimMode: 'aligned',
    mepKind: 'outlet',
    mepWiring: false,
    columnShape: 'rect',
    stairKind: 'straight',
  },
  camera: { zoom: 0.12, panX: 200, panY: 600 },
  viewport: { w: 800, h: 600 },
  cursor: null,
  snap: null,
  showGrid: true,
  guides: [],
  toolTick: 0,
  spaceDown: false,
  altDown: false,
  leftCollapsed: false,
  rightCollapsed: false,
  toasts: [],
  dialog: null,
  contextMenu: null,
  paletteOpen: false,
  highlight: [],

  set: (p) => set(p),
  setTool: (tool) => set({ tool, toolTick: get().toolTick + 1 }),
  setToolOptions: (p) => set({ toolOptions: { ...get().toolOptions, ...p }, toolTick: get().toolTick + 1 }),
  select: (ids, additive) => {
    if (!additive) return set({ selection: [...new Set(ids)] });
    const cur = new Set(get().selection);
    for (const id of ids) {
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
    }
    set({ selection: [...cur] });
  },
  clearSelection: () => set({ selection: [] }),
  setCamera: (c) => set({ camera: { ...get().camera, ...c } }),
  tick: () => set({ toolTick: get().toolTick + 1 }),
  toast: (text, kind = 'info') => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), 3500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

// ---------- camera math (pure) ----------
export const toScreen = (c: Camera, p: Vec2): Vec2 => ({ x: p.x * c.zoom + c.panX, y: -p.y * c.zoom + c.panY });
export const toModel = (c: Camera, s: Vec2): Vec2 => ({ x: (s.x - c.panX) / c.zoom, y: -(s.y - c.panY) / c.zoom });

export function zoomAt(c: Camera, screen: Vec2, factor: number, min = 0.005, max = 20): Camera {
  const zoom = Math.min(max, Math.max(min, c.zoom * factor));
  const m = toModel(c, screen);
  return { zoom, panX: screen.x - m.x * zoom, panY: screen.y + m.y * zoom };
}

export function fitBounds(
  b: { minX: number; minY: number; maxX: number; maxY: number },
  vw: number,
  vh: number,
  margin = 60,
  /** smallest extent fitted (model mm; sheets in paper mm pass a small value) */
  minSize = 1000,
): Camera {
  const w = Math.max(b.maxX - b.minX, minSize);
  const h = Math.max(b.maxY - b.minY, minSize);
  const zoom = Math.min((vw - margin * 2) / w, (vh - margin * 2) / h);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { zoom, panX: vw / 2 - cx * zoom, panY: vh / 2 + cy * zoom };
}
