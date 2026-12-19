import { z } from 'zod';
import type { Project } from './types';

/**
 * Structural validation of an imported project. Entity records are checked for the fields the app relies on;
 * unknown extra fields are kept (forward compatibility within a schema version).
 */
const id = z.string().min(1);
const num = z.number().finite();
const vec = z.object({ x: num, y: num });
const loose = <T extends z.ZodRawShape>(shape: T) => z.looseObject(shape);

const wall = loose({ id, a: id, b: id, thickness: num, layerId: z.string() });
const node = loose({ id, x: num, y: num });
const opening = loose({ id, wallId: id, category: z.enum(['door', 'window', 'opening']), type: z.string(), offset: num, width: num, height: num, sill: num });
const room = loose({ id, name: z.string(), roomType: z.string(), boundary: loose({ mode: z.enum(['auto', 'manual']) }) });
const item = loose({ id, catalogId: z.string(), x: num, y: num, z: num, rotation: num, w: num, d: num, h: num, params: z.record(z.string(), z.unknown()) });
const level = loose({
  id,
  name: z.string(),
  elevation: num,
  height: num,
  nodes: z.array(node),
  walls: z.array(wall),
  openings: z.array(opening),
  rooms: z.array(room),
  items: z.array(item),
  structure: z.array(loose({ id })),
  stairs: z.array(loose({ id })),
  mep: z.array(loose({ id, kind: z.string(), x: num, y: num, z: num })),
  wires: z.array(loose({ id })),
  annotations: z.array(loose({ id, kind: z.string() })),
});

export const projectSchema = loose({
  schemaVersion: z.literal(1),
  id,
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  settings: loose({ displayUnit: z.enum(['mm', 'cm', 'm']), planScale: num }),
  levels: z.array(level).min(1),
  materials: z.array(loose({ id, name: loose({ th: z.string(), en: z.string() }) })),
  layers: z.array(loose({ id, code: z.string() })),
  customCatalog: z.array(loose({ id })),
  views: z.array(loose({ id, kind: z.string() })),
  sheets: z.array(loose({ id })),
  assets: z.array(loose({ id, mime: z.string() })),
  lintIgnores: z.array(z.string()),
});

export function validateProject(doc: unknown): { ok: true; project: Project } | { ok: false; error: string } {
  const r = projectSchema.safeParse(doc);
  if (r.success) return { ok: true, project: doc as Project };
  const issue = r.error.issues[0];
  return { ok: false, error: `${issue.path.join('.')}: ${issue.message}` };
}

export { vec as vecSchema };
