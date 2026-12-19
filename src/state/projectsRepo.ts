import type { Project } from '../core/model/types';

/**
 * Project repository. Phase 1–4: in-memory only. Replaced by IndexedDB persistence in Phase 5 (persistence.ts).
 */
const mem = new Map<string, Project>();

export const projectsRepo = {
  async list(): Promise<{ id: string; name: string; updatedAt: string }[]> {
    return [...mem.values()].map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt }));
  },
  async get(id: string): Promise<Project | undefined> {
    return mem.get(id);
  },
  async put(p: Project): Promise<void> {
    mem.set(p.id, p);
  },
  async remove(id: string): Promise<void> {
    mem.delete(id);
  },
};
