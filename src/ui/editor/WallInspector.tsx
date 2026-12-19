import { useState } from 'react';
import type { Id, Wall } from '../../core/model/types';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { useLocalName, useT } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { CheckField, Row, SelectField } from '../controls/Fields';
import { Section } from './Section';
import { common, registerInspector } from './inspectorRegistry';
import { useEdit } from './useEdit';
import { cmdSetWallThickness } from '../../state/commands';
import { dist, norm, sub, add, mul } from '../../core/geometry/vec';
import { wallsAtNode } from '../../core/geometry/wallGraph';

export function WallInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const walls = lvl.walls.filter((w) => ids.includes(w.id));
  const unit = doc.settings.displayUnit;
  const edit = useEdit();
  const [keep, setKeep] = useState<'center' | 'left' | 'right'>('center');
  if (!walls.length) return null;
  const set = (label: string, fn: (w: Wall) => void) =>
    edit.level(label, (l) => l.walls.forEach((w) => ids.includes(w.id) && fn(w)));
  const length = walls.length === 1 ? (() => {
    const a = lvl.nodes.find((n) => n.id === walls[0].a)!;
    const b = lvl.nodes.find((n) => n.id === walls[0].b)!;
    return dist(a, b);
  })() : null;
  const wallMats = doc.materials.filter((m) => m.category === 'wall' || m.category === 'fabric');
  const heightLevel = common(walls, (w) => w.height === 'level');

  return (
    <>
      <Section title={walls.length > 1 ? `${t('wall.title')} (${walls.length})` : t('wall.title')}>
        <SelectField
          label={t('wall.type')}
          value={common(walls, (w) => w.presetId)}
          options={doc.settings.wallPresets.map((p) => ({ value: p.id, label: `${ln(p.name)} · ${p.thickness}` }))}
          onChange={(v) => {
            const p = doc.settings.wallPresets.find((x) => x.id === v)!;
            set('wall type', (w) => {
              w.presetId = v;
              w.kind = p.kind;
            });
            cmdSetWallThickness(ids, p.thickness, keep);
          }}
        />
        <Row>
          <NumberField label={t('wall.thickness')} unit={unit === 'm' ? 'mm' : unit} value={common(walls, (w) => w.thickness)} min={20} max={1000} onChange={(v) => cmdSetWallThickness(ids, v, keep)} />
          <SelectField
            label={t('wall.keepFace')}
            value={keep}
            options={[
              { value: 'center', label: t('wall.loc.center') },
              { value: 'left', label: t('wall.loc.left') },
              { value: 'right', label: t('wall.loc.right') },
            ]}
            onChange={setKeep}
          />
        </Row>
        <SelectField
          label={t('wall.kind')}
          value={common(walls, (w) => w.kind)}
          options={(['exterior', 'interior', 'partition'] as const).map((k) => ({ value: k, label: t(`wall.kind.${k}`) }))}
          onChange={(v) => set('wall kind', (w) => void (w.kind = v))}
        />
        {length !== null && (
          <NumberField
            label={t('wall.length')}
            unit={unit}
            value={Math.round(length)}
            min={50}
            onChange={(v) =>
              edit.level('wall length', (l) => {
                const w = l.walls.find((x) => x.id === ids[0])!;
                const a = l.nodes.find((n) => n.id === w.a)!;
                const b = l.nodes.find((n) => n.id === w.b)!;
                // move the end with fewer connections
                const moveB = wallsAtNode(l, b.id).length <= wallsAtNode(l, a.id).length;
                const fixed = moveB ? a : b;
                const moving = moveB ? b : a;
                const d = norm(sub(moving, fixed));
                const p = add(fixed, mul(d, v));
                moving.x = Math.round(p.x);
                moving.y = Math.round(p.y);
              })
            }
          />
        )}
        <CheckField label={t('wall.toSlab')} checked={heightLevel} onChange={(v) => set('wall height', (w) => void (w.height = v ? 'level' : lvl.height - lvl.slabThickness))} />
        <Row>
          <NumberField
            label={t('wall.height')}
            unit={unit}
            disabled={heightLevel !== false}
            value={heightLevel ? lvl.height - lvl.slabThickness : common(walls, (w) => (w.height === 'level' ? -1 : w.height))}
            min={100}
            onChange={(v) => set('wall height', (w) => void (w.height = v))}
            {...edit.scrub}
          />
          <NumberField label={t('wall.baseOffset')} unit={unit} value={common(walls, (w) => w.baseOffset)} onChange={(v) => set('base', (w) => void (w.baseOffset = v))} {...edit.scrub} />
        </Row>
        <CheckField label={t('common.lock')} checked={common(walls, (w) => !!w.locked)} onChange={(v) => set('lock', (w) => void (w.locked = v))} />
      </Section>
      <Section title={t('wall.finishes')}>
        <SelectField
          label={t('wall.finishLeft')}
          value={common(walls, (w) => w.finishLeft.materialId)}
          options={wallMats.map((m) => ({ value: m.id, label: ln(m.name) }))}
          onChange={(v) => set('finish', (w) => void (w.finishLeft.materialId = v))}
        />
        <NumberField label={t('wall.finishToHeight')} unit={unit} value={common(walls, (w) => w.finishLeft.toHeight ?? 0)} min={0} onChange={(v) => set('finish', (w) => void (w.finishLeft.toHeight = v || undefined))} />
        <SelectField
          label={t('wall.finishRight')}
          value={common(walls, (w) => w.finishRight.materialId)}
          options={wallMats.map((m) => ({ value: m.id, label: ln(m.name) }))}
          onChange={(v) => set('finish', (w) => void (w.finishRight.materialId = v))}
        />
        <NumberField label={t('wall.finishToHeight')} unit={unit} value={common(walls, (w) => w.finishRight.toHeight ?? 0)} min={0} onChange={(v) => set('finish', (w) => void (w.finishRight.toHeight = v || undefined))} />
      </Section>
    </>
  );
}

registerInspector('wall', WallInspector);
