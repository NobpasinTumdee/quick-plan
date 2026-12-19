import { useDoc } from '../../state/docStore';
import { ctx } from '../../tools/ctx';
import { useT } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { Row, SelectField, TextField } from '../controls/Fields';
import { Section } from './Section';
import { useEdit } from './useEdit';
import { SCALES } from '../../core/model/defaults';
import { useUi } from '../../state/uiStore';
import { StoreySection, UnderlaySection } from './StoreyUnderlay';

export function LevelInspector() {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const unit = doc.settings.displayUnit;
  const edit = useEdit();
  return (
    <>
      <Section title={t('level.title')}>
        <TextField label={t('level.name')} value={lvl.name} onChange={(v) => edit.level('level name', (l) => void (l.name = v))} />
        <Row>
          <NumberField label={t('level.elevation')} unit={unit} value={lvl.elevation} onChange={(v) => edit.level('level', (l) => void (l.elevation = v))} />
          <NumberField label={t('level.height')} unit={unit} value={lvl.height} min={2000} onChange={(v) => edit.level('level', (l) => void (l.height = v))} />
        </Row>
        <Row>
          <NumberField label={t('level.ceiling')} unit={unit} value={lvl.defaultCeilingHeight} min={2000} onChange={(v) => edit.level('level', (l) => void (l.defaultCeilingHeight = v))} />
          <NumberField label={t('level.cutPlane')} unit={unit} value={lvl.cutPlaneHeight} min={100} onChange={(v) => edit.level('level', (l) => void (l.cutPlaneHeight = v))} />
        </Row>
        <NumberField label={t('level.slab')} unit={unit} value={lvl.slabThickness} min={0} onChange={(v) => edit.level('level', (l) => void (l.slabThickness = v))} />
      </Section>
      <StoreySection />
      <UnderlaySection />
      <Section title={t('project.settings')}>
        <SelectField
          label={t('settings.unit')}
          value={unit}
          options={[
            { value: 'm', label: t('unit.m') },
            { value: 'cm', label: t('unit.cm') },
            { value: 'mm', label: t('unit.mm') },
          ]}
          onChange={(v) => edit.doc('unit', (d) => void (d.settings.displayUnit = v))}
        />
        <NumberField label={t('settings.grid')} unit={unit === 'm' ? 'mm' : unit} value={doc.settings.gridSize} min={1} onChange={(v) => edit.doc('grid', (d) => void (d.settings.gridSize = v))} />
        <SelectField
          label={t('settings.planScale')}
          value={String(doc.settings.planScale)}
          options={SCALES.map((s) => ({ value: String(s), label: `1:${s}` }))}
          onChange={(v) => edit.doc('scale', (d) => void (d.settings.planScale = Number(v)))}
        />
        <NumberField label={t('settings.north')} kind="angle" value={doc.settings.northAngle} onChange={(v) => edit.doc('north', (d) => void (d.settings.northAngle = v))} />
      </Section>
      <Section title={t('dimstyle.title')} defaultOpen={false}>
        <SelectField
          label={t('dimstyle.terminator')}
          value={doc.settings.dimStyle.terminator}
          options={[
            { value: 'tick', label: t('dimstyle.tick') },
            { value: 'arrow', label: t('dimstyle.arrow') },
            { value: 'dot', label: t('dimstyle.dot') },
          ]}
          onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.terminator = v))}
        />
        <Row>
          <NumberField label={t('dimstyle.textHeight')} kind="number" suffix="mm" value={doc.settings.dimStyle.textHeight} min={1} max={10} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.textHeight = v))} />
          <NumberField label={t('dimstyle.tickSize')} kind="number" suffix="mm" value={doc.settings.dimStyle.tickSize} min={0.5} max={10} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.tickSize = v))} />
        </Row>
        <Row>
          <NumberField label={t('dimstyle.extOffset')} kind="number" suffix="mm" value={doc.settings.dimStyle.extOffset} min={0} max={10} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.extOffset = v))} />
          <NumberField label={t('dimstyle.extBeyond')} kind="number" suffix="mm" value={doc.settings.dimStyle.extBeyond} min={0} max={10} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.extBeyond = v))} />
        </Row>
        <Row>
          <NumberField label={t('dimstyle.textGap')} kind="number" suffix="mm" value={doc.settings.dimStyle.textGap} min={0} max={10} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.textGap = v))} />
          <NumberField label={t('dimstyle.rowSpacing')} kind="number" suffix="mm" value={doc.settings.dimStyle.rowSpacing} min={2} max={30} onChange={(v) => edit.doc('dim style', (d) => void (d.settings.dimStyle.rowSpacing = v))} />
        </Row>
      </Section>
    </>
  );
}
