import { useDeferredValue, useMemo, useState } from 'react';
import type { Project } from '../../core/model/types';
import { runLint, allRules, ruleEnabled, type LintResult } from '../../core/lint/runLint';
import type { LintIssue } from '../../core/lint/context';
import { evaluateChecklist } from '../../core/lint/checklists';
import { apply, useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { useLang, useT } from '../../i18n';
import { registerLeftTab } from './LeftPanel';
import { registerStatusExtra } from './StatusBar';
import { zoomToSelection } from './keyboard';
import { Section } from './Section';
import styles from './ChecksPanel.module.css';

const cache = new WeakMap<Project, LintResult>();
/** Lint results are cached per document snapshot (immutable), so every consumer shares one run. */
export function lintOf(doc: Project): LintResult {
  let r = cache.get(doc);
  if (!r) {
    r = runLint(doc);
    cache.set(doc, r);
  }
  return r;
}

export function useLint(): LintResult | null {
  const doc = useDoc((s) => s.doc);
  const deferred = useDeferredValue(doc);
  return useMemo(() => (deferred ? lintOf(deferred) : null), [deferred]);
}

const ICON = { error: '⛔', warning: '⚠', info: 'ℹ' } as const;

export function focusIssue(i: LintIssue): void {
  const ui = useUi.getState();
  if (ui.levelId !== i.levelId) ui.set({ levelId: i.levelId });
  ui.set({ viewTab: 'plan' });
  ui.select(i.entityIds);
  requestAnimationFrame(() => zoomToSelection());
}

function IssueRow({ i, ignored }: { i: LintIssue; ignored?: boolean }) {
  const t = useT();
  const lang = useLang();
  const sel = useUi((s) => s.selection);
  const active = i.entityIds.length > 0 && i.entityIds.every((id) => sel.includes(id));
  return (
    <li className={`${styles.issue} ${styles[i.severity]} ${active ? styles.active : ''}`}>
      <button type="button" className={styles.issueMain} onClick={() => focusIssue(i)} title={i.ruleId}>
        <span className={styles.icon} aria-hidden>
          {ICON[i.severity]}
        </span>
        <span>
          <span className={styles.msg}>{i.message[lang]}</span>
          {i.reference && <span className={styles.ref}>{i.reference[lang]}</span>}
          <span className={styles.rule}>{i.ruleId}</span>
        </span>
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        title={ignored ? t('checks.unignore') : t('checks.ignore')}
        aria-label={ignored ? t('checks.unignore') : t('checks.ignore')}
        onClick={() =>
          apply(ignored ? 'unignore issue' : 'ignore issue', (d) => {
            d.lintIgnores = ignored ? d.lintIgnores.filter((k) => k !== i.key) : [...d.lintIgnores, i.key];
          })
        }
      >
        {ignored ? '↺' : '✕'}
      </button>
    </li>
  );
}

function Checklist() {
  const t = useT();
  const lang = useLang();
  const doc = useDoc((s) => s.doc)!;
  const levelId = useUi((s) => s.levelId) ?? doc.levels[0].id;
  const sel = useUi((s) => s.selection);
  const lint = useLint();
  const level = doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];
  const rooms = level.rooms.filter((r) => evaluateChecklist(doc, level.id, r.id, lint?.issues) !== null);
  const [pick, setPick] = useState<string | null>(null);
  const selRoom = rooms.find((r) => sel.includes(r.id));
  const room = selRoom ?? rooms.find((r) => r.id === pick) ?? rooms[0];
  if (!room) return <p className="muted">{t('checks.noRooms')}</p>;
  const ev = evaluateChecklist(doc, level.id, room.id, lint?.issues)!;
  const setState = (id: string, v: 'done' | 'na' | null) =>
    apply('checklist', (d) => {
      const r = d.levels.find((l) => l.id === level.id)!.rooms.find((x) => x.id === room.id)!;
      if (v) r.checklist[id] = v;
      else delete r.checklist[id];
    });
  return (
    <div>
      <div className={styles.checkHead}>
        <select className="select" value={room.id} onChange={(e) => setPick(e.target.value)} aria-label={t('entity.room')} disabled={!!selRoom}>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <span className={styles.pct}>{ev.progress}%</span>
      </div>
      <div className={styles.bar} role="progressbar" aria-valuenow={ev.progress} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${ev.progress}%` }} />
      </div>
      {ev.list.sections.map((s) => {
        const items = ev.items.filter((x) => x.item.section === s.id);
        if (!items.length) return null;
        return (
          <div key={s.id} className={styles.sect}>
            <h4>{s.title[lang]}</h4>
            <ul className={styles.items}>
              {items.map(({ item, state, auto }) => (
                <li key={item.id} className={state === 'na' ? styles.na : ''}>
                  <label>
                    <input type="checkbox" checked={state === 'done'} disabled={auto || state === 'na'} onChange={(e) => setState(item.id, e.target.checked ? 'done' : null)} />
                    <span>{item.label[lang]}</span>
                  </label>
                  {auto && <span className={styles.auto} title={t('checks.autoTip')}>{t('checks.auto')}</span>}
                  <button type="button" className={styles.naBtn} aria-pressed={state === 'na'} onClick={() => setState(item.id, state === 'na' ? null : 'na')} title={t('checks.naTip')}>
                    {t('checks.na')}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function RuleSettings() {
  const t = useT();
  const lang = useLang();
  const doc = useDoc((s) => s.doc)!;
  return (
    <ul className={styles.rules}>
      {allRules().map((r) => {
        const cfg = doc.settings.lint[r.id];
        return (
          <li key={r.id}>
            <label>
              <input type="checkbox" checked={ruleEnabled(doc, r)} onChange={(e) => apply('lint rule', (d) => void (d.settings.lint[r.id] = { ...d.settings.lint[r.id], enabled: e.target.checked }))} />
              <span>
                {r.label[lang]} <span className={styles.rule}>{r.id}</span>
              </span>
            </label>
            {r.threshold !== undefined && (
              <input
                className="input"
                type="number"
                style={{ width: 72 }}
                aria-label={t('checks.threshold')}
                value={cfg?.threshold ?? r.threshold}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) apply('lint threshold', (d) => void (d.settings.lint[r.id] = { enabled: d.settings.lint[r.id]?.enabled ?? r.defaultEnabled, threshold: v }));
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ChecksTab() {
  const t = useT();
  const lint = useLint();
  const [showIgnored, setShowIgnored] = useState(false);
  if (!lint) return null;
  return (
    <div className={styles.panel}>
      <Section title={`${t('checks.issues')} (${lint.issues.length})`}>
        <div className={styles.counts}>
          <span className={styles.error}>
            {ICON.error} {lint.counts.error}
          </span>
          <span className={styles.warning}>
            {ICON.warning} {lint.counts.warning}
          </span>
          <span className={styles.info}>
            {ICON.info} {lint.counts.info}
          </span>
        </div>
        {lint.issues.length === 0 ? (
          <p className={styles.ok}>✓ {t('checks.allClear')}</p>
        ) : (
          <ul className={styles.list}>
            {lint.issues.map((i) => (
              <IssueRow key={i.key + i.levelId} i={i} />
            ))}
          </ul>
        )}
        {lint.ignored.length > 0 && (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setShowIgnored(!showIgnored)}>
              {t('checks.ignored', { n: lint.ignored.length })}
            </button>
            {showIgnored && (
              <ul className={styles.list}>
                {lint.ignored.map((i) => (
                  <IssueRow key={i.key + i.levelId} i={i} ignored />
                ))}
              </ul>
            )}
          </>
        )}
        <p className={styles.disclaimer}>{t('checks.disclaimer')}</p>
      </Section>
      <Section title={t('checks.checklist')}>
        <Checklist />
      </Section>
      <Section title={t('checks.rules')} defaultOpen={false}>
        <RuleSettings />
      </Section>
    </div>
  );
}
registerLeftTab('checks', ChecksTab);

function LintBadge() {
  const t = useT();
  const lint = useLint();
  if (!lint) return null;
  const { error, warning } = lint.counts;
  return (
    <button type="button" className={styles.badge} onClick={() => useUi.getState().set({ leftTab: 'checks' })} title={t('left.checks')}>
      <span className={error ? styles.error : styles.muted}>
        {ICON.error} {error}
      </span>
      <span className={warning ? styles.warning : styles.muted}>
        {ICON.warning} {warning}
      </span>
    </button>
  );
}
registerStatusExtra(() => <LintBadge />);
