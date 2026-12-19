import { t } from '../i18n';
import { ImportError } from '../core/io/qplan';
import { NewerSchemaError } from '../core/model/migrations';

export function importErrorMessage(e: unknown): string {
  if (e instanceof NewerSchemaError) return t('file.err.newer', { v: e.found });
  if (e instanceof ImportError) {
    if (e.message.startsWith('invalid:')) return t('file.err.invalid', { detail: e.message.slice(8) });
    return t('file.err.notQplan');
  }
  return t('file.err.generic', { detail: String(e instanceof Error ? e.message : e) });
}
