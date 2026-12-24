import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '../theme';

const ICONS = { light: Sun, dark: Moon, system: Monitor };

// 外觀切換，放在頁首讓登入前後與活動內都能使用
export const ThemeSelect: React.FC = () => {
  const [preference, setPreference] = useTheme();
  const Icon = ICONS[preference];

  return (
    <label className="theme-select">
      <Icon size={15} aria-hidden="true" />
      <select aria-label="外觀" value={preference} onChange={(e) => setPreference(e.target.value as ThemePreference)}>
        <option value="light">淺色</option>
        <option value="dark">深色</option>
        <option value="system">跟隨系統</option>
      </select>
    </label>
  );
};
