import type { Id, Opening, OpeningType } from '../../core/model/types';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { useLocalName, useT } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { CheckField, Row, SelectField, TextField } from '../controls/Fields';
import { Section } from './Section';
import { common, registerInspector } from './inspectorRegistry';
import { useEdit } from './useEdit';
import { DOOR_TYPES, OPENING_TYPES, WINDOW_TYPES, defaultLeafCount, edgeGaps, openingGeoms } from '../../core/geometry/openings';

export function typeOptions(t: ReturnType<typeof useT>, cat: Opening['category']) {
  const list = cat === 'door' ? DOOR_TYPES : cat === 'window' ? WINDOW_TYPES : OPENING_TYPES;
  return list.map((v) => ({ value: v as OpeningType, label: t(`otype.${v}`) }));
}

export function OpeningInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const list = lvl.openings.filter((o) => ids.includes(o.id));
  const edit = useEdit();
  if (!list.length) return null;
  const unit = doc.settings.displayUnit;
  const set = (label: string, fn: (o: Opening) => void) => edit.level(label, (l) => l.openings.forEach((o) => ids.includes(o.id) && fn(o)));
  const cat = common(list, (o) => o.category);
  const single = list.length === 1 ? list[0] : null;
  const g = single ? openingGeoms(lvl).get(single.id) : undefined;
  const side = single?.opensTo === 'right' ? 'right' : 'left';
  const gaps = g ? edgeGaps(g, side) : null;
  const frameMats = doc.materials.filter((m) => m.category === 'metal' || m.category === 'furniture');
  const glassMats = doc.materials.filter((m) => m.category === 'glass');
  return (
    <>
      <Section title={`${t(`entity.opening`)}${single ? ' ' + single.tag : ` (${list.length})`}`}>
        {single && <TextField label={t('opening.tag')} value={single.tag} onChange={(v) => set('tag', (o) => void (o.tag = v))} />}
        {cat && (
          <SelectField
            label={t('opening.type')}
            value={common(list, (o) => o.type)}
            options={typeOptions(t, cat)}
            onChange={(v) =>
              set('type', (o) => {
                o.type = v;
                o.leafCount = defaultLeafCount(v);
              })
            }
          />
        )}
        <Row>
          <NumberField label={t('opening.width')} unit={unit} value={common(list, (o) => o.width)} min={300} onChange={(v) => set('width', (o) => void (o.width = v))} {...edit.scrub} />
          <NumberField label={t('opening.height')} unit={unit} value={common(list, (o) => o.height)} min={200} onChange={(v) => set('height', (o) => void (o.height = v))} {...edit.scrub} />
        </Row>
        <Row>
          <NumberField label={t('opening.sill')} unit={unit} value={common(list, (o) => o.sill)} min={0} onChange={(v) => set('sill', (o) => void (o.sill = v))} {...edit.scrub} />
          <NumberField label={t('opening.head')} unit={unit} value={common(list, (o) => o.sill + o.height)} min={300} onChange={(v) => set('head', (o) => void (o.height = Math.max(100, v - o.sill)))} {...edit.scrub} />
        </Row>
        {gaps && single && (
          <Row>
            <NumberField
              label={t('opening.distStart')}
              unit={unit}
              value={Math.round(gaps.start)}
              onChange={(v) => set('offset', (o) => void (o.offset = Math.round(gaps.faceStart + v + o.width / 2)))}
            />
            <NumberField
              label={t('opening.distEnd')}
              unit={unit}
              value={Math.round(gaps.end)}
              onChange={(v) => set('offset', (o) => void (o.offset = Math.round(gaps.faceEnd - v - o.width / 2)))}
            />
          </Row>
        )}
        <Row>
          <SelectField
            label={t('opening.hinge')}
            value={common(list, (o) => o.hinge ?? 'start')}
            options={[
              { value: 'start', label: t('opening.hinge.start') },
              { value: 'end', label: t('opening.hinge.end') },
            ]}
            onChange={(v) => set('hinge', (o) => void (o.hinge = v))}
          />
          <SelectField
            label={t('opening.opensTo')}
            value={common(list, (o) => o.opensTo ?? 'left')}
            options={[
              { value: 'left', label: t('wall.loc.left') },
              { value: 'right', label: t('wall.loc.right') },
            ]}
            onChange={(v) => set('opensTo', (o) => void (o.opensTo = v))}
          />
        </Row>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>{t('opening.flipHint')}</p>
        {cat === 'door' && (
          <NumberField label={t('opening.swing')} kind="angle" value={common(list, (o) => o.swingAngle ?? 90)} min={10} max={180} onChange={(v) => set('swing', (o) => void (o.swingAngle = v))} />
        )}
      </Section>
      <Section title={t('opening.frame')}>
        <Row>
          <NumberField label={t('opening.frameW')} unit="mm" value={common(list, (o) => o.frame.width)} min={0} onChange={(v) => set('frame', (o) => void (o.frame.width = v))} />
          <NumberField label={t('opening.frameD')} unit="mm" value={common(list, (o) => o.frame.depth)} min={0} onChange={(v) => set('frame', (o) => void (o.frame.depth = v))} />
        </Row>
        <SelectField label={t('opening.frameMat')} value={common(list, (o) => o.frame.materialId)} options={frameMats.map((m) => ({ value: m.id, label: ln(m.name) }))} onChange={(v) => set('frame', (o) => void (o.frame.materialId = v))} />
        {cat !== 'opening' && (
          <SelectField label={t('opening.glass')} value={common(list, (o) => o.glassMaterialId ?? '')} options={[{ value: '', label: t('common.none') }, ...glassMats.map((m) => ({ value: m.id, label: ln(m.name) }))]} onChange={(v) => set('glass', (o) => void (o.glassMaterialId = v || undefined))} />
        )}
        {cat === 'window' && (
          <>
            <CheckField label={t('opening.insectScreen')} checked={common(list, (o) => !!o.params.insectScreen)} onChange={(v) => set('screen', (o) => void (o.params.insectScreen = v))} />
            <CheckField label={t('opening.grille')} checked={common(list, (o) => !!o.params.grille)} onChange={(v) => set('grille', (o) => void (o.params.grille = v))} />
          </>
        )}
      </Section>
    </>
  );
}
registerInspector('opening', OpeningInspector);
