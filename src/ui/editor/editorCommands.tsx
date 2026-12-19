import { useEffect, useMemo, useRef, useState } from 'react';
import { registerCommand, allCommands, runCommand, type Command } from './commandRegistry';
import { registerEditorOverlay } from './editorRegistry';
import { registerShortcut, zoomToFit, zoomToSelection, zoomToRealSize } from './keyboard';
import { useUi } from '../../state/uiStore';
import { useDoc, apply } from '../../state/docStore';
import { useAppSettings } from '../../state/appSettings';
import { useLocalName, useT, t as tt } from '../../i18n';
import { activeLevel } from '../../state/commands';
import { deleteEntities } from '../../state/deleters';
import { copySelection, cutSelection, duplicateSelection, groupSelection, hideSelection, paste, setLocked, showAllHidden, ungroupSelection } from '../../state/clipboard';
import { isItemSelection, mirrorSelection, rotateSelection } from '../../tools/furniture/support';
import { TOOL_DEFS } from '../../tools/toolDefs';
import { hasTool, switchTool } from '../../tools/ToolManager';
import { catalogList, searchCatalog } from '../../catalog';
import { ctx } from '../../tools/ctx';
import { pickablesNow } from '../../tools/SelectTool';
import { CanvasDropTarget } from './LibraryPanel';
import styles from './Palette.module.css';

const hasSel = () => useUi.getState().selection.length > 0;
const itemsSel = () => isItemSelection();

registerCommand({ id: 'undo', label: 'cmd.undo', shortcut: 'Ctrl+Z', enabled: () => useDoc.getState().past.length > 0, run: () => useDoc.getState().undo() });
registerCommand({ id: 'redo', label: 'cmd.redo', shortcut: 'Ctrl+Shift+Z', enabled: () => useDoc.getState().future.length > 0, run: () => useDoc.getState().redo() });
registerCommand({ id: 'cut', label: 'cmd.cut', shortcut: 'Ctrl+X', menu: 'edit', enabled: itemsSel, run: cutSelection });
registerCommand({ id: 'copy', label: 'cmd.copy', shortcut: 'Ctrl+C', menu: 'edit', enabled: itemsSel, run: () => void copySelection() });
registerCommand({ id: 'paste', label: 'cmd.paste', shortcut: 'Ctrl+V', menu: 'edit', run: () => void paste(useUi.getState().contextMenu?.model ?? null) });
registerCommand({ id: 'duplicate', label: 'cmd.duplicate', shortcut: 'Ctrl+D', menu: 'edit', enabled: itemsSel, run: duplicateSelection });
registerCommand({
  id: 'delete',
  label: 'cmd.delete',
  shortcut: 'Del',
  menu: 'edit',
  enabled: hasSel,
  run: () => {
    const ids = useUi.getState().selection;
    apply('delete', (d) => deleteEntities(activeLevel(d), ids));
    useUi.getState().select([]);
  },
});
registerCommand({ id: 'selectAll', label: 'cmd.selectAll', shortcut: 'Ctrl+A', run: () => useUi.getState().select(pickablesNow().filter((p) => !ctx.level().nodes.some((n) => n.id === p.id)).map((p) => p.id)) });
registerCommand({ id: 'group', label: 'cmd.group', shortcut: 'Ctrl+G', menu: 'arrange', enabled: () => itemsSel() && useUi.getState().selection.length > 1, run: groupSelection });
registerCommand({ id: 'ungroup', label: 'cmd.ungroup', shortcut: 'Ctrl+Shift+G', menu: 'arrange', enabled: () => ctx.level().items.some((i) => i.groupId && useUi.getState().selection.includes(i.id)), run: ungroupSelection });
registerCommand({ id: 'rotate90', label: 'cmd.rotate90', shortcut: 'Shift+R', menu: 'arrange', enabled: itemsSel, run: () => rotateSelection(-90) });
registerCommand({ id: 'mirrorH', label: 'cmd.mirrorH', shortcut: 'Shift+H', menu: 'arrange', enabled: itemsSel, run: () => mirrorSelection('h') });
registerCommand({ id: 'mirrorV', label: 'cmd.mirrorV', shortcut: 'Shift+V', menu: 'arrange', enabled: itemsSel, run: () => mirrorSelection('v') });
registerCommand({ id: 'lock', label: 'cmd.lock', menu: 'arrange', enabled: hasSel, run: () => setLocked(true) });
registerCommand({ id: 'unlock', label: 'cmd.unlock', menu: 'arrange', enabled: hasSel, run: () => setLocked(false) });
registerCommand({ id: 'hide', label: 'cmd.hide', menu: 'arrange', enabled: itemsSel, run: hideSelection });
registerCommand({ id: 'showAll', label: 'cmd.showAll', enabled: () => ctx.level().items.some((i) => i.hidden), run: showAllHidden });
registerCommand({ id: 'zoomFit', label: 'cmd.zoomFit', shortcut: 'Shift+1', menu: 'view', run: zoomToFit });
registerCommand({ id: 'zoomSel', label: 'cmd.zoomSel', shortcut: 'Shift+2', enabled: hasSel, run: zoomToSelection });
registerCommand({ id: 'zoom100', label: 'cmd.zoom100', shortcut: 'Ctrl+0', run: zoomToRealSize });
registerCommand({ id: 'grid', label: 'cmd.grid', shortcut: "Ctrl+'", run: () => useUi.getState().set({ showGrid: !useUi.getState().showGrid }) });
registerCommand({ id: 'theme', label: 'cmd.theme', run: () => useAppSettings.getState().cycleTheme() });
registerCommand({ id: 'lang', label: 'cmd.lang', run: () => useAppSettings.getState().set({ lang: useAppSettings.getState().lang === 'th' ? 'en' : 'th' }) });
registerCommand({ id: 'properties', label: 'cmd.properties', menu: 'view', enabled: hasSel, run: () => document.querySelector<HTMLElement>('[data-inspector] input, [data-inspector] select')?.focus() });

// keyboard
const plainKey = (e: KeyboardEvent, k: string, shift = false) => !e.ctrlKey && !e.metaKey && !e.altKey && e.shiftKey === shift && e.key.toLowerCase() === k;
const ctrlKey = (e: KeyboardEvent, k: string, shift = false) => (e.ctrlKey || e.metaKey) && e.shiftKey === shift && e.key.toLowerCase() === k;
const inPlanSelect = () => useUi.getState().viewTab === 'plan' && useUi.getState().tool === 'select';
registerShortcut({ match: (e) => ctrlKey(e, 'k'), run: () => useUi.getState().set({ paletteOpen: true }) });
registerShortcut({ match: (e) => ctrlKey(e, 'c') && inPlanSelect() && itemsSel(), run: () => runCommand('copy') });
registerShortcut({ match: (e) => ctrlKey(e, 'x') && inPlanSelect() && itemsSel(), run: () => runCommand('cut') });
registerShortcut({ match: (e) => ctrlKey(e, 'v') && useUi.getState().viewTab === 'plan', run: () => void paste(null) });
registerShortcut({ match: (e) => ctrlKey(e, 'd') && inPlanSelect() && itemsSel(), run: () => runCommand('duplicate') });
registerShortcut({ match: (e) => ctrlKey(e, 'a') && useUi.getState().viewTab === 'plan', run: () => runCommand('selectAll') });
registerShortcut({ match: (e) => ctrlKey(e, 'g') && inPlanSelect(), run: () => runCommand('group') });
registerShortcut({ match: (e) => ctrlKey(e, 'g', true) && inPlanSelect(), run: () => runCommand('ungroup') });
registerShortcut({ match: (e) => plainKey(e, 'r', true) && inPlanSelect() && itemsSel(), run: () => runCommand('rotate90') });
registerShortcut({ match: (e) => plainKey(e, 'h', true) && inPlanSelect() && itemsSel(), run: () => runCommand('mirrorH') });
registerShortcut({ match: (e) => plainKey(e, 'v', true) && inPlanSelect() && itemsSel(), run: () => runCommand('mirrorV') });

// ---------- context menu ----------
const MENU_ORDER: NonNullable<Command['menu']>[] = ['edit', 'arrange', 'room', 'view'];

function ContextMenu() {
  const t = useT();
  const cm = useUi((s) => s.contextMenu);
  useUi((s) => s.selection);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cm) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      useUi.getState().set({ contextMenu: null });
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && useUi.getState().set({ contextMenu: null });
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [cm]);
  if (!cm) return null;
  const root = document.querySelector('[data-canvas-root] svg')?.getBoundingClientRect();
  const x = (root?.left ?? 0) + cm.x;
  const y = (root?.top ?? 0) + cm.y;
  const groups = MENU_ORDER.map((g) => allCommands().filter((c) => c.menu === g && (!c.enabled || c.enabled()))).filter((g) => g.length);
  return (
    <div ref={ref} className={styles.menu} role="menu" style={{ left: Math.min(x, window.innerWidth - 240), top: Math.min(y, window.innerHeight - 40 - groups.flat().length * 30) }}>
      {groups.map((g, gi) => (
        <div key={gi} className={styles.menuGroup}>
          {g.map((c) => (
            <button
              key={c.id}
              role="menuitem"
              className={styles.menuItem}
              onClick={() => {
                useUi.getState().set({ contextMenu: null });
                c.run();
              }}
            >
              <span>{t(c.label)}</span>
              {c.shortcut && <kbd>{c.shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------- command palette ----------
interface Entry {
  key: string;
  label: string;
  hint?: string;
  run: () => void;
}

function Palette() {
  const t = useT();
  const ln = useLocalName();
  const open = useUi((s) => s.paletteOpen);
  const doc = useDoc((s) => s.doc);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const entries = useMemo<Entry[]>(() => {
    if (!open) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (s: string) => words.every((w) => s.toLowerCase().includes(w));
    const out: Entry[] = [];
    for (const c of allCommands()) {
      if (c.enabled && !c.enabled()) continue;
      const label = t(c.label);
      if (match(`${label} ${c.id} ${c.keywords ?? ''} ${tt(c.label)}`)) out.push({ key: 'c:' + c.id, label, hint: c.shortcut, run: c.run });
    }
    for (const d of TOOL_DEFS) {
      if (!hasTool(d.id)) continue;
      const label = `${t('palette.tool')}: ${t(d.label)}`;
      if (match(`${label} ${d.id}`)) out.push({ key: 't:' + d.id, label, hint: (d.shift ? 'Shift+' : '') + d.key.toUpperCase(), run: () => switchTool(d.id) });
    }
    if (doc && words.length) {
      for (const d of searchCatalog(catalogList(doc), q).slice(0, 30))
        out.push({
          key: 'i:' + d.id,
          label: `${t('palette.place')}: ${ln(d.name)}`,
          hint: `${d.defaults.w}×${d.defaults.d}`,
          run: () => {
            useUi.getState().setToolOptions({ catalogId: d.id });
            switchTool('furniture');
          },
        });
    }
    return out.slice(0, 60);
  }, [open, q, doc, t, ln]);
  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
    }
  }, [open]);
  if (!open) return null;
  const close = () => useUi.getState().set({ paletteOpen: false });
  const go = (e: Entry) => {
    close();
    e.run();
  };
  return (
    <div className={styles.backdrop} onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className={styles.palette} role="dialog" aria-label={t('palette.title')}>
        <input
          autoFocus
          className={styles.paletteInput}
          placeholder={t('palette.placeholder')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            if (e.key === 'ArrowDown') setIdx((i) => Math.min(entries.length - 1, i + 1));
            if (e.key === 'ArrowUp') setIdx((i) => Math.max(0, i - 1));
            if (e.key === 'Enter' && entries[idx]) go(entries[idx]);
          }}
        />
        <ul className={styles.list} role="listbox">
          {entries.map((e, i) => (
            <li key={e.key}>
              <button className={styles.entry} aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => go(e)}>
                <span>{e.label}</span>
                {e.hint && <kbd>{e.hint}</kbd>}
              </button>
            </li>
          ))}
          {!entries.length && <li className="muted" style={{ padding: 12 }}>{t('library.empty')}</li>}
        </ul>
      </div>
    </div>
  );
}

registerEditorOverlay(ContextMenu);
registerEditorOverlay(Palette);
registerEditorOverlay(CanvasDropTarget);
