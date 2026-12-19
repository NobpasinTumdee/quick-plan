import { useRef, type ReactElement } from 'react';
import { toModel, useUi, type Camera } from '../state/uiStore';
import { useDoc } from '../state/docStore';
import { formatLength } from '../core/units/format';

export const RULER = 20;
const STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];

let guideSeq = 1;

export function Rulers({ cam, w, h }: { cam: Camera; w: number; h: number }) {
  const unit = useDoc((s) => s.doc?.settings.displayUnit ?? 'm');
  const step = STEPS.find((s) => s * cam.zoom >= 60) ?? 100000;
  const minor = step / (String(step).startsWith('2') ? 4 : 5);
  const tl = toModel(cam, { x: 0, y: 0 });
  const br = toModel(cam, { x: w, y: h });
  const dragging = useRef<string | null>(null);
  const label = (v: number) => {
    const p = unit === 'm' ? (step >= 1000 ? 0 : step >= 100 ? 1 : 2) : unit === 'cm' ? (step >= 10 ? 0 : 1) : 0;
    return formatLength(v, unit, p);
  };

  const topTicks: ReactElement[] = [];
  for (let x = Math.floor(tl.x / minor) * minor; x <= br.x; x += minor) {
    const sx = x * cam.zoom + cam.panX + RULER;
    const isMajor = Math.abs(x / step - Math.round(x / step)) < 1e-6;
    topTicks.push(<line key={'t' + x} x1={sx} x2={sx} y1={isMajor ? 4 : 13} y2={RULER} stroke="var(--text-muted)" strokeWidth={1} />);
    if (isMajor)
      topTicks.push(
        <text key={'tl' + x} x={sx + 3} y={10} fontSize={9} fill="var(--text-muted)">
          {label(x)}
        </text>,
      );
  }
  const leftTicks: ReactElement[] = [];
  for (let y = Math.floor(br.y / minor) * minor; y <= tl.y; y += minor) {
    const sy = -y * cam.zoom + cam.panY + RULER;
    const isMajor = Math.abs(y / step - Math.round(y / step)) < 1e-6;
    leftTicks.push(<line key={'l' + y} y1={sy} y2={sy} x1={isMajor ? 4 : 13} x2={RULER} stroke="var(--text-muted)" strokeWidth={1} />);
    if (isMajor)
      leftTicks.push(
        <text key={'ll' + y} x={10} y={sy - 3} fontSize={9} fill="var(--text-muted)" transform={`rotate(-90 10 ${sy - 3})`}>
          {label(y)}
        </text>,
      );
  }

  // drag from a ruler to create a guide; drop it back on the ruler to remove
  const startGuide = (axis: 'x' | 'y') => (e: React.PointerEvent) => {
    const id = 'g' + guideSeq++;
    dragging.current = id;
    const ui = useUi.getState();
    ui.set({ guides: [...ui.guides, { id, axis, value: 0 }] });
    const host = (e.currentTarget as Element).closest('[data-canvas-root]') ?? (e.currentTarget as Element).parentElement!;
    const rect = host.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const s = { x: ev.clientX - rect.left - RULER, y: ev.clientY - rect.top - RULER };
      const m = toModel(useUi.getState().camera, s);
      const v = Math.round(axis === 'x' ? m.x : m.y);
      useUi.getState().set({ guides: useUi.getState().guides.map((g) => (g.id === id ? { ...g, value: v } : g)) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const inRuler = axis === 'x' ? ev.clientX - rect.left < RULER : ev.clientY - rect.top < RULER;
      if (inRuler) useUi.getState().set({ guides: useUi.getState().guides.filter((g) => g.id !== id) });
      dragging.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      <svg width={w + RULER} height={RULER} style={{ position: 'absolute', left: 0, top: 0, background: 'var(--panel)', borderBottom: '1px solid var(--border)', cursor: 'col-resize' }} onPointerDown={startGuide('x')}>
        {topTicks}
      </svg>
      <svg width={RULER} height={h + RULER} style={{ position: 'absolute', left: 0, top: 0, background: 'var(--panel)', borderRight: '1px solid var(--border)', cursor: 'row-resize' }} onPointerDown={startGuide('y')}>
        {leftTicks}
      </svg>
      <div style={{ position: 'absolute', left: 0, top: 0, width: RULER, height: RULER, background: 'var(--panel-2)', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }} />
    </>
  );
}
