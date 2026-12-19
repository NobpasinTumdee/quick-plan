import type { Project } from '../model/types';
import { LevelCtx, type LintIssue } from './context';
import { RULES, type LintRule } from './rules';

const extra: LintRule[] = [];
/** Later phases add rules (stairs …). */
export function registerLintRule(r: LintRule): void {
  extra.push(r);
}
export function allRules(): LintRule[] {
  return [...RULES, ...extra];
}

export function ruleEnabled(p: Project, r: LintRule): boolean {
  return p.settings.lint[r.id]?.enabled ?? r.defaultEnabled;
}

export interface LintResult {
  issues: LintIssue[];
  ignored: LintIssue[];
  counts: { error: number; warning: number; info: number };
}

export function runLint(p: Project): LintResult {
  const issues: LintIssue[] = [];
  const ignored: LintIssue[] = [];
  const ign = new Set(p.lintIgnores);
  for (const level of p.levels) {
    const lc = new LevelCtx(p, level);
    for (const r of allRules()) {
      if (!ruleEnabled(p, r)) continue;
      const cfg = p.settings.lint[r.id];
      let found: ReturnType<LintRule['check']>;
      try {
        found = r.check({ lc, threshold: (fb) => cfg?.threshold ?? r.threshold ?? fb });
      } catch (e) {
        console.error('[lint]', r.id, e);
        continue;
      }
      const seen = new Set<string>();
      for (const f of found) {
        const key = `${r.id}:${[...f.entityIds].sort().join(',')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const issue: LintIssue = { ...f, key, ruleId: r.id, severity: r.severity, levelId: level.id, reference: r.reference };
        (ign.has(key) ? ignored : issues).push(issue);
      }
    }
  }
  const order = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    issues,
    ignored,
    counts: { error: issues.filter((i) => i.severity === 'error').length, warning: issues.filter((i) => i.severity === 'warning').length, info: issues.filter((i) => i.severity === 'info').length },
  };
}
