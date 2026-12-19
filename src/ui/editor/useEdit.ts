import { useDoc } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import type { Level, Project } from '../../core/model/types';

/** Helpers for inspector fields: apply edits, with scrub transactions. */
export function useEdit() {
  const apply = useDoc((s) => s.apply);
  const begin = useDoc((s) => s.begin);
  const commit = useDoc((s) => s.commit);
  return {
    level: (label: string, fn: (lvl: Level, d: Project) => void) => apply({ label, run: (d) => fn(activeLevel(d), d) }),
    doc: (label: string, fn: (d: Project) => void) => apply({ label, run: fn }),
    scrub: { onScrubStart: () => begin('scrub'), onScrubEnd: () => commit() },
  };
}
