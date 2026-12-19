import type { Bounds, Prim2D } from '../projection/prim';
import { renderPrimsSvg, PRINT_COLORS } from './svgRender';

export interface SvgExportOpts {
  /** view scale denominator (1:50 → 50) */
  scale: number;
  /** paper margin around the drawing, mm */
  margin?: number;
  /** white background rect (false = transparent) */
  background?: boolean;
  mono?: boolean;
  /** embedded @font-face CSS (data URL), for PNG rasterisation and portable files */
  fontCss?: string;
  title?: string;
}

/**
 * A standalone SVG document at true paper size: `width`/`height` in mm, one user unit = 1 model mm,
 * so the drawing prints at exactly 1:scale.
 */
export function buildSvgDocument(prims: Prim2D[], bounds: Bounds, o: SvgExportOpts): { svg: string; widthMm: number; heightMm: number } {
  const k = o.scale;
  const m = (o.margin ?? 10) * k;
  const minX = bounds.minX - m;
  const maxY = bounds.maxY + m;
  const w = bounds.maxX - bounds.minX + 2 * m;
  const h = bounds.maxY - bounds.minY + 2 * m;
  const body = renderPrimsSvg(prims, {
    lwToUnits: (lw) => lw * k,
    dashUnit: k,
    hatchUnit: k,
    textUnit: k,
    nonScaling: false,
    colors: PRINT_COLORS,
    idPrefix: 'ex',
    fontFamily: 'Sarabun, "Noto Sans Thai", Tahoma, sans-serif',
    yUp: true,
    mono: o.mono,
  });
  const widthMm = w / k;
  const heightMm = h / k;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r(widthMm)}mm" height="${r(heightMm)}mm" viewBox="${r(minX)} ${r(-maxY)} ${r(w)} ${r(h)}">`,
    o.title ? `<title>${o.title.replace(/[<&>]/g, '')}</title>` : '',
    o.fontCss ? `<style>${o.fontCss}</style>` : '',
    `<defs>${body.defs}</defs>`,
    o.background !== false ? `<rect x="${r(minX)}" y="${r(-maxY)}" width="${r(w)}" height="${r(h)}" fill="#ffffff"/>` : '',
    `<g transform="scale(1,-1)">${body.body}</g>`,
    `</svg>`,
  ].join('');
  return { svg, widthMm, heightMm };
}

/** Pixel size of a paper size at a given dpi. */
export function pxAtDpi(mm: number, dpi: number): number {
  return Math.max(1, Math.round((mm / 25.4) * dpi));
}
