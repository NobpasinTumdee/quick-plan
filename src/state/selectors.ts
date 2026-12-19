import type { Project } from '../core/model/types';

export function hiddenLayerCodes(doc: Project): Set<string> {
  return new Set(doc.layers.filter((l) => !l.visible).map((l) => l.code));
}
export function lockedLayerCodes(doc: Project): Set<string> {
  return new Set(doc.layers.filter((l) => l.locked).map((l) => l.code));
}
export function layerCodeOf(doc: Project, layerId: string): string {
  return doc.layers.find((l) => l.id === layerId)?.code ?? '';
}
