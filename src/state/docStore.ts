import { create } from 'zustand';
import { applyPatches, enablePatches, produceWithPatches, setAutoFreeze } from 'immer';
import type { Id, Level, Project } from '../core/model/types';
import { type HistoryEntry, mergeEntries, pushBounded } from './history';

enablePatches();
setAutoFreeze(true);

/** A command mutates the immer draft of the project. Every document edit must go through one. */
export interface Command {
  label: string;
  run: (doc: Project) => void;
}

interface DocState {
  doc: Project | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** open transaction (continuous drag) merged into a single history step */
  txn: HistoryEntry | null;
  readOnly: boolean;
  /** increments on every document change (used by autosave) */
  version: number;

  load: (doc: Project) => void;
  unload: () => void;
  apply: (cmd: Command) => void;
  begin: (label: string) => void;
  commit: () => void;
  cancel: () => void;
  undo: () => void;
  redo: () => void;
  setReadOnly: (v: boolean) => void;
}

export const useDoc = create<DocState>((set, get) => ({
  doc: null,
  past: [],
  future: [],
  txn: null,
  readOnly: false,
  version: 0,

  load: (doc) => set({ doc, past: [], future: [], txn: null, version: 0 }),
  unload: () => set({ doc: null, past: [], future: [], txn: null }),

  apply: (cmd) => {
    const { doc, txn, readOnly } = get();
    if (!doc || readOnly) return;
    const [next, patches, inverse] = produceWithPatches(doc, (d: Project) => {
      cmd.run(d);
      d.updatedAt = new Date().toISOString();
    });
    if (!patches.length) return;
    if (txn) {
      set({ doc: next, txn: mergeEntries(txn, { patches, inverse }), version: get().version + 1 });
    } else {
      const entry: HistoryEntry = { label: cmd.label, patches, inverse, time: Date.now() };
      set({ doc: next, past: pushBounded(get().past, entry), future: [], version: get().version + 1 });
    }
  },

  begin: (label) => {
    if (get().txn) get().commit();
    set({ txn: { label, patches: [], inverse: [], time: Date.now() } });
  },

  commit: () => {
    const { txn } = get();
    if (!txn) return;
    if (!txn.patches.length) {
      set({ txn: null });
      return;
    }
    set({ txn: null, past: pushBounded(get().past, txn), future: [] });
  },

  cancel: () => {
    const { txn, doc } = get();
    if (!txn || !doc) {
      set({ txn: null });
      return;
    }
    const reverted = txn.inverse.length ? applyPatches(doc, txn.inverse) : doc;
    set({ doc: reverted, txn: null, version: get().version + 1 });
  },

  undo: () => {
    const { past, doc, txn } = get();
    if (txn) get().commit();
    if (!doc || !past.length) return;
    const entry = get().past[get().past.length - 1];
    const prev = applyPatches(get().doc!, entry.inverse);
    set({ doc: prev, past: get().past.slice(0, -1), future: [...get().future, entry], version: get().version + 1 });
    void past;
  },

  redo: () => {
    const { future, doc } = get();
    if (!doc || !future.length) return;
    const entry = future[future.length - 1];
    const next = applyPatches(doc, entry.patches);
    set({ doc: next, future: future.slice(0, -1), past: pushBounded(get().past, entry), version: get().version + 1 });
  },

  setReadOnly: (v) => set({ readOnly: v }),
}));

// ---------- helpers ----------
export const getDoc = (): Project => {
  const d = useDoc.getState().doc;
  if (!d) throw new Error('no document loaded');
  return d;
};

export function findLevel(doc: Project, levelId: Id): Level {
  return doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];
}

export const apply = (label: string, run: (doc: Project) => void) => useDoc.getState().apply({ label, run });
