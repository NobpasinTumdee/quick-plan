import { isDictKey, t } from '../i18n';
import { useAppSettings } from '../state/appSettings';

/** Translator handed to the pure view builders: known keys go through i18n, unknown keys give ''. */
export function viewTr(key: string, params?: Record<string, string | number>): string {
  if (key === 'lang') return useAppSettings.getState().lang;
  return isDictKey(key) ? t(key, params) : '';
}
