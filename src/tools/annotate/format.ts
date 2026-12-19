import type { Project } from '../../core/model/types';
import { formatDim } from '../../core/units/format';

/** Dimension value formatter for a project (display unit; metres with 2 decimals by default). */
export function dimFormat(doc: Project): (mm: number) => string {
  const unit = doc.settings.displayUnit;
  return (mm) => formatDim(mm, unit);
}
