import type { Id, Item, Level, Vec2 } from '../core/model/types';
import { newId } from '../core/model/ids';
import { apply, useDoc } from './docStore';
import { useUi } from './uiStore';
import { activeLevel } from './commands';
import { deleteEntities } from './deleters';
import { getCatalogDef } from '../catalog';
import { nextItemTag } from '../core/model/itemFactory';

/** Clipboard payload; JSON with an app marker so it can travel between projects/tabs. */
export interface ClipPayload {
  app: 'quickplan';
  v: 1;
  items: Item[];
  /** reference point (centre of the copied set) */
  origin: Vec2;
}

let memory: ClipPayload | null = null;

function selectionItems(level: Level, ids: Id[]): Item[] {
  return level.items.filter((i) => ids.includes(i.id));
}

export function copySelection(): boolean {
  const doc = useDoc.getState().doc;
  if (!doc) return false;
  const ids = useUi.getState().selection;
  const level = doc.levels.find((l) => l.id === useUi.getState().levelId) ?? doc.levels[0];
  const items = selectionItems(level, ids);
  if (!items.length) return false;
  const xs = items.map((i) => i.x),
    ys = items.map((i) => i.y);
  memory = {
    app: 'quickplan',
    v: 1,
    items: JSON.parse(JSON.stringify(items)) as Item[],
    origin: { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 },
  };
  try {
    void navigator.clipboard?.writeText(JSON.stringify(memory));
  } catch {
    /* clipboard permission denied: in-memory copy still works */
  }
  return true;
}

export function cutSelection(): void {
  if (!copySelection()) return;
  const ids = useUi.getState().selection;
  apply('cut', (d) => deleteEntities(activeLevel(d), ids));
  useUi.getState().select([]);
}

export function parseClip(text: string): ClipPayload | null {
  try {
    const o = JSON.parse(text) as Partial<ClipPayload>;
    if (o && o.app === 'quickplan' && o.v === 1 && Array.isArray(o.items) && o.origin) return o as ClipPayload;
  } catch {
    /* not ours */
  }
  return null;
}

/** Re-id a set of items (keeping group and host links inside the set) and offset them. */
export function cloneItems(items: Item[], offset: Vec2, levels: Level[]): Item[] {
  const idMap = new Map<Id, Id>();
  const groupMap = new Map<Id, Id>();
  for (const it of items) idMap.set(it.id, newId('itm'));
  const out: Item[] = [];
  const tagged: Level[] = [...levels];
  for (const it of items) {
    const c: Item = JSON.parse(JSON.stringify(it)) as Item;
    c.id = idMap.get(it.id)!;
    c.x = Math.round(it.x + offset.x);
    c.y = Math.round(it.y + offset.y);
    if (it.hostId) c.hostId = idMap.get(it.hostId);
    if (it.groupId) {
      if (!groupMap.has(it.groupId)) groupMap.set(it.groupId, newId('grp'));
      c.groupId = groupMap.get(it.groupId);
    }
    const def = getCatalogDef(c.catalogId);
    if (c.tag && def?.tagPrefix) {
      c.tag = nextItemTag([...tagged, { items: out } as unknown as Level], def.tagPrefix);
    }
    out.push(c);
  }
  return out;
}

async function readPayload(): Promise<ClipPayload | null> {
  try {
    const text = await navigator.clipboard?.readText();
    const p = text ? parseClip(text) : null;
    if (p) return p;
  } catch {
    /* fall back to memory */
  }
  return memory;
}

export async function paste(at?: Vec2 | null): Promise<void> {
  const p = await readPayload();
  if (!p || !p.items.length) return;
  pastePayload(p, at ?? null);
}

export function pastePayload(p: ClipPayload, at: Vec2 | null): void {
  const off = at ? { x: at.x - p.origin.x, y: at.y - p.origin.y } : { x: 200, y: -200 };
  let ids: Id[] = [];
  apply('paste', (d) => {
    const lvl = activeLevel(d);
    const items = cloneItems(p.items, off, d.levels);
    lvl.items.push(...items);
    ids = items.map((i) => i.id);
  });
  useUi.getState().select(ids);
  // next paste without a target lands further along
  memory = { ...p, origin: { x: p.origin.x - off.x, y: p.origin.y - off.y } };
  if (!at) memory = { ...p, items: p.items.map((i) => ({ ...i, x: i.x + off.x, y: i.y + off.y })), origin: { x: p.origin.x + off.x, y: p.origin.y + off.y } };
}

export function duplicateSelection(): void {
  if (!copySelection() || !memory) return;
  pastePayload(memory, null);
}

// ---------- groups ----------
export function groupSelection(): void {
  const ids = useUi.getState().selection;
  const gid = newId('grp');
  let n = 0;
  apply('group', (d) => {
    for (const it of activeLevel(d).items)
      if (ids.includes(it.id)) {
        it.groupId = gid;
        n++;
      }
  });
  if (n < 2) useDoc.getState().undo();
}

export function ungroupSelection(): void {
  const ids = useUi.getState().selection;
  apply('ungroup', (d) => {
    for (const it of activeLevel(d).items) if (ids.includes(it.id)) it.groupId = undefined;
  });
}

/** Selecting one member of a group selects the whole group. */
export function expandGroups(level: Level, ids: Id[]): Id[] {
  const groups = new Set(level.items.filter((i) => ids.includes(i.id) && i.groupId).map((i) => i.groupId));
  if (!groups.size) return ids;
  const extra = level.items.filter((i) => i.groupId && groups.has(i.groupId) && !ids.includes(i.id)).map((i) => i.id);
  return extra.length ? [...ids, ...extra] : ids;
}

useUi.subscribe((s, prev) => {
  if (s.selection === prev.selection || !s.selection.length) return;
  const doc = useDoc.getState().doc;
  if (!doc) return;
  const level = doc.levels.find((l) => l.id === s.levelId) ?? doc.levels[0];
  const ex = expandGroups(level, s.selection);
  if (ex !== s.selection) useUi.getState().set({ selection: ex });
});

export function setLocked(locked: boolean): void {
  const ids = useUi.getState().selection;
  apply(locked ? 'lock' : 'unlock', (d) => {
    const lvl = activeLevel(d);
    for (const arr of [lvl.items, lvl.walls] as { id: Id; locked?: boolean }[][]) for (const e of arr) if (ids.includes(e.id)) e.locked = locked;
  });
}

export function hideSelection(): void {
  const ids = useUi.getState().selection;
  apply('hide', (d) => {
    for (const it of activeLevel(d).items) if (ids.includes(it.id)) it.hidden = true;
  });
  useUi.getState().select([]);
}

export function showAllHidden(): void {
  apply('show all', (d) => {
    for (const it of activeLevel(d).items) it.hidden = false;
  });
}
