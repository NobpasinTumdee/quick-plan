import { useDoc } from './docStore';
import { repo, useSaveStatus } from './persistence';
import { planThumbnail } from '../io/files';
import type { Project } from '../core/model/types';

const AUTOSAVE_MS = 800;
const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
const THUMB_EVERY_MS = 30 * 1000;

let unsub: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let editingSince: number | null = null;
let lastSnapshot = 0;
let lastThumb = 0;
let channel: BroadcastChannel | null = null;
const tabId = Math.random().toString(36).slice(2);
let currentId: string | null = null;

async function saveNow(): Promise<void> {
  const doc = useDoc.getState().doc;
  if (!doc || useDoc.getState().readOnly) return;
  timer = null;
  useSaveStatus.setState({ state: 'saving' });
  try {
    await repo.save({ ...doc, updatedAt: new Date().toISOString() });
    useSaveStatus.setState({ state: 'saved', at: Date.now(), error: undefined });
    const now = Date.now();
    if (editingSince !== null && now - lastSnapshot >= SNAPSHOT_EVERY_MS && now - editingSince >= SNAPSHOT_EVERY_MS) {
      lastSnapshot = now;
      editingSince = now;
      await repo.addSnapshot(doc, new Date().toLocaleString(), true);
    }
    if (now - lastThumb >= THUMB_EVERY_MS) {
      lastThumb = now;
      void refreshThumbnail(doc);
    }
  } catch (e) {
    useSaveStatus.setState({ state: 'error', error: String(e) });
  }
}

export async function refreshThumbnail(doc: Project): Promise<void> {
  const blob = await planThumbnail(doc);
  if (blob) await repo.setThumbnail(doc.id, blob);
}

/** Start autosave + tab lock for the loaded project. */
export function startSession(projectId: string): void {
  stopSession();
  currentId = projectId;
  lastSnapshot = Date.now();
  lastThumb = 0;
  editingSince = null;
  useSaveStatus.setState({ state: 'saved', at: Date.now(), lockedElsewhere: false });
  unsub = useDoc.subscribe((s, prev) => {
    if (!s.doc || !prev.doc || s.doc.id !== prev.doc.id || s.txn) return;
    const changed = s.doc !== prev.doc || (prev.txn !== null && s.txn === null);
    if (!changed) return;
    if (editingSince === null) editingSince = Date.now();
    if (timer) clearTimeout(timer);
    useSaveStatus.setState({ state: 'saving' });
    timer = setTimeout(() => void saveNow(), AUTOSAVE_MS);
  });
  // multi-tab lock: the first tab to open a project owns it; later tabs become read-only
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('quickplan-lock');
    channel.onmessage = (e: MessageEvent<{ type: string; id: string; tab: string }>) => {
      const m = e.data;
      if (m.id !== currentId || m.tab === tabId) return;
      if (m.type === 'claim' && !useDoc.getState().readOnly) channel?.postMessage({ type: 'held', id: currentId, tab: tabId });
      if (m.type === 'held') {
        useDoc.getState().setReadOnly(true);
        useSaveStatus.setState({ lockedElsewhere: true });
      }
      if (m.type === 'release' && useDoc.getState().readOnly && useSaveStatus.getState().lockedElsewhere) {
        // reload the latest saved copy and take over
        void repo.get(projectId).then((p) => {
          if (p && currentId === projectId) {
            useDoc.getState().load(p);
            useDoc.getState().setReadOnly(false);
            useSaveStatus.setState({ lockedElsewhere: false });
            channel?.postMessage({ type: 'claim', id: currentId, tab: tabId });
          }
        });
      }
    };
    channel.postMessage({ type: 'claim', id: projectId, tab: tabId });
  }
  window.addEventListener('beforeunload', flushOnUnload);
}

function flushOnUnload() {
  if (timer) {
    clearTimeout(timer);
    void saveNow();
  }
  if (currentId && !useDoc.getState().readOnly) channel?.postMessage({ type: 'release', id: currentId, tab: tabId });
}

export function stopSession(): void {
  if (timer) {
    clearTimeout(timer);
    void saveNow();
  }
  const doc = useDoc.getState().doc;
  if (doc && currentId === doc.id && !useDoc.getState().readOnly) void refreshThumbnail(doc);
  if (currentId && !useDoc.getState().readOnly) channel?.postMessage({ type: 'release', id: currentId, tab: tabId });
  unsub?.();
  unsub = null;
  channel?.close();
  channel = null;
  currentId = null;
  window.removeEventListener('beforeunload', flushOnUnload);
}

export async function saveVersion(label: string): Promise<void> {
  const doc = useDoc.getState().doc;
  if (doc) await repo.addSnapshot(doc, label, false);
}
