import type { Tool } from './types';

/** Pan is handled by the canvas itself when this tool is active. */
export class HandTool implements Tool {
  id = 'hand' as const;
  cursor = 'grab';
}
