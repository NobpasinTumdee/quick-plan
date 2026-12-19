import { describe, expect, it } from 'vitest';
import { createFromTemplate, TEMPLATE_IDS } from '../templates';
import { createProject } from '../model/factory';
import { rect, room, wallProps } from '../templates/builder';
import { runLint } from './runLint';
import { evaluateChecklist, CHECKLISTS, checklistFor } from './checklists';
import { btuEstimate } from './rules';
import { deleteEntities } from '../../state/deleters';

describe('lint', () => {
  it('no template has lint errors', () => {
    for (const id of TEMPLATE_IDS) {
      const r = runLint(createFromTemplate(id, id, 'th'));
      expect(r.issues.filter((i) => i.severity === 'error').map((i) => i.message.en), id).toEqual([]);
    }
  });

  it('master suite template is fully clean', () => {
    expect(runLint(createFromTemplate('master-suite', 'm', 'th')).issues).toEqual([]);
  });

  it('a 2.40 m wide bedroom raises LAW-BED-AREA with its reference', () => {
    const p = createProject('x');
    const L = p.levels[0];
    room(L, rect(0, 0, 2400, 4000), wallProps(p, 'brick-half'), 'Bed', 'bedroom');
    const hit = runLint(p).issues.find((i) => i.ruleId === 'LAW-BED-AREA');
    expect(hit?.severity).toBe('error');
    expect(hit?.reference?.th).toContain('กฎกระทรวง ฉบับที่ 55');
    expect(hit?.message.en).toContain('2.40');
    // 2.50 m passes
    const q = createProject('y');
    room(q.levels[0], rect(0, 0, 2500, 4000), wallProps(q, 'brick-half'), 'Bed', 'bedroom');
    expect(runLint(q).issues.some((i) => i.ruleId === 'LAW-BED-AREA')).toBe(false);
  });

  it('ignored issues move to the ignored list; disabled rules do not run', () => {
    const p = createProject('x');
    room(p.levels[0], rect(0, 0, 2400, 4000), wallProps(p, 'brick-half'), 'Bed', 'bedroom');
    const key = runLint(p).issues.find((i) => i.ruleId === 'LAW-BED-AREA')!.key;
    p.lintIgnores.push(key);
    const r = runLint(p);
    expect(r.issues.some((i) => i.key === key)).toBe(false);
    expect(r.ignored.some((i) => i.key === key)).toBe(true);
    p.lintIgnores = [];
    p.settings.lint['LAW-BED-AREA'] = { enabled: false };
    expect(runLint(p).issues.some((i) => i.ruleId === 'LAW-BED-AREA')).toBe(false);
  });

  it('BTU estimate rounds up and adds 15% for hot rooms', () => {
    expect(btuEstimate(800, 16, false)).toBe(13000);
    expect(btuEstimate(800, 16, true)).toBe(15000);
  });
});

describe('checklists', () => {
  it('there is a checklist for every habitable/service room type', () => {
    for (const t of ['bedroom', 'master-bedroom', 'kids-bedroom', 'bathroom', 'wc', 'living', 'dining', 'kitchen', 'study', 'laundry'] as const) expect(checklistFor(t), t).toBeTruthy();
    const ids = CHECKLISTS.flatMap((c) => c.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('deleting a bedside outlet unticks the checklist item', () => {
    const p = createFromTemplate('master-suite', 'm', 'th');
    const L = p.levels[0];
    const bed = L.rooms.find((r) => r.roomType === 'master-bedroom')!;
    const state = () => evaluateChecklist(p, L.id, bed.id)!.items.find((i) => i.item.id === 'bed-bedside-outlets')!.state;
    expect(state()).toBe('done');
    const before = evaluateChecklist(p, L.id, bed.id)!.progress;
    const outlet = L.mep.find((m) => m.kind === 'outlet' && m.z === 650)!;
    deleteEntities(L, [outlet.id]);
    expect(state()).toBe('todo');
    expect(evaluateChecklist(p, L.id, bed.id)!.progress).toBeLessThan(before);
    expect(runLint(p).issues.some((i) => i.ruleId === 'USE-BEDSIDE-OUTLET')).toBe(true);
  });

  it('manual items follow room.checklist; auto items can be marked n/a', () => {
    const p = createFromTemplate('master-suite', 'm', 'th');
    const L = p.levels[0];
    const bed = L.rooms.find((r) => r.roomType === 'master-bedroom')!;
    bed.checklist['bed-walls'] = 'done';
    bed.checklist['bed-2way'] = 'na';
    const ev = evaluateChecklist(p, L.id, bed.id)!;
    expect(ev.items.find((i) => i.item.id === 'bed-walls')!.state).toBe('done');
    expect(ev.items.find((i) => i.item.id === 'bed-2way')!.state).toBe('na');
  });
});
