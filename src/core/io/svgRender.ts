import type { HatchId, Vec2 } from '../model/types';
import type { FillSpec, LineStyle, Prim2D } from '../projection/prim';
import { DASHES } from '../projection/prim';

/**
 * Pure SVG serialiser for Prim2D. The same function renders the screen canvas (inside a y-flipped model-space
 * group), SVG export and (through svg2pdf) PDF export — so every output is identical.
 */
export interface SvgRenderStyle {
  /** stroke width in user units for a line weight in paper mm */
  lwToUnits: (lw: number) => number;
  /** user units per paper mm for dash lengths */
  dashUnit: number;
  /** user units per paper mm for hatch spacing (model units: paper mm × view scale) */
  hatchUnit: number;
  /** strokes keep their width regardless of the group transform (screen rendering) */
  nonScaling?: boolean;
  /** user units per paper mm for text heights */
  textUnit: number;
  colors: {
    ink: string;
    muted: string;
    paper: string;
    poche: string;
    warn: string;
    accent: string;
    hatch: string;
  };
  idPrefix: string;
  fontFamily: string;
  /** model y-up coordinates inside a flipped group → text must be counter-flipped */
  yUp: boolean;
  /** layer code → colour; when given, strokes use the layer colour instead of ink */
  layerColors?: Record<string, string>;
  /** override: every stroke/fill in black & white (export) */
  mono?: boolean;
}

const f = (n: number): string => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function resolveColor(c: string | undefined, st: SvgRenderStyle, layer?: string): string {
  if (!c || c === 'ink') {
    if (layer && st.layerColors?.[layer] && !st.mono) return st.layerColors[layer];
    return st.colors.ink;
  }
  if (c === 'muted') return st.colors.muted;
  if (c === 'paper') return st.colors.paper;
  if (c === 'poche') return st.colors.poche;
  if (c === 'warn') return st.mono ? st.colors.ink : st.colors.warn;
  if (c === 'accent') return st.mono ? st.colors.ink : st.colors.accent;
  if (c === 'hatch') return st.colors.hatch;
  return c;
}

function strokeAttrs(s: LineStyle | undefined, st: SvgRenderStyle, layer?: string): string {
  if (!s) return ' stroke="none"';
  let a = ` stroke="${resolveColor(s.color, st, layer)}" stroke-width="${f(st.lwToUnits(s.lw))}"`;
  if (s.dash) a += ` stroke-dasharray="${DASHES[s.dash].map((d) => f(d * st.dashUnit)).join(' ')}"`;
  return a + ' stroke-linecap="round" stroke-linejoin="round"' + (st.nonScaling ? ' vector-effect="non-scaling-stroke"' : '');
}

function fillAttrs(fill: FillSpec | undefined, st: SvgRenderStyle, usedHatches: Set<string>): string {
  if (!fill) return ' fill="none"';
  const base = ` fill="${resolveColor(fill.color, st)}"${fill.opacity !== undefined && fill.opacity < 1 ? ` fill-opacity="${f(fill.opacity)}"` : ''}`;
  return base + (fill.hatch && fill.hatch !== 'none' ? `__HATCH__${hatchKey(fill, usedHatches)}` : '');
}

function hatchKey(fill: FillSpec, used: Set<string>): string {
  const k = `${fill.hatch}|${fill.hatchAngle ?? 45}|${fill.hatchScale ?? 1}`;
  used.add(k);
  return k;
}

const path = (pts: Vec2[], closed: boolean): string =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('') + (closed ? 'Z' : '');

function arcPath(c: Vec2, r: number, a0: number, a1: number): string {
  // angles in degrees CCW (model space)
  let sweep = a1 - a0;
  while (sweep < 0) sweep += 360;
  if (sweep >= 359.999) {
    return `M${f(c.x + r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 1 ${f(c.x - r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 1 ${f(c.x + r)} ${f(c.y)}`;
  }
  const p0 = { x: c.x + r * Math.cos((a0 * Math.PI) / 180), y: c.y + r * Math.sin((a0 * Math.PI) / 180) };
  const p1 = { x: c.x + r * Math.cos((a1 * Math.PI) / 180), y: c.y + r * Math.sin((a1 * Math.PI) / 180) };
  const large = sweep > 180 ? 1 : 0;
  // model space is y-up; SVG sweep-flag 1 = positive-angle direction in the user space, which is CCW in y-up.
  return `M${f(p0.x)} ${f(p0.y)}A${f(r)} ${f(r)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)}`;
}

/** Serialise prims to SVG markup (no outer <svg>). Returns { defs, body }. */
export function renderPrimsSvg(prims: Prim2D[], st: SvgRenderStyle): { defs: string; body: string } {
  const used = new Set<string>();
  const parts: string[] = [];
  for (const p of prims) {
    const idAttr = p.id ? ` data-id="${esc(p.id)}"` : '';
    switch (p.t) {
      case 'line':
        parts.push(`<path d="M${f(p.a.x)} ${f(p.a.y)}L${f(p.b.x)} ${f(p.b.y)}" fill="none"${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`);
        break;
      case 'polyline':
        parts.push(`<path d="${path(p.pts, !!p.closed)}" fill="none"${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`);
        break;
      case 'polygon': {
        const d = p.rings.map((r) => path(r, true)).join('');
        const fa = fillAttrs(p.fill, st, used);
        if (fa.includes('__HATCH__')) {
          const [base, key] = fa.split('__HATCH__');
          parts.push(`<path d="${d}" fill-rule="evenodd"${base} stroke="none"/>`);
          parts.push(`<path d="${d}" fill-rule="evenodd" fill="url(#${st.idPrefix}h${hashKey(key)})" stroke="none"/>`);
          if (p.s) parts.push(`<path d="${d}" fill="none"${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`);
        } else {
          parts.push(`<path d="${d}" fill-rule="evenodd"${fa}${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`);
        }
        break;
      }
      case 'arc':
        parts.push(`<path d="${arcPath(p.c, p.r, p.a0, p.a1)}" fill="none"${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`);
        break;
      case 'circle':
        parts.push(
          `<circle cx="${f(p.c.x)}" cy="${f(p.c.y)}" r="${f(p.r)}"${fillAttrs(p.fill, st, used).replace(/__HATCH__.*/, '')}${strokeAttrs(p.s, st, p.layer)}${idAttr}/>`,
        );
        break;
      case 'text': {
        const size = p.size * st.textUnit;
        const anchor = p.anchor === 'start' ? 'start' : p.anchor === 'end' ? 'end' : 'middle';
        // dominant-baseline is poorly supported by svg2pdf; shift with dy instead
        const dy = p.baseline === 'bottom' ? 0 : p.baseline === 'middle' ? size * 0.35 : size * 0.8;
        const tf = st.yUp
          ? `translate(${f(p.p.x)} ${f(p.p.y)}) scale(1 -1) rotate(${f(-p.rot)})`
          : `translate(${f(p.p.x)} ${f(p.p.y)}) rotate(${f(-p.rot)})`;
        const color = resolveColor(p.color, st, p.layer);
        let halo = '';
        if (p.halo) {
          const w = size * 0.56 * [...p.text].length + size * 0.4;
          const x0 = anchor === 'start' ? -size * 0.2 : anchor === 'end' ? -w + size * 0.2 : -w / 2;
          halo = `<rect x="${f(x0)}" y="${f(dy - size * 1.05)}" width="${f(w)}" height="${f(size * 1.35)}" fill="${st.colors.paper}"/>`;
        }
        parts.push(
          `<g transform="${tf}"${idAttr}>${halo}<text x="0" y="${f(dy)}" font-size="${f(size)}" font-family="${esc(st.fontFamily)}" text-anchor="${anchor}" fill="${color}"${p.bold ? ' font-weight="700"' : ''}>${esc(p.text)}</text></g>`,
        );
        break;
      }
    }
  }
  const defs = [...used].map((k) => hatchPattern(k, st)).join('');
  return { defs, body: parts.join('') };
}

function hashKey(k: string): string {
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Hatch patterns. Spacing is in paper mm (scaled by paperUnit) except tile grids which are real size. */
function hatchPattern(key: string, st: SvgRenderStyle): string {
  const [hatch, angleS, scaleS] = key.split('|') as [HatchId, string, string];
  const angle = parseFloat(angleS);
  const k = st.hatchUnit * parseFloat(scaleS);
  const c = st.colors.hatch;
  const lw = f(0.13 * st.hatchUnit);
  const id = `${st.idPrefix}h${hashKey(key)}`;
  const pat = (w: number, h: number, inner: string, rot = angle) =>
    `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(w)}" height="${f(h)}" patternTransform="rotate(${f(rot)})">${inner}</pattern>`;
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${c}" stroke-width="${lw}"/>`;
  switch (hatch) {
    case 'solid':
      return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="10" height="10"><rect width="10" height="10" fill="${st.colors.poche}"/></pattern>`;
    case 'brick': {
      const s = 1.5 * k;
      return pat(s, s, line(0, 0, s * 4, 0) + line(0, s, s * 4, s));
    }
    case 'concrete': {
      const s = 3 * k;
      return pat(
        s,
        s,
        line(0, 0, s, 0) +
          `<circle cx="${f(s * 0.3)}" cy="${f(s * 0.55)}" r="${f(0.18 * k)}" fill="${c}"/><circle cx="${f(s * 0.75)}" cy="${f(s * 0.3)}" r="${f(0.12 * k)}" fill="${c}"/><path d="M${f(s * 0.55)} ${f(s * 0.8)}l${f(0.4 * k)} 0l${f(-0.2 * k)} ${f(-0.35 * k)}z" fill="none" stroke="${c}" stroke-width="${lw}"/>`,
      );
    }
    case 'block': {
      const s = 2 * k;
      return pat(s, s, line(0, 0, s, 0) + line(0, 0, 0, s));
    }
    case 'insulation': {
      const s = 2 * k;
      return pat(s * 2, s, `<path d="M0 0L${f(s)} ${f(s)}L${f(s * 2)} 0" fill="none" stroke="${c}" stroke-width="${lw}"/>`, 0);
    }
    case 'wood': {
      const s = 1.2 * k;
      return pat(s * 6, s, line(0, s * 0.5, s * 6, s * 0.5) + line(s * 2, 0, s * 3.5, s * 0.5), angle - 45);
    }
    case 'earth': {
      const s = 3 * k;
      return pat(s, s, line(0, 0, s, 0) + line(0, s * 0.33, s * 0.66, s * 0.33) + line(0, s * 0.66, s * 0.33, s * 0.66));
    }
    case 'glass': {
      const s = 4 * k;
      return pat(s, s, line(s * 0.2, s * 0.5, s * 0.5, s * 0.2) + line(s * 0.35, s * 0.6, s * 0.6, s * 0.35));
    }
    case 'tile-grid': {
      // real-size 600 mm grid (model units) unless scaled
      const s = 600 * parseFloat(scaleS);
      return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(s)}" height="${f(s)}" patternTransform="rotate(${f(angle - 45)})"><path d="M0 0H${f(s)}M0 0V${f(s)}" stroke="${c}" stroke-width="${lw}" fill="none"/></pattern>`;
    }
    default:
      return `<pattern id="${id}" width="1" height="1"/>`;
  }
}

export const SCREEN_COLORS: SvgRenderStyle['colors'] = {
  ink: 'var(--ink)',
  muted: 'var(--ink-muted)',
  paper: 'var(--paper)',
  poche: 'color-mix(in srgb, var(--ink) 55%, var(--paper))',
  warn: 'var(--warning)',
  accent: 'var(--accent)',
  hatch: 'var(--hatch)',
};

export const PRINT_COLORS: SvgRenderStyle['colors'] = {
  ink: '#000000',
  muted: '#555555',
  paper: '#ffffff',
  poche: '#8c8c8c',
  warn: '#c05600',
  accent: '#1d5fd6',
  hatch: '#3a3a3a',
};
