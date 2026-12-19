import type { Project } from '../core/model/types';
import { packQplan, unpackProjectFile, fileNameFor, QPLAN_MIME, type AssetBlob } from '../core/io/qplan';
import { buildSvgDocument, pxAtDpi } from '../core/io/svgExport';
import { buildPlanDrawing } from '../core/projection/plan';
import { repo } from '../state/persistence';
import { newId } from '../core/model/ids';

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

let fontCssCache: Promise<string> | null = null;
/** @font-face rules with Sarabun embedded as data URLs (so rasterised/exported SVG renders Thai correctly). */
export function sarabunFontCss(): Promise<string> {
  if (!fontCssCache)
    fontCssCache = (async () => {
      const load = async (file: string) => {
        const buf = await (await fetch(`${import.meta.env.BASE_URL}fonts/${file}`)).arrayBuffer();
        let bin = '';
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return `data:font/ttf;base64,${btoa(bin)}`;
      };
      try {
        const [r, b] = await Promise.all([load('Sarabun-Regular.ttf'), load('Sarabun-Bold.ttf')]);
        return `@font-face{font-family:Sarabun;src:url(${r});font-weight:400}@font-face{font-family:Sarabun;src:url(${b});font-weight:700}`;
      } catch {
        return '';
      }
    })();
  return fontCssCache;
}

/** Rasterise an SVG string to a PNG blob. */
export function svgToPng(svg: string, wpx: number, hpx: number, background: string | null = '#ffffff'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = wpx;
      c.height = hpx;
      const g = c.getContext('2d')!;
      if (background) {
        g.fillStyle = background;
        g.fillRect(0, 0, wpx, hpx);
      }
      g.drawImage(img, 0, 0, wpx, hpx);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('svg-load'));
    };
    img.src = url;
  });
}

/** 512 px plan preview (no annotations). */
export async function planThumbnail(p: Project, size = 512): Promise<Blob | null> {
  const lvl = p.levels[0];
  const d = buildPlanDrawing(p, lvl, { scale: 100, showHatch: false, noAnnotations: true });
  if (!Number.isFinite(d.bounds.minX)) return null;
  const { svg, widthMm, heightMm } = buildSvgDocument(d.prims, d.bounds, { scale: 100, margin: 6 });
  const k = size / Math.max(widthMm, heightMm);
  try {
    return await svgToPng(svg, Math.round(widthMm * k), Math.round(heightMm * k));
  } catch {
    return null;
  }
}

export async function planSvg(p: Project, levelIndex: number, scale: number, hiddenLayers?: Set<string>): Promise<{ svg: string; widthMm: number; heightMm: number }> {
  const d = buildPlanDrawing(p, p.levels[levelIndex], { scale, showHatch: true, hiddenLayers });
  return buildSvgDocument(d.prims, d.bounds, { scale, fontCss: await sarabunFontCss(), title: p.name });
}

export async function exportPlanSvg(p: Project, levelIndex: number, scale: number, hidden?: Set<string>): Promise<void> {
  const { svg } = await planSvg(p, levelIndex, scale, hidden);
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), fileNameFor(`${p.name}-${p.levels[levelIndex].name}`, 'svg'));
}

export async function exportPlanPng(p: Project, levelIndex: number, scale: number, dpi: number, transparent: boolean, hidden?: Set<string>): Promise<void> {
  const d = buildPlanDrawing(p, p.levels[levelIndex], { scale, showHatch: true, hiddenLayers: hidden });
  const { svg, widthMm, heightMm } = buildSvgDocument(d.prims, d.bounds, { scale, fontCss: await sarabunFontCss(), background: !transparent });
  const png = await svgToPng(svg, pxAtDpi(widthMm, dpi), pxAtDpi(heightMm, dpi), transparent ? null : '#ffffff');
  downloadBlob(png, fileNameFor(`${p.name}-${p.levels[levelIndex].name}-${dpi}dpi`, 'png'));
}

// ---------- .qplan ----------
export async function buildQplan(p: Project): Promise<Blob> {
  const assets: AssetBlob[] = [];
  for (const a of p.assets) {
    const blob = await repo.getAsset(a.id);
    if (blob) assets.push({ id: a.id, mime: a.mime, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  const thumb = await planThumbnail(p);
  const bytes = packQplan(p, assets, thumb ? new Uint8Array(await thumb.arrayBuffer()) : undefined);
  return new Blob([bytes as BlobPart], { type: QPLAN_MIME });
}

interface FsHandle {
  createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }>;
  name: string;
}
type PickerWindow = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<FsHandle>;
  showOpenFilePicker?: (o: unknown) => Promise<{ getFile(): Promise<File> }[]>;
};
const handles = new Map<string, FsHandle>();
const pickerTypes = [{ description: 'Quick Plan', accept: { [QPLAN_MIME]: ['.qplan'] } }];

/**
 * Ctrl+S: overwrite the file chosen earlier (File System Access API) or download `<name>.qplan`.
 * `saveAs` always asks for a location (when supported).
 */
export async function saveProjectFile(p: Project, saveAs = false): Promise<'saved' | 'downloaded' | 'cancelled'> {
  const blob = await buildQplan(p);
  const w = window as PickerWindow;
  if (w.showSaveFilePicker) {
    let h = saveAs ? undefined : handles.get(p.id);
    if (!h) {
      try {
        h = await w.showSaveFilePicker({ suggestedName: fileNameFor(p.name, 'qplan'), types: pickerTypes });
      } catch {
        return 'cancelled';
      }
      handles.set(p.id, h);
    }
    const ws = await h.createWritable();
    await ws.write(blob);
    await ws.close();
    await repo.markExported(p.id);
    return 'saved';
  }
  downloadBlob(blob, fileNameFor(p.name, 'qplan'));
  await repo.markExported(p.id);
  return 'downloaded';
}

/** Ask for a .qplan/.json file. */
export async function pickProjectFile(): Promise<File | null> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const [h] = await w.showOpenFilePicker({ types: [{ description: 'Quick Plan', accept: { [QPLAN_MIME]: ['.qplan'], 'application/json': ['.json'] } }] });
      return await h.getFile();
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.qplan,.json,application/json';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Import a file into IndexedDB. Keeps the project id unless a project with that id already exists. Returns the id. */
export async function importProjectFile(file: File): Promise<string> {
  const { project, assets, thumbnail } = unpackProjectFile(new Uint8Array(await file.arrayBuffer()));
  if (await repo.meta(project.id)) project.id = newId('prj');
  await repo.save(project, { dirtySinceExport: false, lastExportedAt: project.lastExportedAt });
  for (const a of assets) await repo.putAsset(project.id, a.id, a.mime, new Blob([a.bytes as BlobPart], { type: a.mime }));
  if (thumbnail) await repo.setThumbnail(project.id, new Blob([thumbnail as BlobPart], { type: 'image/png' }));
  return project.id;
}

/** Emergency export used by the error boundary (raw JSON, no IndexedDB access needed). */
export function downloadJson(p: Project): void {
  downloadBlob(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }), fileNameFor(p.name, 'json'));
}
