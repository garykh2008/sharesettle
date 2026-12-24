import { useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'sharesettle_theme';
// 手機狀態列顏色，需與 index.html 開頭的設定一致
const STATUS_BAR_COLOR = { light: '#FFFFFF', dark: '#0B0F19' };

// 未設定或內容無效時使用淺色
export function parseThemePreference(value: string | null): ThemePreference {
  return value === 'dark' || value === 'system' ? value : 'light';
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): 'light' | 'dark' {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

// 外觀設定只存在此裝置，不隨帳號同步
export function useTheme(): [ThemePreference, (preference: ThemePreference) => void] {
  const [preference, setPreference] = useState(() => parseThemePreference(localStorage.getItem(STORAGE_KEY)));

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = resolveTheme(preference, media.matches);
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', STATUS_BAR_COLOR[theme]);
    };

    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preference]);

  const update = (next: ThemePreference) => {
    localStorage.setItem(STORAGE_KEY, next);
    setPreference(next);
  };

  return [preference, update];
}
