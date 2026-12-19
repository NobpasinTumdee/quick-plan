import type { MepKind, MepPoint, Vec2 } from './types';
import { newId } from './ids';
import { layerId } from './defaults';

/** Layer per MEP kind (spec §4). */
export function mepLayerCode(kind: MepKind): string {
  if (kind.startsWith('outlet') || kind === 'db') return 'E-POWR';
  if (kind.startsWith('switch') || kind === 'dimmer' || kind.includes('light') || kind === 'downlight' || kind === 'ceiling-fan') return 'E-LITE';
  if (kind === 'tv' || kind === 'lan' || kind === 'wifi' || kind === 'cctv' || kind === 'smoke') return 'E-COMM';
  if (kind.startsWith('ac') || kind === 'exhaust-fan' || kind === 'vent') return 'M-HVAC';
  return 'P-PLMB';
}

/** Default mounting heights above FFL, mm (spec §12.4). */
export const MEP_DEFAULT_Z: Partial<Record<MepKind, number>> = {
  outlet: 300,
  'outlet-usb': 300,
  'outlet-wp': 1200,
  'outlet-ac': 2200,
  'outlet-heater': 1800,
  'outlet-curtain': 2400,
  tv: 300,
  lan: 300,
  'switch-1': 1200,
  'switch-2': 1200,
  'switch-3': 1200,
  'switch-2way': 1200,
  dimmer: 1200,
  'wall-light': 1800,
  'reading-light': 1100,
  'night-light': 300,
  db: 1500,
  'ac-indoor': 2300,
  'water-cold': 500,
  'water-hot': 500,
  'water-heater': 1800,
};

export function createMep(kind: MepKind, p: Vec2, z?: number, rotation = 0, params: MepPoint['params'] = {}): MepPoint {
  return { id: newId('mep'), kind, x: Math.round(p.x), y: Math.round(p.y), z: z ?? MEP_DEFAULT_Z[kind] ?? 0, rotation, params, layerId: layerId(mepLayerCode(kind)) };
}
