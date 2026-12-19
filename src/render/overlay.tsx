import type { ReactNode } from 'react';
import type { Vec2 } from '../core/model/types';
import type { SnapResult } from '../core/geometry/snap';
import { toScreen, useUi } from '../state/uiStore';

/** Screen-space overlay helpers. All inputs are model coordinates. */
export function S(p: Vec2): Vec2 {
  return toScreen(useUi.getState().camera, p);
}

export function OvLine({ a, b, color = 'var(--selection)', w = 1.5, dash }: { a: Vec2; b: Vec2; color?: string; w?: number; dash?: string }) {
  const A = S(a);
  const B = S(b);
  return <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={color} strokeWidth={w} strokeDasharray={dash} />;
}

export function OvPoly({ pts, color = 'var(--selection)', fill = 'none', w = 1.5, dash, closed = true, fillOpacity }: { pts: Vec2[]; color?: string; fill?: string; w?: number; dash?: string; closed?: boolean; fillOpacity?: number }) {
  const d = pts.map((p, i) => {
    const s = S(p);
    return `${i ? 'L' : 'M'}${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
  }).join('') + (closed ? 'Z' : '');
  return <path d={d} stroke={color} strokeWidth={w} fill={fill} fillOpacity={fillOpacity} strokeDasharray={dash} strokeLinejoin="round" />;
}

export function OvHandle({ p, shape = 'square', size = 8, active }: { p: Vec2; shape?: 'square' | 'circle'; size?: number; active?: boolean }) {
  const s = S(p);
  const fill = active ? 'var(--selection)' : 'var(--panel)';
  return shape === 'circle' ? (
    <circle cx={s.x} cy={s.y} r={size / 2} fill={fill} stroke="var(--selection)" strokeWidth={1.5} />
  ) : (
    <rect x={s.x - size / 2} y={s.y - size / 2} width={size} height={size} fill={fill} stroke="var(--selection)" strokeWidth={1.5} />
  );
}

export function OvLabel({ p, text, color = 'var(--selection)', bg = 'var(--panel)', dy = 0, rot = 0, onClick }: { p: Vec2; text: string; color?: string; bg?: string; dy?: number; rot?: number; onClick?: () => void }) {
  const s = S(p);
  const w = Math.max(24, text.length * 7 + 10);
  return (
    <g transform={`translate(${s.x} ${s.y + dy}) rotate(${rot})`} style={onClick ? { cursor: 'text', pointerEvents: 'all' } : undefined} onPointerDown={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}>
      <rect x={-w / 2} y={-9} width={w} height={18} rx={4} fill={bg} stroke={color} strokeWidth={1} />
      <text x={0} y={4} textAnchor="middle" fontSize={12} fill={color} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {text}
      </text>
    </g>
  );
}

/** Temporary dimension between two model points, offset (px) to one side. */
export function TempDim({ a, b, text, offsetPx = 18, color = 'var(--selection)', onClick }: { a: Vec2; b: Vec2; text: string; offsetPx?: number; color?: string; onClick?: () => void }) {
  const A = S(a);
  const B = S(b);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const L = Math.hypot(dx, dy);
  if (L < 2) return null;
  const nx = -dy / L;
  const ny = dx / L;
  const o = offsetPx;
  const A2 = { x: A.x + nx * o, y: A.y + ny * o };
  const B2 = { x: B.x + nx * o, y: B.y + ny * o };
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const m = { x: (A2.x + B2.x) / 2, y: (A2.y + B2.y) / 2 };
  const w = Math.max(24, text.length * 7 + 10);
  return (
    <g>
      <line x1={A.x} y1={A.y} x2={A2.x + nx * 4} y2={A2.y + ny * 4} stroke={color} strokeWidth={0.75} />
      <line x1={B.x} y1={B.y} x2={B2.x + nx * 4} y2={B2.y + ny * 4} stroke={color} strokeWidth={0.75} />
      <line x1={A2.x} y1={A2.y} x2={B2.x} y2={B2.y} stroke={color} strokeWidth={1} />
      <line x1={A2.x - 4} y1={A2.y + 4} x2={A2.x + 4} y2={A2.y - 4} stroke={color} strokeWidth={1.2} />
      <line x1={B2.x - 4} y1={B2.y + 4} x2={B2.x + 4} y2={B2.y - 4} stroke={color} strokeWidth={1.2} />
      <g transform={`translate(${m.x} ${m.y}) rotate(${ang})`} style={onClick ? { cursor: 'text', pointerEvents: 'all' } : undefined} onPointerDown={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}>
        <rect x={-w / 2} y={-9} width={w} height={18} rx={4} fill="var(--panel)" stroke={color} strokeWidth={onClick ? 1.5 : 0.75} />
        <text x={0} y={4} textAnchor="middle" fontSize={12} fill={color} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {text}
        </text>
      </g>
    </g>
  );
}

const snapGlyph: Record<string, (x: number, y: number) => ReactNode> = {
  end: (x, y) => <rect x={x - 5} y={y - 5} width={10} height={10} fill="none" stroke="var(--snap)" strokeWidth={1.5} />,
  point: (x, y) => <rect x={x - 5} y={y - 5} width={10} height={10} fill="none" stroke="var(--snap)" strokeWidth={1.5} />,
  mid: (x, y) => <path d={`M${x} ${y - 6}L${x + 6} ${y + 5}L${x - 6} ${y + 5}Z`} fill="none" stroke="var(--snap)" strokeWidth={1.5} />,
  face: (x, y) => <path d={`M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}`} stroke="var(--snap)" strokeWidth={1.5} />,
  perp: (x, y) => <path d={`M${x - 6} ${y + 5}H${x + 6}M${x} ${y + 5}V${y - 7}`} stroke="var(--snap)" strokeWidth={1.5} fill="none" />,
  angle: (x, y) => <circle cx={x} cy={y} r={4} fill="none" stroke="var(--snap)" strokeWidth={1.5} />,
  grid: (x, y) => <path d={`M${x - 4} ${y}H${x + 4}M${x} ${y - 4}V${y + 4}`} stroke="var(--snap)" strokeWidth={1} />,
};

export function SnapMarker({ snap }: { snap: SnapResult | null }) {
  if (!snap || snap.kind === 'none') return null;
  const s = S(snap.p);
  return (
    <g pointerEvents="none">
      {snap.guide && <OvLine a={snap.guide[0]} b={snap.guide[1]} color="var(--guide)" w={0.8} dash="4 3" />}
      {snapGlyph[snap.kind]?.(s.x, s.y)}
    </g>
  );
}

/** Floating input bubble showing typed value and its parsed interpretation. */
export function TypedInput({ p, label, value, parsed, error }: { p: Vec2; label: string; value: string; parsed?: string; error?: boolean }) {
  const s = S(p);
  const text = `${label} ${value || '…'}${parsed ? `  = ${parsed}` : ''}`;
  const w = text.length * 7 + 16;
  return (
    <g transform={`translate(${s.x + 16} ${s.y + 22})`} pointerEvents="none">
      <rect width={w} height={22} rx={5} fill="var(--panel)" stroke={error ? 'var(--danger)' : 'var(--accent)'} strokeWidth={1.5} />
      <text x={8} y={15} fontSize={12} fill={error ? 'var(--danger)' : 'var(--text)'}>
        {text}
      </text>
    </g>
  );
}
