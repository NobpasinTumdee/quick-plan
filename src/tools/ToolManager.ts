import type { Tool } from './types';
import type { ToolId } from '../state/uiStore';
import { useUi } from '../state/uiStore';
import { SelectTool } from './SelectTool';
import { HandTool } from './HandTool';
import { WallTool } from './WallTool';
import { RoomTool } from './RoomTool';

const registry = new Map<ToolId, Tool>();

export function registerTool(t: Tool): void {
  registry.set(t.id, t);
}

registerTool(new SelectTool());
registerTool(new HandTool());
registerTool(new WallTool());
registerTool(new RoomTool());

export function getTool(id: ToolId): Tool {
  return registry.get(id) ?? registry.get('select')!;
}

export function hasTool(id: ToolId): boolean {
  return registry.has(id);
}

let current: ToolId = 'select';

/** Switch tools, letting the old tool commit or discard its pending work. */
export function switchTool(id: ToolId): void {
  if (!registry.has(id)) return;
  if (current !== id) {
    registry.get(current)?.deactivate?.();
    current = id;
    registry.get(id)?.activate?.();
  }
  useUi.getState().setTool(id);
}

useUi.subscribe((s) => {
  if (s.tool !== current && registry.has(s.tool)) {
    registry.get(current)?.deactivate?.();
    current = s.tool;
    registry.get(current)?.activate?.();
  }
});
