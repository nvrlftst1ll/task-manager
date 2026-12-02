// ============================================================
// [START: Хук темы оформления и цветового профиля]
// Ставит data-theme и data-profile на <html>. Профиль 'default' —
// прежнее поведение: light/dark, а режим system отслеживает
// системную тему через matchMedia. Любой другой профиль закрепляет
// собственный базовый режим (graphite — светлый, forest/ocean —
// тёмный) и переопределяет палитру селектором [data-profile='...'];
// настройка theme при этом сохраняется и вернётся в силу при
// выборе 'default'.
// ============================================================
import { useEffect } from 'react';
import { resolveProfileAttr, resolveThemeMode } from '../lib/theme';
import { useSettingsStore } from '../store/settingsStore';

export function useTheme(): void {
  const theme = useSettingsStore((s) => s.settings.theme);
  const colorProfile = useSettingsStore((s) => s.settings.colorProfile);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      root.dataset.theme = resolveThemeMode(theme, colorProfile, media.matches);
      const profileAttr = resolveProfileAttr(colorProfile);
      if (profileAttr === null) {
        // 'default' — атрибут убираем, палитру задаёт базовая тема
        delete root.dataset.profile;
      } else {
        root.dataset.profile = profileAttr;
      }
    };

    apply();

    // На смену темы ОС реагируем только в режиме default + system:
    // закреплённый профиль и явные light/dark от ОС не зависят
    if (colorProfile === 'default' && theme === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [theme, colorProfile]);
}
// ============================================================
// [END: Хук темы оформления и цветового профиля]
// ============================================================
