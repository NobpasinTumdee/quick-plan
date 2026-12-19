import type { Id, Room, RoomType } from '../../core/model/types';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { useLocalName, useT } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { CheckField, Row, SelectField, TextField } from '../controls/Fields';
import { Section } from './Section';
import { common, registerInspector } from './inspectorRegistry';
import { useEdit } from './useEdit';
import { resolveRoom } from '../../core/geometry/rooms';
import { minRectSides } from '../../core/geometry/polygon';
import { ROOM_DEFAULTS } from '../../core/model/factory';
import { formatLength } from '../../core/units/format';

export const ROOM_TYPES = Object.keys(ROOM_DEFAULTS) as RoomType[];

export function RoomInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const rooms = lvl.rooms.filter((r) => ids.includes(r.id));
  const edit = useEdit();
  if (!rooms.length) return null;
  const unit = doc.settings.displayUnit;
  const set = (label: string, fn: (r: Room) => void) => edit.level(label, (l) => l.rooms.forEach((r) => ids.includes(r.id) && fn(r)));
  const single = rooms.length === 1 ? rooms[0] : null;
  const res = single ? resolveRoom(lvl, single) : null;
  const sides = res?.rings ? minRectSides(res.rings[0]) : null;
  const floors = doc.materials.filter((m) => m.category === 'floor');
  const ceilings = doc.materials.filter((m) => m.category === 'ceiling');
  return (
    <>
      <Section title={single ? single.name : `${t('entity.room')} (${rooms.length})`}>
        {single && <TextField label={t('room.name')} value={single.name} onChange={(v) => set('name', (r) => void (r.name = v))} />}
        <SelectField
          label={t('room.type')}
          value={common(rooms, (r) => r.roomType)}
          options={ROOM_TYPES.map((v) => ({ value: v, label: t(`rtype.${v}`) }))}
          onChange={(v) =>
            set('type', (r) => {
              r.roomType = v;
              const d = ROOM_DEFAULTS[v];
              r.floorMaterialId = d.floor;
              r.floorOffset = d.floorOffset;
              r.ceiling.materialId = d.ceiling;
              if (d.ceilingH) r.ceiling.height = d.ceilingH;
            })
          }
        />
        {res && (
          <div className="muted" style={{ fontSize: 12.5 }}>
            {t('room.areaInfo', {
              area: (res.area / 1e6).toFixed(2),
              per: formatLength(res.perimeter, unit, undefined, true),
              w: sides ? formatLength(sides.short, unit) : '—',
              l: sides ? formatLength(sides.long, unit) : '—',
            })}
          </div>
        )}
      </Section>
      <Section title={t('room.floor')}>
        <SelectField label={t('room.floorMat')} value={common(rooms, (r) => r.floorMaterialId)} options={floors.map((m) => ({ value: m.id, label: ln(m.name) }))} onChange={(v) => set('floor', (r) => void (r.floorMaterialId = v))} />
        <NumberField label={t('room.floorOffset')} unit="mm" value={common(rooms, (r) => r.floorOffset)} onChange={(v) => set('floor', (r) => void (r.floorOffset = v))} />
        <CheckField
          label={t('room.pattern')}
          checked={common(rooms, (r) => !!r.floorPattern)}
          onChange={(v) =>
            set('pattern', (r) => {
              r.floorPattern = v ? { tileW: 600, tileH: 600, angle: 0, origin: res?.center ? { x: Math.round(res.center.x), y: Math.round(res.center.y) } : { x: 0, y: 0 }, grout: 3 } : undefined;
            })
          }
        />
        {single?.floorPattern && (
          <Row cols={3}>
            <NumberField label={t('room.tileW')} unit="mm" value={single.floorPattern.tileW} min={50} onChange={(v) => set('pattern', (r) => void (r.floorPattern!.tileW = v))} />
            <NumberField label={t('room.tileH')} unit="mm" value={single.floorPattern.tileH} min={50} onChange={(v) => set('pattern', (r) => void (r.floorPattern!.tileH = v))} />
            <NumberField label="∠" kind="angle" value={single.floorPattern.angle} onChange={(v) => set('pattern', (r) => void (r.floorPattern!.angle = v))} />
          </Row>
        )}
        <CheckField label={t('room.skirting')} checked={common(rooms, (r) => !!r.skirting)} onChange={(v) => set('skirting', (r) => void (r.skirting = v ? { height: 100, materialId: 'mat-wood-light' } : undefined))} />
      </Section>
      <Section title={t('room.ceiling')}>
        <Row>
          <NumberField label={t('room.ceilingH')} unit={unit} value={common(rooms, (r) => r.ceiling.height)} min={1800} onChange={(v) => set('ceiling', (r) => void (r.ceiling.height = v))} {...edit.scrub} />
          <SelectField
            label={t('room.ceilingType')}
            value={common(rooms, (r) => r.ceiling.type)}
            options={(['flat', 'drop', 'tray', 'exposed'] as const).map((v) => ({ value: v, label: t(`ctype.${v}`) }))}
            onChange={(v) => set('ceiling', (r) => void (r.ceiling.type = v))}
          />
        </Row>
        <SelectField label={t('room.ceilingMat')} value={common(rooms, (r) => r.ceiling.materialId)} options={ceilings.map((m) => ({ value: m.id, label: ln(m.name) }))} onChange={(v) => set('ceiling', (r) => void (r.ceiling.materialId = v))} />
        <CheckField label={t('room.cove')} checked={common(rooms, (r) => !!r.ceiling.coveLight)} onChange={(v) => set('cove', (r) => void (r.ceiling.coveLight = v))} />
      </Section>
      <Section title={t('room.environment')}>
        <CheckField label={t('room.mechVent')} checked={common(rooms, (r) => !!r.mechanicalVentilation)} onChange={(v) => set('vent', (r) => void (r.mechanicalVentilation = v))} />
        <SelectField
          label={t('room.sun')}
          value={common(rooms, (r) => r.sunExposure ?? 'none')}
          options={(['none', 'morning', 'afternoon'] as const).map((v) => ({ value: v, label: t(`sun.${v}`) }))}
          onChange={(v) => set('sun', (r) => void (r.sunExposure = v))}
        />
        <CheckField label={t('room.topFloor')} checked={common(rooms, (r) => !!r.topFloor)} onChange={(v) => set('top', (r) => void (r.topFloor = v))} />
      </Section>
    </>
  );
}
registerInspector('room', RoomInspector);
