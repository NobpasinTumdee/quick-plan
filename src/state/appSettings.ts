import { create } from 'zustand';
import type { Lang } from '../i18n';

export type ThemePref = 'system' | 'light' | 'dark';

export interface AppSettings {
  theme: ThemePref;
  lang: Lang;
  /** CSS px per real millimetre on this screen (calibrated with an 85.6 mm credit card). */
  pxPerMm: number;
  whitePaperInDark: boolean;
  trueLineWeights: boolean;
  scrollZooms: boolean;
  leftPanelW: number;
  rightPanelW: number;
  recentColors: string[];
  onboarded: boolean;
}

const KEY = 'qp.app';

export const defaultAppSettings: AppSettings = {
  theme: 'system',
  lang: 'th',
  pxPerMm: 96 / 25.4,
  whitePaperInDark: false,
  trueLineWeights: false,
  scrollZooms: false,
  leftPanelW: 260,
  rightPanelW: 280,
  recentColors: [],
  onboarded: false,
};

function load(): AppSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return { ...defaultAppSettings };
    return { ...defaultAppSettings, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return { ...defaultAppSettings };
  }
}

interface AppSettingsStore extends AppSettings {
  set: (patch: Partial<AppSettings>) => void;
  cycleTheme: () => void;
}

export const useAppSettings = create<AppSettingsStore>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    persist(get());
  },
  cycleTheme: () => {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(get().theme) + 1) % order.length];
    get().set({ theme: next });
  },
}));

function persist(s: AppSettings): void {
  try {
    const data: AppSettings = {
      theme: s.theme,
      lang: s.lang,
      pxPerMm: s.pxPerMm,
      whitePaperInDark: s.whitePaperInDark,
      trueLineWeights: s.trueLineWeights,
      scrollZooms: s.scrollZooms,
      leftPanelW: s.leftPanelW,
      rightPanelW: s.rightPanelW,
      recentColors: s.recentColors,
      onboarded: s.onboarded,
    };
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable */
  }
}

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}
