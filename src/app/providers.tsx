import { useEffect, type ReactNode } from 'react';
import { resolveTheme, useAppSettings } from '../state/appSettings';

/** Keeps <html data-theme / lang / data-paper> in sync with app settings. */
export function AppProviders({ children }: { children: ReactNode }) {
  const theme = useAppSettings((s) => s.theme);
  const lang = useAppSettings((s) => s.lang);
  const whitePaper = useAppSettings((s) => s.whitePaperInDark);

  useEffect(() => {
    const apply = () => document.documentElement.setAttribute('data-theme', resolveTheme(theme));
    apply();
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
  }, [lang]);

  useEffect(() => {
    if (whitePaper) document.documentElement.setAttribute('data-paper', 'white');
    else document.documentElement.removeAttribute('data-paper');
  }, [whitePaper]);

  return <>{children}</>;
}
