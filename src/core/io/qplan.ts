import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { Project } from '../model/types';
import { migrate } from '../model/migrations';
import { validateProject } from '../model/schema';

export const QPLAN_MIME = 'application/vnd.quickplan+zip';
export const QPLIB_MIME = 'application/vnd.quickplan-library+zip';
export const APP_VERSION = '0.5.0';

export interface AssetBlob {
  id: string;
  mime: string;
  bytes: Uint8Array;
}

export function extForMime(mime: string): string {
  return mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : mime === 'image/svg+xml' ? 'svg' : 'bin';
}

/** Pack a project into the .qplan ZIP (mimetype first and stored, like EPUB/ODF). */
export function packQplan(project: Project, assets: AssetBlob[] = [], thumbnailPng?: Uint8Array): Uint8Array {
  const manifest = { format: 'quickplan', schemaVersion: project.schemaVersion, appVersion: APP_VERSION, createdAt: new Date().toISOString(), name: project.name };
  // project.json never carries asset data (assets are separate entries)
  const clean: Project = { ...project, assets: project.assets.map(({ dataUrl: _d, ...a }) => a) };
  const files: Zippable = {
    mimetype: [strToU8(QPLAN_MIME), { level: 0 }],
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'project.json': strToU8(JSON.stringify(clean)),
  };
  if (thumbnailPng) files['thumbnail.png'] = [thumbnailPng, { level: 0 }];
  for (const a of assets) files[`assets/${a.id}.${extForMime(a.mime)}`] = [a.bytes, { level: 0 }];
  return zipSync(files);
}

export interface Unpacked {
  project: Project;
  assets: AssetBlob[];
  thumbnail?: Uint8Array;
}

export class ImportError extends Error {}

/** Read a .qplan (ZIP) or a raw project.json; migrates and validates. */
export function unpackProjectFile(bytes: Uint8Array): Unpacked {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let raw: unknown;
  const assets: AssetBlob[] = [];
  let thumbnail: Uint8Array | undefined;
  if (isZip) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes);
    } catch {
      throw new ImportError('bad-zip');
    }
    const mt = files['mimetype'] ? strFromU8(files['mimetype']) : '';
    if (mt !== QPLAN_MIME) throw new ImportError('not-qplan');
    if (!files['project.json']) throw new ImportError('missing-project');
    raw = JSON.parse(strFromU8(files['project.json']));
    thumbnail = files['thumbnail.png'];
    const proj = raw as { assets?: { id: string; mime: string }[] };
    for (const a of proj.assets ?? []) {
      const f = files[`assets/${a.id}.${extForMime(a.mime)}`];
      if (f) assets.push({ id: a.id, mime: a.mime, bytes: f });
    }
  } else {
    try {
      raw = JSON.parse(strFromU8(bytes));
    } catch {
      throw new ImportError('bad-json');
    }
  }
  const project = migrate(raw);
  const v = validateProject(project);
  if (!v.ok) throw new ImportError('invalid:' + v.error);
  return { project: v.project, assets, thumbnail };
}

/** Safe file name from a project name (Thai letters kept). */
export function fileNameFor(name: string, ext: string): string {
  const base = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'project';
  return `${base}.${ext}`;
}
