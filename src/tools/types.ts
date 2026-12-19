import type { ReactNode } from 'react';
import type { Vec2 } from '../core/model/types';
import type { ToolId } from '../state/uiStore';

export interface PointerInfo {
  /** raw model point */
  p: Vec2;
  /** screen point (relative to the canvas) */
  s: Vec2;
  button: number;
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
  detail: number;
}

export interface Tool {
  id: ToolId;
  cursor: string;
  activate?(): void;
  /** called when switching away: commit or discard pending work */
  deactivate?(): void;
  down?(e: PointerInfo): void;
  move?(e: PointerInfo): void;
  up?(e: PointerInfo): void;
  dblclick?(e: PointerInfo): void;
  /** return true when the key was handled */
  key?(e: KeyboardEvent): boolean;
  keyUp?(e: KeyboardEvent): void;
  /** screen-space SVG overlay */
  overlay?(): ReactNode;
  /** true while the tool has an in-progress operation that Esc should cancel */
  busy?(): boolean;
}
