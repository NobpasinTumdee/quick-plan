import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { create } from 'zustand';
import type { Project } from '../core/model/types';
import { migrate } from '../core/model/migrations';
import { newId } from '../core/model/ids';

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: string;
  createdAt: string;
  thumbnail?: Blob;
  sizeBytes: number;
  lastExportedAt?: string;
  /** set when the doc changed after the last export */
  dirtySinceExport?: boolean;
}

export interface Snapshot {
  key?: number;
  projectId: string;
  createdAt: string;
  label: string;
  auto: boolean;
  doc: Project;
}

interface QpDB extends DBSchema {
  projects: { key: string; value: ProjectMeta };
  docs: { key: string; value: Project };
  assets: { key: string; value: { id: string; projectId: string; mime: string; blob: Blob } };
  snapshots: { key: number; value: Snapshot; indexes: { byProject: string } };
  library: { key: string; value: { id: string; kind: 'item' | 'material'; data: unknown } };
}

let dbp: Promise<IDBPDatabase<QpDB>> | null = null;
export function db(): Promise<IDBPDatabase<QpDB>> {
  if (!dbp)
    dbp = openDB<QpDB>('quickplan', 1, {
      upgrade(d) {
        d.createObjectStore('projects', { keyPath: 'id' });
        d.createObjectStore('docs');
        d.createObjectStore('assets', { keyPath: 'id' });
        const s = d.createObjectStore('snapshots', { keyPath: 'key', autoIncrement: true });
        s.createIndex('byProject', 'projectId');
        d.createObjectStore('library', { keyPath: 'id' });
      },
    });
  return dbp;
}

const MAX_AUTO_SNAPSHOTS = 20;

function sizeOf(p: Project): number {
  return new Blob([JSON.stringify(p)]).size;
}

export const repo = {
  async list(): Promise<ProjectMeta[]> {
    const all = await (await db()).getAll('projects');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async meta(id: string): Promise<ProjectMeta | undefined> {
    return (await db()).get('projects', id);
  },
  async get(id: string): Promise<Project | undefined> {
    const raw = await (await db()).get('docs', id);
    return raw ? migrate(raw) : undefined;
  },
  /** Save document + meta in one transaction. */
  async save(p: Project, extra: Partial<ProjectMeta> = {}): Promise<void> {
    const d = await db();
    const tx = d.transaction(['projects', 'docs'], 'readwrite');
    const prev = await tx.objectStore('projects').get(p.id);
    const meta: ProjectMeta = {
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      thumbnail: prev?.thumbnail,
      sizeBytes: sizeOf(p),
      lastExportedAt: p.lastExportedAt ?? prev?.lastExportedAt,
      dirtySinceExport: prev ? true : false,
      ...extra,
    };
    await tx.objectStore('docs').put(p, p.id);
    await tx.objectStore('projects').put(meta);
    await tx.done;
  },
  async setThumbnail(id: string, blob: Blob): Promise<void> {
    const d = await db();
    const m = await d.get('projects', id);
    if (m) await d.put('projects', { ...m, thumbnail: blob });
  },
  async rename(id: string, name: string): Promise<void> {
    const p = await repo.get(id);
    if (!p) return;
    p.name = name;
    p.updatedAt = new Date().toISOString();
    await repo.save(p);
  },
  async duplicate(id: string, name: string): Promise<string | undefined> {
    const p = await repo.get(id);
    const m = await repo.meta(id);
    if (!p) return;
    const now = new Date().toISOString();
    const copy: Project = { ...structuredClone(p), id: newId('prj'), name, createdAt: now, updatedAt: now, lastExportedAt: undefined };
    await repo.save(copy, { thumbnail: m?.thumbnail, dirtySinceExport: false });
    for (const a of await repo.assetsOf(id)) await repo.putAsset(copy.id, a.id, a.mime, a.blob);
    return copy.id;
  },
  async remove(id: string): Promise<void> {
    const d = await db();
    const tx = d.transaction(['projects', 'docs', 'assets', 'snapshots'], 'readwrite');
    await tx.objectStore('projects').delete(id);
    await tx.objectStore('docs').delete(id);
    for (const a of await tx.objectStore('assets').getAll()) if (a.projectId === id) await tx.objectStore('assets').delete(a.id);
    for (const k of await tx.objectStore('snapshots').index('byProject').getAllKeys(id)) await tx.objectStore('snapshots').delete(k);
    await tx.done;
  },
  async markExported(id: string): Promise<void> {
    const d = await db();
    const m = await d.get('projects', id);
    if (m) await d.put('projects', { ...m, lastExportedAt: new Date().toISOString(), dirtySinceExport: false });
  },
  // assets
  async putAsset(projectId: string, id: string, mime: string, blob: Blob): Promise<void> {
    await (await db()).put('assets', { id, projectId, mime, blob });
  },
  async getAsset(id: string): Promise<Blob | undefined> {
    return (await (await db()).get('assets', id))?.blob;
  },
  async assetsOf(projectId: string): Promise<{ id: string; mime: string; blob: Blob }[]> {
    return (await (await db()).getAll('assets')).filter((a) => a.projectId === projectId);
  },
  // snapshots
  async addSnapshot(p: Project, label: string, auto: boolean): Promise<void> {
    const d = await db();
    await d.add('snapshots', { projectId: p.id, createdAt: new Date().toISOString(), label, auto, doc: structuredClone(p) });
    if (auto) {
      const list = (await d.getAllFromIndex('snapshots', 'byProject', p.id)).filter((s) => s.auto);
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const s of list.slice(0, Math.max(0, list.length - MAX_AUTO_SNAPSHOTS))) await d.delete('snapshots', s.key!);
    }
  },
  async snapshots(projectId: string): Promise<Snapshot[]> {
    const l = await (await db()).getAllFromIndex('snapshots', 'byProject', projectId);
    return l.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async deleteSnapshot(key: number): Promise<void> {
    await (await db()).delete('snapshots', key);
  },
};

// ---------- save status ----------
export interface SaveStatus {
  state: 'idle' | 'saving' | 'saved' | 'error';
  at: number | null;
  error?: string;
  /** another tab has this project open */
  lockedElsewhere: boolean;
}
export const useSaveStatus = create<SaveStatus>(() => ({ state: 'idle', at: null, lockedElsewhere: false }));

// ---------- storage ----------
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}
