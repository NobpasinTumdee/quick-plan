import type { Annotation, DimDir, Id } from '../../core/model/types';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { useT } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { Row, SelectField, TextField } from '../controls/Fields';
import { Section } from './Section';
import { registerInspector } from './inspectorRegistry';
import { useEdit } from './useEdit';
import { annotationPoints } from '../../core/projection/planAnnotations';
import { chainValues, dimAxis } from '../../core/projection/dimensions';
import { formatDim } from '../../core/units/format';
import { registerToolOptions } from './ToolOptions';
import styles from './Editor.module.css';

export function AnnotationInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const list = lvl.annotations.filter((a) => ids.includes(a.id));
  const edit = useEdit();
  if (!list.length) return null;
  const unit = doc.settings.displayUnit;
  const a = list[0];
  const set = (label: string, fn: (a: Annotation) => void) => edit.level(label, (l) => l.annotations.forEach((x) => ids.includes(x.id) && fn(x)));
  const dirOpts = (['aligned', 'horizontal', 'vertical'] as DimDir[]).map((v) => ({ value: v, label: t(`dim.mode.${v}`) }));
  let body = null;
  if (list.length === 1) {
    if (a.kind === 'dim-linear' || a.kind === 'dim-chain') {
      const { pts, lost } = annotationPoints(lvl, a);
      const vals = pts.length >= 2 ? chainValues(pts, dimAxis(pts[0], pts[pts.length - 1], a.dir)) : [];
      body = (
        <>
          {lost && <p className={styles.warnNote}>⚠ {t('dim.lost')}</p>}
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            {vals.map((v) => formatDim(v, unit)).join(' + ')}
            {vals.length > 1 && ` = ${formatDim(vals.reduce((s, v) => s + v, 0), unit)}`}
          </p>
          <SelectField label={t('dim.direction')} value={a.dir} options={dirOpts} onChange={(v) => set('dim dir', (x) => void ((x as typeof a).dir = v))} />
          <NumberField label={t('dim.offset')} unit={unit} value={a.offset} onChange={(v) => set('dim offset', (x) => void ((x as typeof a).offset = Math.round(v)))} />
          {a.kind === 'dim-linear' && <TextField label={t('dim.textOverride')} value={a.text ?? ''} onChange={(v) => set('dim text', (x) => void ((x as typeof a).text = v || undefined))} />}
        </>
      );
    } else if (a.kind === 'text') {
      body = (
        <>
          <TextField label={t('anno.text')} value={a.text} onChange={(v) => set('text', (x) => void ((x as typeof a).text = v))} />
          <Row>
            <NumberField label={t('anno.size')} kind="number" suffix="mm" value={a.size} min={1} max={20} onChange={(v) => set('text size', (x) => void ((x as typeof a).size = v))} />
            <NumberField label={t('item.rotation')} kind="angle" value={a.rotation} onChange={(v) => set('text rot', (x) => void ((x as typeof a).rotation = v))} />
          </Row>
        </>
      );
    } else if (a.kind === 'leader') {
      body = <TextField label={t('anno.text')} value={a.text} onChange={(v) => set('leader text', (x) => void ((x as typeof a).text = v))} />;
    } else if (a.kind === 'level-mark') {
      body = <NumberField label={t('anno.level')} unit={unit} value={a.value} onChange={(v) => set('level', (x) => void ((x as typeof a).value = Math.round(v)))} />;
    } else if (a.kind === 'grid-line') {
      body = <TextField label={t('anno.gridLabel')} value={a.label} onChange={(v) => set('grid label', (x) => void ((x as typeof a).label = v))} />;
    } else if (a.kind === 'dim-angular') {
      body = <NumberField label={t('dim.radius')} unit={unit} value={a.radius} onChange={(v) => set('radius', (x) => void ((x as typeof a).radius = Math.round(v)))} />;
    } else if (a.kind === 'dim-radius') {
      body = <NumberField label={t('dim.radius')} unit={unit} value={a.r} onChange={(v) => set('radius', (x) => void ((x as typeof a).r = Math.round(v)))} />;
    }
  }
  return <Section title={list.length === 1 ? t(`anno.kind.${a.kind}`) : `${t('entity.annotation')} (${list.length})`}>{body}</Section>;
}
registerInspector('annotation', AnnotationInspector);

function DimensionOptions() {
  const t = useT();
  const mode = useUi((s) => s.toolOptions.dimMode);
  const set = useUi((s) => s.setToolOptions);
  const modes = ['aligned', 'horizontal', 'vertical', 'chain', 'angular', 'radius', 'level', 'grid'] as const;
  return (
    <>
      <div className={styles.btnRow} role="radiogroup" aria-label={t('tool.dimension')}>
        {modes.map((m) => (
          <button key={m} className="btn" role="radio" aria-checked={mode === m} aria-pressed={mode === m} onClick={() => set({ dimMode: m })}>
            {t(`dim.mode.${m}`)}
          </button>
        ))}
      </div>
      <span className="muted" style={{ fontSize: 12 }}>
        {t(`dim.hint.${mode}`)}
      </span>
    </>
  );
}
registerToolOptions('dimension', DimensionOptions);
