import type { Id, Item, ParamDef, ParamValue } from '../../core/model/types';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { ctx } from '../../tools/ctx';
import { isDictKey, useLocalName, useT, type DictKey } from '../../i18n';
import { NumberField } from '../controls/NumberField';
import { CheckField, Row, SelectField, TextField } from '../controls/Fields';
import { Section } from './Section';
import { common, registerInspector } from './inspectorRegistry';
import { useEdit } from './useEdit';
import { getCatalogDef, resolveItem, itemSolids, itemQuantities, defaultParams } from '../../catalog';
import { alignDeltas, distributeDeltas, type AlignMode } from '../../core/geometry/items';
import { collisionsOf, mirrorSelection, rotateSelection } from '../../tools/furniture/support';
import { groupSelection, ungroupSelection } from '../../state/clipboard';
import { formatLength } from '../../core/units/format';
import styles from './Editor.module.css';

/** Depth changes keep the back edge where it is (items usually stand against a wall). */
function keepBack(it: Item, d: number) {
  const k = (d - it.d) / 2;
  const r = (it.rotation * Math.PI) / 180;
  it.x = Math.round(it.x - Math.sin(r) * k);
  it.y = Math.round(it.y + Math.cos(r) * k);
  it.d = d;
}

function ParamField({ def, items, onSet }: { def: ParamDef; items: Item[]; onSet: (key: string, v: ParamValue | ParamValue[]) => void }) {
  const ln = useLocalName();
  const unit = useDoc.getState().doc!.settings.displayUnit;
  const val = (it: Item) => {
    const cd = getCatalogDef(it.catalogId);
    const v = it.params[def.key];
    return v === undefined && cd ? defaultParams(cd)[def.key] : v;
  };
  switch (def.kind) {
    case 'number':
      return (
        <NumberField
          label={ln(def.label)}
          kind={def.length ? 'length' : 'number'}
          unit={unit}
          value={common(items, (i) => Number(val(i)))}
          min={def.min}
          max={def.max}
          step={def.step}
          onChange={(v) => onSet(def.key, def.step === 1 ? Math.round(v) : v)}
        />
      );
    case 'bool':
      return <CheckField label={ln(def.label)} checked={common(items, (i) => !!val(i))} onChange={(v) => onSet(def.key, v)} />;
    case 'select':
      return (
        <SelectField
          label={ln(def.label)}
          value={common(items, (i) => String(val(i)))}
          options={def.options.map((o) => ({ value: o.value, label: ln(o.label) }))}
          onChange={(v) => onSet(def.key, v)}
        />
      );
    case 'list': {
      if (items.length !== 1) return null;
      const it = items[0];
      const n = def.lengthFrom ? Math.max(1, Number(it.params[def.lengthFrom] ?? getCatalogDef(it.catalogId)?.params?.find((p) => p.key === def.lengthFrom)?.default ?? 1)) : (val(it) as string[]).length;
      const cur = (Array.isArray(val(it)) ? (val(it) as string[]) : []).slice();
      return (
        <fieldset className={styles.listParam}>
          <legend>{ln(def.label)}</legend>
          {Array.from({ length: n }, (_, i) => (
            <SelectField
              key={i}
              label={`${i + 1}`}
              value={cur[i] ?? def.default[i % def.default.length] ?? def.options[0].value}
              options={def.options.map((o) => ({ value: o.value, label: ln(o.label) }))}
              onChange={(v) => {
                const next = Array.from({ length: n }, (_, k) => cur[k] ?? def.default[k % def.default.length] ?? def.options[0].value);
                next[i] = v;
                onSet(def.key, next);
              }}
            />
          ))}
        </fieldset>
      );
    }
  }
}

export function ItemInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const list = lvl.items.filter((i) => ids.includes(i.id));
  const edit = useEdit();
  if (!list.length) return null;
  const unit = doc.settings.displayUnit;
  const set = (label: string, fn: (it: Item) => void) => edit.level(label, (l) => l.items.forEach((i) => ids.includes(i.id) && fn(i)));
  const catId = common(list, (i) => i.catalogId);
  const def = catId ? getCatalogDef(catId, doc) : undefined;
  const single = list.length === 1 ? list[0] : null;
  const collisions = collisionsOf(lvl).filter((c) => ids.includes(c.a) || (!c.wall && ids.includes(c.b)));
  const parts = single ? [...new Set(itemSolids(single, doc).map((s) => s.part))] : [];
  const solidsMat = single ? new Map(itemSolids(single, doc).map((s) => [s.part, s.materialId])) : new Map<string, string>();
  const quantities = single ? itemQuantities(single, doc) : {};

  const setParam = (key: string, v: ParamValue | ParamValue[]) =>
    set('param', (it) => {
      it.params[key] = v;
      const d = getCatalogDef(it.catalogId);
      const ch = d?.onParamChange?.(resolveItem(it, d), key);
      if (ch) {
        if (ch.d !== undefined) keepBack(it, ch.d);
        Object.assign(it, ch);
      }
    });

  const align = (m: AlignMode) => {
    const deltas = alignDeltas(list, m);
    edit.level('align', (l) => l.items.forEach((i) => deltas.has(i.id) && ((i.x += deltas.get(i.id)!.x), (i.y += deltas.get(i.id)!.y))));
  };
  const distribute = (axis: 'x' | 'y') => {
    const deltas = distributeDeltas(list, axis);
    edit.level('distribute', (l) => l.items.forEach((i) => deltas.has(i.id) && ((i.x += deltas.get(i.id)!.x), (i.y += deltas.get(i.id)!.y))));
  };

  return (
    <>
      <Section title={def && catId ? ln(def.name) + (list.length > 1 ? ` (${list.length})` : '') : `${t('entity.item')} (${list.length})`}>
        {collisions.length > 0 && <p className={styles.warnNote}>⚠ {t('item.collision', { n: collisions.length })}</p>}
        {single && (
          <Row>
            <TextField label={t('item.tag')} value={single.tag ?? ''} onChange={(v) => set('tag', (i) => void (i.tag = v || undefined))} />
            <TextField label={t('item.label')} value={single.label ?? ''} onChange={(v) => set('label', (i) => void (i.label = v || undefined))} />
          </Row>
        )}
        {def?.sizePresets && (
          <SelectField
            label={t('item.preset')}
            value={common(list, (i) => {
              const p = def.sizePresets!.find((s) => s.w === i.w && s.d === i.d && (s.h === undefined || s.h === i.h));
              return p ? p.label : '';
            })}
            options={[{ value: '', label: t('item.custom') }, ...def.sizePresets.map((s) => ({ value: s.label, label: s.label }))]}
            onChange={(v) => {
              const p = def.sizePresets!.find((s) => s.label === v);
              if (p) set('size', (i) => Object.assign(i, { w: p.w, d: p.d }, p.h !== undefined ? { h: p.h } : {}));
            }}
          />
        )}
        <Row cols={3}>
          <NumberField label={t('item.w')} unit={unit} value={common(list, (i) => i.w)} min={10} onChange={(v) => set('w', (i) => void (i.w = Math.round(v)))} {...edit.scrub} />
          <NumberField label={t('item.d')} unit={unit} value={common(list, (i) => i.d)} min={10} onChange={(v) => set('d', (i) => keepBack(i, Math.round(v)))} {...edit.scrub} />
          <NumberField label={t('item.h')} unit={unit} value={common(list, (i) => i.h)} min={5} onChange={(v) => set('h', (i) => void (i.h = Math.round(v)))} {...edit.scrub} />
        </Row>
        <Row cols={3}>
          <NumberField label="X" unit={unit} value={common(list, (i) => i.x)} onChange={(v) => set('x', (i) => void (i.x = Math.round(v)))} {...edit.scrub} />
          <NumberField label="Y" unit={unit} value={common(list, (i) => i.y)} onChange={(v) => set('y', (i) => void (i.y = Math.round(v)))} {...edit.scrub} />
          <NumberField label={t('item.z')} unit={unit} value={common(list, (i) => i.z)} min={0} onChange={(v) => set('z', (i) => void (i.z = Math.round(v)))} {...edit.scrub} />
        </Row>
        <Row>
          <NumberField label={t('item.rotation')} kind="angle" value={common(list, (i) => i.rotation)} onChange={(v) => set('rotation', (i) => void (i.rotation = ((v % 360) + 360) % 360))} {...edit.scrub} />
          <div className={styles.btnRow}>
            <button className="btn btn-icon" title={`${t('cmd.rotate90')} (Shift+R)`} onClick={() => rotateSelection(-90)}>
              ⟳
            </button>
            <button className="btn btn-icon" title={`${t('cmd.mirrorH')} (Shift+H)`} onClick={() => mirrorSelection('h')}>
              ⇋
            </button>
            <button className="btn btn-icon" title={`${t('cmd.mirrorV')} (Shift+V)`} onClick={() => mirrorSelection('v')}>
              ⇵
            </button>
          </div>
        </Row>
        <Row>
          <NumberField label={t('item.opacity')} kind="number" value={common(list, (i) => Math.round((i.opacity ?? 1) * 100))} min={0} max={100} suffix="%" onChange={(v) => set('opacity', (i) => void (i.opacity = Math.max(0, Math.min(1, v / 100))))} />
          <CheckField label={t('item.locked')} checked={common(list, (i) => !!i.locked)} onChange={(v) => set('lock', (i) => void (i.locked = v))} />
        </Row>
        <SelectField
          label={t('item.layer')}
          value={common(list, (i) => i.layerId)}
          options={doc.layers.map((l) => ({ value: l.id, label: `${l.code} ${ln(l.name)}` }))}
          onChange={(v) => set('layer', (i) => void (i.layerId = v))}
        />
      </Section>
      {def?.params && def.params.length > 0 && catId && (
        <Section title={t('item.params')}>
          {def.params.map((p) => (
            <ParamField key={p.key} def={p} items={list} onSet={setParam} />
          ))}
          {Object.entries(quantities).map(([k, v]) => (
            <p key={k} className="muted" style={{ margin: 0, fontSize: 12 }}>
              {t(`qty.${k}` as never)}: {formatLength(v, unit)}
            </p>
          ))}
        </Section>
      )}
      {single && parts.length > 0 && (
        <Section title={t('item.materials')} defaultOpen={false}>
          {parts.map((part) => (
            <SelectField
              key={part}
              label={isDictKey(`part.${part}`) ? t(`part.${part}` as DictKey) : part}
              value={single.materialOverrides?.[part] ?? solidsMat.get(part) ?? ''}
              options={doc.materials.map((m) => ({ value: m.id, label: ln(m.name) }))}
              onChange={(v) =>
                set('material', (i) => {
                  i.materialOverrides = { ...(i.materialOverrides ?? {}), [part]: v };
                })
              }
            />
          ))}
        </Section>
      )}
      {list.length > 1 && (
        <Section title={t('item.arrange')}>
          <div className={styles.btnRow}>
            {(['left', 'centerX', 'right', 'top', 'centerY', 'bottom'] as AlignMode[]).map((m) => (
              <button key={m} className="btn btn-icon" title={t(`align.${m}`)} onClick={() => align(m)}>
                {{ left: '⇤', centerX: '⇔', right: '⇥', top: '⤒', centerY: '⇕', bottom: '⤓' }[m]}
              </button>
            ))}
          </div>
          <div className={styles.btnRow}>
            <button className="btn" disabled={list.length < 3} onClick={() => distribute('x')}>
              {t('align.distX')}
            </button>
            <button className="btn" disabled={list.length < 3} onClick={() => distribute('y')}>
              {t('align.distY')}
            </button>
          </div>
          <div className={styles.btnRow}>
            <button className="btn" onClick={groupSelection}>
              {t('cmd.group')}
            </button>
            <button className="btn" disabled={!list.some((i) => i.groupId)} onClick={ungroupSelection}>
              {t('cmd.ungroup')}
            </button>
          </div>
        </Section>
      )}
    </>
  );
}
registerInspector('item', ItemInspector);
