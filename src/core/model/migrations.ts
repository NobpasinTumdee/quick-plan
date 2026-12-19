import type { Project } from './types';

export const CURRENT_SCHEMA = 1;

export class NewerSchemaError extends Error {
  constructor(public found: number) {
    super(`newer-schema:${found}`);
  }
}

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

/** migrations[n] upgrades a document from schemaVersion n to n+1. */
const migrations: Record<number, Migration> = {
  // 1: (doc) => ({ ...doc, schemaVersion: 2, ... }),
};

/**
 * Bring a raw document up to the current schema. Documents without a version are treated as v1.
 * Documents from a newer app version are refused (NewerSchemaError) so nothing is silently lost.
 */
export function migrate(raw: unknown): Project {
  if (!raw || typeof raw !== 'object') throw new Error('not-a-project');
  let doc = { ...(raw as Record<string, unknown>) };
  let v = typeof doc.schemaVersion === 'number' ? doc.schemaVersion : 1;
  if (v > CURRENT_SCHEMA) throw new NewerSchemaError(v);
  while (v < CURRENT_SCHEMA) {
    const m = migrations[v];
    if (!m) throw new Error(`no-migration:${v}`);
    doc = m(doc);
    v = doc.schemaVersion as number;
  }
  doc.schemaVersion = CURRENT_SCHEMA;
  return doc as unknown as Project;
}
