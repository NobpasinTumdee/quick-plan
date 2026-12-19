import type { DictKey } from '../i18n';
import type { ToolId } from '../state/uiStore';

export interface ToolDef {
  id: ToolId;
  key: string;
  shift?: boolean;
  icon: string;
  label: DictKey;
  group: number;
}

/** Floating toolbar layout (groups separated like the spec: V H | W R | D N O | F | M T | P | S E). */
export const TOOL_DEFS: ToolDef[] = [
  { id: 'select', key: 'v', icon: '↖', label: 'tool.select', group: 0 },
  { id: 'hand', key: 'h', icon: '✋', label: 'tool.hand', group: 0 },
  { id: 'wall', key: 'w', icon: '▭', label: 'tool.wall', group: 1 },
  { id: 'room', key: 'r', icon: '⬚', label: 'tool.room', group: 1 },
  { id: 'door', key: 'd', icon: '◜', label: 'tool.door', group: 2 },
  { id: 'window', key: 'n', icon: '▤', label: 'tool.window', group: 2 },
  { id: 'opening', key: 'o', icon: '⊓', label: 'tool.opening', group: 2 },
  { id: 'furniture', key: 'f', icon: '🛏', label: 'tool.furniture', group: 3 },
  { id: 'column', key: 'c', icon: '■', label: 'tool.column', group: 3 },
  { id: 'stair', key: 's', shift: true, icon: '⊟', label: 'tool.stair', group: 3 },
  { id: 'dimension', key: 'm', icon: '↔', label: 'tool.dimension', group: 4 },
  { id: 'measure', key: 'm', shift: true, icon: '📏', label: 'tool.measure', group: 4 },
  { id: 'text', key: 't', icon: 'T', label: 'tool.text', group: 4 },
  { id: 'leader', key: 't', shift: true, icon: '↗', label: 'tool.leader', group: 4 },
  { id: 'mep', key: 'p', icon: '⏻', label: 'tool.mep', group: 5 },
  { id: 'section', key: 's', icon: '⊘', label: 'tool.section', group: 6 },
  { id: 'elevation', key: 'e', icon: '◈', label: 'tool.elevation', group: 6 },
];
