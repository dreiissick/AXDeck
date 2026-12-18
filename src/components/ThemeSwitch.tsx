import { Moon, Sun } from 'lucide-react';
import type { ConsoleTheme } from '../types';

type ThemeSwitchProps = {
  theme: ConsoleTheme;
  onChange: (theme: ConsoleTheme) => void;
  size?: 'sm' | 'md';
};

export function ThemeSwitch({
  theme,
  onChange,
  size = 'md',
}: ThemeSwitchProps) {
  const isLight = theme === 'terracotta';
  const nextTheme: ConsoleTheme = isLight ? 'charcoal' : 'terracotta';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={
        isLight ? 'Switch to dark mode' : 'Switch to light orange mode'
      }
      title={
        isLight
          ? 'Light mode (Orange) — switch to Dark mode'
          : 'Dark mode — switch to Light mode (Orange)'
      }
      className={`theme-slide ${isLight ? 'is-light' : 'is-dark'} size-${size}`}
      onClick={() => onChange(nextTheme)}
    >
      <span className="theme-slide-thumb" aria-hidden="true" />
      <span className="theme-slide-slot moon" aria-hidden="true">
        <Moon size={size === 'sm' ? 13 : 14} strokeWidth={2.2} />
      </span>
      <span className="theme-slide-slot sun" aria-hidden="true">
        <Sun size={size === 'sm' ? 13 : 14} strokeWidth={2.3} />
      </span>
    </button>
  );
}
