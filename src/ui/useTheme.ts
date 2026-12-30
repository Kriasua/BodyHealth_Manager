import { useEffect, useLayoutEffect, useState } from 'react';
import type { ThemePreference } from '../domain/types';
import type { StorageRepository } from '../storage/db';

export function useTheme(repository: StorageRepository) {
  const [preference, setPreference] = useState<ThemePreference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [media] = useState(() =>
    window.matchMedia?.('(prefers-color-scheme: dark)')
  );
  const [systemDark, setSystemDark] = useState(media?.matches ?? false);

  useEffect(() => {
    let cancelled = false;
    repository.getTheme().then(
      (saved) => {
        if (!cancelled) setPreference(saved);
      },
      () => {
        if (!cancelled) {
          setPreference('system');
          setError('无法读取主题设置，已跟随系统外观。');
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [repository]);

  useEffect(() => {
    if (!media?.addEventListener) return;
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, [media]);

  const systemTheme = systemDark ? 'dark' : 'light';
  const theme = preference === 'system' ? systemTheme : preference;
  const activeTheme = theme ?? systemTheme;

  useLayoutEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    const originalColor = meta?.content;
    root.dataset.theme = activeTheme;
    if (meta && activeTheme === 'dark') meta.content = '#101619';
    return () => {
      delete root.dataset.theme;
      if (meta && originalColor) meta.content = originalColor;
    };
  }, [activeTheme]);

  async function changeTheme(next: ThemePreference) {
    setPreference(next);
    setError(null);
    try {
      await repository.saveTheme(next);
    } catch {
      setError('主题已切换，但未能保存到本机。');
    }
  }

  return { preference, theme, changeTheme, error };
}
