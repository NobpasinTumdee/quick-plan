import { th } from './th';
import { en } from './en';
import { useAppSettings } from '../state/appSettings';

export type DictKey = keyof typeof th;
export type Dict = Record<DictKey, string>;
export type Lang = 'th' | 'en';

const dicts: Record<Lang, Dict> = { th, en };

export type TParams = Record<string, string | number>;

/** Pure translate function: substitutes `{name}` placeholders. */
export function translate(lang: Lang, key: DictKey, params?: TParams): string {
  const s = dicts[lang][key] ?? dicts.th[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

export function isDictKey(k: string): k is DictKey {
  return k in th;
}

/** Non-React translate using the current app language. */
export function t(key: DictKey, params?: TParams): string {
  return translate(useAppSettings.getState().lang, key, params);
}

/** React hook returning a translate function bound to the current language. */
export function useT(): (key: DictKey, params?: TParams) => string {
  const lang = useAppSettings((s) => s.lang);
  return (key, params) => translate(lang, key, params);
}

export function useLang(): Lang {
  return useAppSettings((s) => s.lang);
}

/** Pick th/en from a bilingual name object. */
export function useLocalName(): (n: { th: string; en: string }) => string {
  const lang = useAppSettings((s) => s.lang);
  return (n) => n[lang] || n.th;
}
