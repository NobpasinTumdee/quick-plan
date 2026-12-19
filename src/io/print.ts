import type { Project, Sheet, ViewDef } from '../core/model/types';
import { composeSheet } from '../core/sheets/compose';
import { buildSvgDocument } from '../core/io/svgExport';
import { buildDxf, dxfBytes } from '../core/io/dxf';
import { buildPlanDrawing } from '../core/projection/plan';
import { buildViewDrawing } from '../core/projection/views';
import { hiddenLayerCodes } from '../state/selectors';
import { downloadBlob, sarabunFontCss } from './files';
import { viewTr } from '../ui/viewTr';

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'quickplan';

/** Layers marked non-printable (plus the underlay) are left out of every print/CAD output. */
export function printHiddenLayers(p: Project): Set<string> {
  const s = hiddenLayerCodes(p);
  for (const l of p.layers) if (!l.printable) s.add(l.code);
  s.add('REF');
  return s;
}

export function sheetSvg(p: Project, s: Sheet, fontCss?: string): { svg: string; w: number; h: number } {
  const c = composeSheet(p, s, { tr: viewTr, hiddenLayers: printHiddenLayers(p), date: new Date().toLocaleDateString() });
  const doc = buildSvgDocument(c.prims, c.bounds, { scale: 1, margin: 0, background: true, fontCss, title: `${s.number} ${s.name}` });
  return { svg: doc.svg, w: c.w, h: c.h };
}

export async function exportSheetSvg(p: Project, s: Sheet): Promise<void> {
  const { svg } = sheetSvg(p, s, await sarabunFontCss());
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${safeName(p.name)}-${safeName(s.number)}.svg`);
}

let fontB64: Promise<{ regular: string; bold: string }> | null = null;
function sarabunBase64() {
  if (!fontB64)
    fontB64 = (async () => {
      const load = async (file: string) => {
        const bytes = new Uint8Array(await (await fetch(`${import.meta.env.BASE_URL}fonts/${file}`)).arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(bin);
      };
      const [regular, bold] = await Promise.all([load('Sarabun-Regular.ttf'), load('Sarabun-Bold.ttf')]);
      return { regular, bold };
    })();
  return fontB64;
}

/**
 * Vector PDF, one page per sheet at its paper size (mm), Sarabun embedded. jsPDF and svg2pdf are
 * loaded on demand so they stay out of the main bundle.
 */
export async function buildSheetsPdf(p: Project, sheets: Sheet[]): Promise<{ blob: Blob; pages: { w: number; h: number }[] }> {
  const [{ jsPDF }, , fonts] = await Promise.all([import('jspdf'), import('svg2pdf.js'), sarabunBase64()]);
  let pdf: InstanceType<typeof jsPDF> | null = null;
  const pages: { w: number; h: number }[] = [];
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden';
  document.body.appendChild(host);
  try {
    for (const s of sheets) {
      const { svg, w, h } = sheetSvg(p, s);
      const orientation = w > h ? 'landscape' : 'portrait';
      if (!pdf) {
        pdf = new jsPDF({ unit: 'mm', format: [w, h], orientation, compress: true });
        pdf.addFileToVFS('Sarabun-Regular.ttf', fonts.regular);
        pdf.addFont('Sarabun-Regular.ttf', 'Sarabun', 'normal');
        pdf.addFileToVFS('Sarabun-Bold.ttf', fonts.bold);
        pdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold');
        pdf.setFont('Sarabun', 'normal');
      } else pdf.addPage([w, h], orientation);
      const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement as unknown as SVGSVGElement;
      host.appendChild(el);
      await pdf.svg(el, { x: 0, y: 0, width: w, height: h });
      host.removeChild(el);
      pages.push({ w: pdf.internal.pageSize.getWidth(), h: pdf.internal.pageSize.getHeight() });
    }
    if (!pdf) throw new Error('no sheets');
    pdf.setProperties({ title: p.name, subject: sheets.map((s) => `${s.number} ${s.name}`).join(', '), creator: 'Quick Plan', author: sheets[0]?.titleBlock.drawnBy || sheets[0]?.titleBlock.designer || 'Quick Plan' });
    return { blob: pdf.output('blob'), pages };
  } finally {
    host.remove();
  }
}

export async function exportSheetsPdf(p: Project, sheets: Sheet[]): Promise<void> {
  const { blob } = await buildSheetsPdf(p, sheets);
  downloadBlob(blob, `${safeName(p.name)}${sheets.length === 1 ? `-${safeName(sheets[0].number)}` : ''}.pdf`);
}

export type DxfTarget = { kind: 'plan'; levelId: string } | { kind: 'view'; view: ViewDef };

export function buildProjectDxf(p: Project, target: DxfTarget, hatches: boolean): { bytes: Uint8Array; name: string } {
  const hidden = printHiddenLayers(p);
  let prims;
  let scale;
  let name;
  if (target.kind === 'plan') {
    const lvl = p.levels.find((l) => l.id === target.levelId) ?? p.levels[0];
    scale = p.settings.planScale;
    prims = buildPlanDrawing(p, lvl, { scale, showHatch: hatches, hiddenLayers: hidden }).prims;
    name = lvl.name;
  } else {
    scale = target.view.scale;
    prims = buildViewDrawing(p, target.view, { tr: viewTr, hiddenLayers: hidden }).prims;
    name = target.view.name;
  }
  const { text } = buildDxf(prims, { scale, layers: p.layers, hatches, title: `${p.name} — ${name}` });
  return { bytes: dxfBytes(text), name: `${safeName(p.name)}-${safeName(name)}.dxf` };
}

export function exportDxf(p: Project, target: DxfTarget, hatches: boolean): void {
  const { bytes, name } = buildProjectDxf(p, target, hatches);
  downloadBlob(new Blob([bytes as BlobPart], { type: 'application/dxf' }), name);
}
