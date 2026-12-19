import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { Level, Underlay, Vec2 } from '../../core/model/types';
import { apply, useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { useT, t as tt } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { CheckField, Row } from '../controls/Fields';
import { Section } from './Section';
import { useEdit } from './useEdit';
import { createLevel } from '../../core/model/factory';
import { newId } from '../../core/model/ids';
import { repo } from '../../state/persistence';
import { registerTool, switchTool } from '../../tools/ToolManager';
import type { PointerInfo, Tool } from '../../tools/types';
import { OvLine, OvHandle } from '../../render/overlay';
import { registerEditorOverlay } from './editorRegistry';
import { PromptDialog } from '../dialogs/Dialog';
import { formatLength } from '../../core/units/format';
import { parseLength } from '../../core/units/parse';
import { dist } from '../../core/geometry/vec';
import { calibrateUnderlay } from '../../core/model/underlay';
import { activeLevel } from '../../state/commands';
import { hiddenLayerCodes } from '../../state/selectors';
import styles from './Editor.module.css';

// ---------------- storeys ----------------
/** Deep copy of a level with fresh ids for the level itself (entity ids stay unique per level). */
function cloneLevel(l: Level, name: string, elevation: number): Level {
  const c = structuredClone(l) as Level;
  c.id = newId('lvl');
  c.name = name;
  c.elevation = elevation;
  return c;
}

export function StoreySection() {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const idx = doc.levels.findIndex((l) => l.id === lvl.id);
  const top = doc.levels[doc.levels.length - 1];
  const addAbove = (copy: boolean) => {
    const name = tt('level.defaultName', { n: doc.levels.length + 1 });
    const elev = top.elevation + top.height;
    const nl = copy ? cloneLevel(lvl, name, elev) : createLevel(name, elev, { height: lvl.height, defaultCeilingHeight: lvl.defaultCeilingHeight, slabThickness: lvl.slabThickness });
    if (copy) {
      // keep only the shell: walls, openings, rooms, structure (furniture and MEP stay on the source storey)
      nl.items = [];
      nl.mep = [];
      nl.wires = [];
      nl.annotations = [];
      nl.stairs = [];
      nl.underlay = undefined;
    }
    apply(copy ? 'duplicate storey' : 'add storey', (d) => void d.levels.push(nl));
    useUi.getState().set({ levelId: nl.id, selection: [] });
  };
  const remove = () => {
    if (doc.levels.length < 2) return;
    const next = doc.levels[idx > 0 ? idx - 1 : 1];
    apply('delete storey', (d) => {
      d.levels = d.levels.filter((l) => l.id !== lvl.id);
      d.views = d.views.filter((v) => !('levelId' in v) || v.levelId !== lvl.id);
    });
    useUi.getState().set({ levelId: next.id, selection: [] });
  };
  return (
    <Section title={t('level.storeys')}>
      <p className="muted" style={{ margin: '0 0 6px', fontSize: 12 }}>
        {t('level.storeyHint', { n: doc.levels.length })}
      </p>
      <div className={styles.btnRow}>
        <button type="button" className="btn" onClick={() => addAbove(false)}>
          ＋ {t('level.addAbove')}
        </button>
        <button type="button" className="btn" onClick={() => addAbove(true)}>
          ⧉ {t('level.duplicateShell')}
        </button>
        <button type="button" className="btn btn-danger" disabled={doc.levels.length < 2} onClick={remove}>
          {t('level.delete')}
        </button>
      </div>
    </Section>
  );
}

// ---------------- underlay image ----------------
const urlCache = new Map<string, Promise<{ url: string; w: number; h: number } | null>>();
function loadAsset(assetId: string, doc: { assets: { id: string; dataUrl?: string }[] }) {
  let pr = urlCache.get(assetId);
  if (!pr) {
    pr = (async () => {
      const blob = await repo.getAsset(assetId);
      const url = blob ? URL.createObjectURL(blob) : doc.assets.find((a) => a.id === assetId)?.dataUrl;
      if (!url) return null;
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => undefined);
      return { url, w: img.naturalWidth || 1000, h: img.naturalHeight || 1000 };
    })();
    urlCache.set(assetId, pr);
  }
  return pr;
}

/** Underlay image in model space: pixel (u, v) → offset + R(rotation)·(u·scale, −v·scale). */
export function UnderlayImage() {
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const u = ctx.level().underlay;
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    let live = true;
    if (u) void loadAsset(u.assetId, doc).then((r) => live && setImg(r));
    else setImg(null);
    return () => {
      live = false;
    };
  }, [u?.assetId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!u || !img || hiddenLayerCodes(doc).has('REF')) return null;
  return <image href={img.url} x={0} y={0} width={img.w} height={img.h} opacity={u.opacity} transform={`translate(${u.offset.x} ${u.offset.y}) rotate(${u.rotation}) scale(${u.scale} ${-u.scale})`} preserveAspectRatio="none" />;
}

export function UnderlaySection() {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const u = lvl.underlay;
  const edit = useEdit();
  const unit = doc.settings.displayUnit;
  const setU = (label: string, fn: (u: Underlay) => void) => edit.level(label, (l) => l.underlay && fn(l.underlay));
  const pick = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/webp';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      const id = newId('asset');
      await repo.putAsset(doc.id, id, f.type, f);
      apply('add underlay', (d) => {
        d.assets.push({ id, name: f.name, mime: f.type });
        // start at 10 mm per pixel (a 1000 px scan ≈ 10 m); calibrate afterwards
        activeLevel(d).underlay = { assetId: id, scale: 10, rotation: 0, offset: { x: 0, y: 0 }, opacity: 0.5, locked: false };
      });
      useUi.getState().toast(t('underlay.calibrateHint'), 'info');
    };
    inp.click();
  };
  return (
    <Section title={t('underlay.title')} defaultOpen={!!u}>
      {!u ? (
        <button type="button" className="btn" onClick={pick}>
          🖼 {t('underlay.import')}
        </button>
      ) : (
        <>
          <div className={styles.btnRow}>
            <button type="button" className="btn" disabled={u.locked} onClick={() => switchTool('underlay')}>
              📐 {t('underlay.calibrate')}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => edit.level('remove underlay', (l) => void (l.underlay = undefined))}>
              {t('common.delete')}
            </button>
          </div>
          <NumberField label={t('underlay.opacity')} kind="number" suffix="%" value={Math.round(u.opacity * 100)} min={5} max={100} onChange={(v) => setU('underlay opacity', (x) => void (x.opacity = Math.max(0.05, Math.min(1, v / 100))))} />
          <Row>
            <NumberField label="X" unit={unit} value={u.offset.x} disabled={u.locked} onChange={(v) => setU('underlay x', (x) => void (x.offset.x = Math.round(v)))} />
            <NumberField label="Y" unit={unit} value={u.offset.y} disabled={u.locked} onChange={(v) => setU('underlay y', (x) => void (x.offset.y = Math.round(v)))} />
          </Row>
          <Row>
            <NumberField label={t('item.rotation')} kind="angle" value={u.rotation} disabled={u.locked} onChange={(v) => setU('underlay rot', (x) => void (x.rotation = v))} />
            <NumberField label={t('underlay.mmPerPx')} kind="number" value={Math.round(u.scale * 1000) / 1000} min={0.001} disabled={u.locked} onChange={(v) => setU('underlay scale', (x) => void (x.scale = Math.max(0.001, v)))} />
          </Row>
          <CheckField label={t('underlay.lock')} checked={u.locked} onChange={(v) => setU('underlay lock', (x) => void (x.locked = v))} />
        </>
      )}
    </Section>
  );
}

// ---------------- calibration tool ----------------
const useCalib = create<{ a: Vec2 | null; b: Vec2 | null; ask: boolean }>(() => ({ a: null, b: null, ask: false }));

class CalibrationTool implements Tool {
  id = 'underlay' as const;
  cursor = 'crosshair';
  activate() {
    useCalib.setState({ a: null, b: null, ask: false });
  }
  deactivate() {
    useCalib.setState({ a: null, b: null, ask: false });
  }
  busy() {
    return !!useCalib.getState().a;
  }
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = ctx.snap(e.p, { disabled: true }).p;
    const s = useCalib.getState();
    if (!s.a) useCalib.setState({ a: p });
    else useCalib.setState({ b: p });
    ctx.tick();
  }
  // the prompt opens on release, so the canvas' pointer-up cannot take focus from its input
  up() {
    const s = useCalib.getState();
    if (s.a && s.b && !s.ask) useCalib.setState({ ask: true });
  }
  move(e: PointerInfo) {
    useUi.getState().set({ cursor: e.p });
    ctx.tick();
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      switchTool('select');
      return true;
    }
    return false;
  }
  overlay() {
    const { a, b } = useCalib.getState();
    const c = b ?? useUi.getState().cursor;
    if (!a) return null;
    return (
      <g pointerEvents="none">
        <OvHandle p={ctx.S(a)} shape="circle" />
        {c && <OvLine a={ctx.S(a)} b={ctx.S(c)} color="var(--snap)" dash="6 4" />}
        {b && <OvHandle p={ctx.S(b)} shape="circle" />}
      </g>
    );
  }
  hint() {
    return tt('underlay.toolHint');
  }
}
registerTool(new CalibrationTool());

function CalibrationDialog() {
  const t = useT();
  const s = useCalib();
  const doc = useDoc((x) => x.doc);
  if (!s.ask || !s.a || !s.b || !doc) return null;
  const unit = doc.settings.displayUnit;
  const close = () => {
    useCalib.setState({ a: null, b: null, ask: false });
    switchTool('select');
  };
  return (
    <PromptDialog
      title={t('underlay.realDistance', { measured: formatLength(dist(s.a, s.b), unit) })}
      initial=""
      okLabel={t('common.ok')}
      onOk={(v) => {
        const r = parseLength(v, unit);
        const real = r.ok ? r.mm : 0;
        if (real > 0)
          apply('calibrate underlay', (d) => {
            const l = activeLevel(d);
            if (l.underlay) l.underlay = calibrateUnderlay(l.underlay, s.a!, s.b!, real);
          });
      }}
      onClose={close}
    />
  );
}
registerEditorOverlay(CalibrationDialog);
