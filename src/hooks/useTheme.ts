import { useEffect } from 'react';
import * as repo from '../db/repo';
import type { ThemeSetting } from '../db/types';
import { themeMirror } from '../lib/uiState';
import { useLive } from './useLive';
import { useMediaQuery } from './useMediaQuery';

// Matches the top bars, so the phone's status bar blends in.
const THEME_COLORS = { light: '#ffffff', dark: '#1c1f24' } as const;

const isTheme = (v: unknown): v is ThemeSetting => v === 'light' || v === 'dark' || v === 'system';

/** Applies the theme setting (light / dark / follow the system) to the document. */
export function useTheme(): void {
  const settings = useLive(() => repo.getSettings(), []);
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mirrored = themeMirror.get();
  const theme: ThemeSetting = settings?.theme ?? (isTheme(mirrored) ? mirrored : 'system');

  useEffect(() => {
    const resolved = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[resolved]);
    themeMirror.set(theme);
  }, [theme, prefersDark]);
}
