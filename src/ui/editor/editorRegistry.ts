import type { ComponentType } from 'react';
import type { ViewTab } from '../../state/uiStore';
import { useDoc } from '../../state/docStore';
import { projectsRepo } from '../../state/projectsRepo';
import { startSession, stopSession } from '../../state/session';

// Kept apart from EditorPage so feature modules can register while EditorPage is still being evaluated.
export const views = new Map<ViewTab, ComponentType>();
export function registerView(tab: ViewTab, c: ComponentType): void {
  views.set(tab, c);
}

export const registry = {
  overlays: [] as ComponentType[],
  loader: (async (id: string) => {
    const p = await projectsRepo.get(id);
    if (!p) return false;
    useDoc.getState().load(p);
    useDoc.getState().setReadOnly(false);
    startSession(id);
    return true;
  }) as (id: string) => Promise<boolean>,
  unloadHook: (() => stopSession()) as () => void,
};

/** Global overlays (dialogs, context menu, command palette). */
export function registerEditorOverlay(c: ComponentType): void {
  registry.overlays = [...registry.overlays, c];
}
export function setProjectLoader(l: (id: string) => Promise<boolean>): void {
  registry.loader = l;
}
export function setProjectUnloadHook(f: () => void): void {
  registry.unloadHook = f;
}
