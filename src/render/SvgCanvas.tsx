import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Vec2 } from '../core/model/types';
import type { Prim2D } from '../core/projection/prim';
import { renderPrimsSvg, SCREEN_COLORS, PRINT_COLORS, type SvgRenderStyle } from '../core/io/svgRender';
import { toModel, toScreen, useUi, zoomAt, type Camera } from '../state/uiStore';
import { useAppSettings } from '../state/appSettings';
import { useDoc } from '../state/docStore';
import { getTool } from '../tools/ToolManager';
import type { PointerInfo } from '../tools/types';
import { Rulers, RULER } from './Rulers';
import styles from './SvgCanvas.module.css';

export interface CanvasProps {
  prims: Prim2D[];
  /** view scale denominator (1:50 → 50): text heights and hatch spacing are paper mm × scale */
  scale: number;
  /** extra screen-space overlay (selection, highlights) */
  overlay?: ReactNode;
  /** route pointer events to the active tool (plan) — otherwise only pan/zoom */
  interactive?: boolean;
  /** layer colours for screen display */
  layerColors?: Record<string, string>;
  onDoubleClick?: (p: Vec2) => void;
  /** non-interactive canvases: route left clicks/moves here instead of panning */
  /** down may return false to let the press pan the canvas instead */
  viewTool?: { down: (p: Vec2, s: Vec2) => void | boolean; move: (p: Vec2, s: Vec2) => void; up?: (p: Vec2, s: Vec2) => void; cursor: string } | null;
  children?: ReactNode;
  /** drawn in model space (y up) under the drawing: underlay images */
  underlay?: ReactNode;
  /** draw with the print palette (dark ink on white paper: sheets) */
  paper?: boolean;
}

const MINOR_STEPS = [10, 100, 1000, 10000, 100000];

function Grid({ cam, w, h }: { cam: Camera; w: number; h: number }) {
  const minor = MINOR_STEPS.find((s) => s * cam.zoom >= 8) ?? 100000;
  const major = minor * 10;
  const tl = toModel(cam, { x: 0, y: 0 });
  const br = toModel(cam, { x: w, y: h });
  const lines = (step: number) => {
    let d = '';
    const x0 = Math.floor(tl.x / step) * step;
    for (let x = x0; x <= br.x; x += step) {
      const sx = (x * cam.zoom + cam.panX).toFixed(1);
      d += `M${sx} 0V${h}`;
    }
    const y0 = Math.floor(br.y / step) * step;
    for (let y = y0; y <= tl.y; y += step) {
      const sy = (-y * cam.zoom + cam.panY).toFixed(1);
      d += `M0 ${sy}H${w}`;
    }
    return d;
  };
  const showMinor = minor * cam.zoom >= 8;
  return (
    <g pointerEvents="none">
      {showMinor && <path d={lines(minor)} stroke="var(--grid-minor)" strokeWidth={1} />}
      <path d={lines(major)} stroke="var(--grid-major)" strokeWidth={1} />
    </g>
  );
}

export function SvgCanvas({ prims, scale, overlay, interactive = true, layerColors, onDoubleClick, viewTool, children, underlay, paper }: CanvasProps) {
  const ref = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const cam = useUi((s) => s.camera);
  const vp = useUi((s) => s.viewport);
  const tool = useUi((s) => s.tool);
  const showGrid = useUi((s) => s.showGrid);
  const spaceDown = useUi((s) => s.spaceDown);
  useUi((s) => s.toolTick);
  useUi((s) => s.selection);
  useDoc((s) => s.doc);
  const guides = useUi((s) => s.guides);
  const trueLw = useAppSettings((s) => s.trueLineWeights);
  const pxPerMm = useAppSettings((s) => s.pxPerMm);
  const scrollZooms = useAppSettings((s) => s.scrollZooms);
  const [panning, setPanning] = useState(false);
  const panRef = useRef<{ x: number; y: number; cam: Camera } | null>(null);
  const touches = useRef(new Map<number, Vec2>());
  const pinch = useRef<{ d: number; mid: Vec2; cam: Camera } | null>(null);

  // measure
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      useUi.getState().set({ viewport: { w: r.width - RULER, h: r.height - RULER } });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // wheel (non-passive to allow preventDefault)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const s = { x: e.clientX - r.left, y: e.clientY - r.top };
      const c = useUi.getState().camera;
      const wantsZoom = e.ctrlKey || e.metaKey || scrollZooms;
      if (wantsZoom) {
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018));
        useUi.getState().setCamera(zoomAt(c, s, factor));
      } else if (e.shiftKey) {
        useUi.getState().setCamera({ panX: c.panX - (e.deltaY || e.deltaX) });
      } else {
        useUi.getState().setCamera({ panX: c.panX - e.deltaX, panY: c.panY - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [scrollZooms]);

  const style: SvgRenderStyle = useMemo(
    () => ({
      lwToUnits: (lw: number) => Math.max(1, trueLw ? lw * pxPerMm : lw * 2.4),
      dashUnit: pxPerMm,
      hatchUnit: scale,
      textUnit: scale,
      nonScaling: true,
      colors: paper ? PRINT_COLORS : SCREEN_COLORS,
      idPrefix: 'scr',
      fontFamily: 'Sarabun, "Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif',
      yUp: true,
      layerColors,
    }),
    [trueLw, pxPerMm, scale, layerColors, paper],
  );
  const svg = useMemo(() => renderPrimsSvg(prims, style), [prims, style]);

  const info = (e: React.PointerEvent | React.MouseEvent): PointerInfo => {
    const r = svgRef.current!.getBoundingClientRect();
    const s = { x: e.clientX - r.left, y: e.clientY - r.top };
    return {
      p: toModel(useUi.getState().camera, s),
      s,
      button: e.button,
      shift: e.shiftKey,
      alt: e.altKey,
      ctrl: e.ctrlKey || e.metaKey,
      detail: e.detail,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    useUi.getState().set({ contextMenu: null });
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        const r = svgRef.current!.getBoundingClientRect();
        pinch.current = {
          d: Math.hypot(a.x - b.x, a.y - b.y),
          mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
          cam: useUi.getState().camera,
        };
        return;
      }
    }
    if (viewTool && e.button === 0 && !spaceDown) {
      const pi = info(e);
      if (viewTool.down(pi.p, pi.s) !== false) return;
    }
    const isPan = e.button === 1 || (e.button === 0 && (spaceDown || tool === 'hand' || !interactive));
    if (isPan) {
      panRef.current = { x: e.clientX, y: e.clientY, cam: useUi.getState().camera };
      setPanning(true);
      e.preventDefault();
      return;
    }
    if (e.button === 2) return;
    if (interactive) getTool(tool).down?.(info(e));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current && touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        const r = svgRef.current!.getBoundingClientRect();
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
        const p0 = pinch.current;
        const z = zoomAt(p0.cam, p0.mid, d / p0.d);
        useUi.getState().setCamera({ ...z, panX: z.panX + (mid.x - p0.mid.x), panY: z.panY + (mid.y - p0.mid.y) });
        return;
      }
    }
    const pi = info(e);
    useUi.getState().set({ cursor: pi.p });
    if (panRef.current) {
      const p = panRef.current;
      useUi.getState().setCamera({ panX: p.cam.panX + e.clientX - p.x, panY: p.cam.panY + e.clientY - p.y });
      return;
    }
    if (interactive) getTool(tool).move?.(pi);
    else viewTool?.move(pi.p, pi.s);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      if (touches.current.size < 2) pinch.current = null;
    }
    if (panRef.current) {
      panRef.current = null;
      setPanning(false);
      return;
    }
    if (interactive) getTool(tool).up?.(info(e));
    else if (viewTool?.up) {
      const pi = info(e);
      viewTool.up(pi.p, pi.s);
    }
  };

  const onDouble = (e: React.MouseEvent) => {
    const pi = info(e);
    if (interactive) getTool(tool).dblclick?.(pi);
    onDoubleClick?.(pi.p);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!interactive) return;
    const r = ref.current!.getBoundingClientRect();
    const pi = info(e);
    useUi.getState().set({ contextMenu: { x: e.clientX - r.left, y: e.clientY - r.top, model: pi.p } });
  };

  const cursor = panning ? 'grabbing' : viewTool && !spaceDown ? viewTool.cursor : spaceDown || tool === 'hand' || !interactive ? 'grab' : getTool(tool).cursor;
  const transform = `matrix(${cam.zoom} 0 0 ${-cam.zoom} ${cam.panX} ${cam.panY})`;

  return (
    <div ref={ref} className={styles.wrap} data-canvas-root>
      <Rulers cam={cam} w={vp.w} h={vp.h} />
      <svg
        ref={svgRef}
        className={styles.svg}
        style={{ cursor, left: RULER, top: RULER }}
        width={vp.w}
        height={vp.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => useUi.getState().set({ cursor: null })}
        onDoubleClick={onDouble}
        onContextMenu={onContextMenu}
        role="application"
        aria-label="canvas"
      >
        <rect width={vp.w} height={vp.h} fill="var(--canvas-bg)" />
        {showGrid && <Grid cam={cam} w={vp.w} h={vp.h} />}
        {underlay && (
          <g transform={transform} pointerEvents="none">
            {underlay}
          </g>
        )}
        <defs dangerouslySetInnerHTML={{ __html: svg.defs }} />
        <g transform={transform} dangerouslySetInnerHTML={{ __html: svg.body }} />
        {children}
        {guides.map((g) => {
          const s = toScreen(cam, { x: g.value, y: g.value });
          return g.axis === 'x' ? (
            <line key={g.id} x1={s.x} x2={s.x} y1={0} y2={vp.h} stroke="var(--guide)" strokeWidth={1} pointerEvents="none" />
          ) : (
            <line key={g.id} x1={0} x2={vp.w} y1={s.y} y2={s.y} stroke="var(--guide)" strokeWidth={1} pointerEvents="none" />
          );
        })}
        {overlay}
        {interactive && getTool(tool).overlay?.()}
      </svg>
    </div>
  );
}
