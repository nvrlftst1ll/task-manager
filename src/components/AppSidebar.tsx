// ============================================================
// [START: Сайдбар приложения (v1.22.0)]
// Левая панель рабочего стола вошедшего профиля: кнопка
// сворачивания, «Архив» (переехал из тулбара поиска) с бейджем
// числа архивных задач и нижний блок — профиль (аватар + имя,
// клик открывает дропдаун с данными и «Выйти»; переехал из шапки)
// с кнопкой настроек рядом. Оформление — как у остальных
// компонентов: --panel/--border/акценты, перекрашивается любой
// темой/профилем/кастомной темой. Свёрнутость живёт в uiStore
// (localStorage) и переживает перезапуск.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { formatDateLong } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { useClosing } from '../hooks/useClosing';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import { IconArchive, IconChevronLeft, IconChevronRight, IconLogOut, IconSettings } from './icons';

/**
 * Считает инициалы имени: первые буквы первых двух слов (для
 * одного слова — первая буква), uppercase, максимум 2 символа.
 * @param name отображаемое имя профиля
 */
function getInitials(name: string): string {
  const tokens = name
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return '';
  const first = tokens[0].charAt(0);
  const second = tokens.length > 1 ? tokens[1].charAt(0) : '';
  return `${first}${second}`.toUpperCase();
}

export function AppSidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const openArchive = useUiStore((s) => s.openArchive);
  const openSettings = useUiStore((s) => s.openSettings);
  const profile = useSessionStore((s) => s.profile);
  const signOut = useSessionStore((s) => s.signOut);
  // Бейдж архива: счётчик архивных задач профиля
  const archivedCount = useTasksStore((s) => s.archived.length);
  const { t, language } = useTranslation();

  // Дропдаун профиля: состояние + фаза выхода (как у меню столбца)
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuAnim = useClosing(menuOpen, 130);

  // Клик вне дропдауна или Esc закрывают его; профиль всегда есть —
  // сайдбар рендерится только внутри рабочего стола вошедшего
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // Профиля нет — сайдбар не рендерится вовсе (App рендерит его
  // только на рабочем столе); защита на случай прямого вызова
  if (profile === null) return null;

  const archiveAria =
    archivedCount > 0
      ? t('search.openArchiveCount', { count: archivedCount })
      : t('search.openArchive');

  return (
    <aside
      className={collapsed ? 'app-sidebar app-sidebar--collapsed' : 'app-sidebar'}
      aria-label={t('sidebar.name')}
    >
      {/* Свёртка: иконка смотрит в сторону движения (влево —
          свернуть, вправо — развернуть), как у боковых панелей IDE */}
      <button
        type="button"
        className="sidebar-toggle"
        onClick={toggleSidebar}
        aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      >
        {collapsed ? <IconChevronRight size={16} /> : <IconChevronLeft size={16} />}
      </button>

      {/* Навигация: архив (переехал из тулбара поиска) */}
      <nav className="sidebar-nav">
        <button
          type="button"
          className="sidebar-item"
          onClick={openArchive}
          aria-label={archiveAria}
          title={archiveAria}
        >
          <IconArchive size={16} />
          <span className="sidebar-item__label">{t('search.archive')}</span>
          {archivedCount > 0 && (
            <span className="sidebar-item__badge" aria-hidden="true">
              {archivedCount > 99 ? '99+' : archivedCount}
            </span>
          )}
        </button>
      </nav>

      {/* Низ: профиль с дропдауном + настройки рядом с ним */}
      <div className="sidebar-foot">
        <div className="sidebar-profile-wrap" ref={menuRef}>
          <button
            type="button"
            className={`sidebar-profile${menuOpen ? ' sidebar-profile--open' : ''}`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={profile.name}
          >
            <span
              className={`sidebar-profile__avatar sidebar-profile__avatar--${profile.avatarColor}`}
              aria-hidden="true"
            >
              {getInitials(profile.name)}
            </span>
            <span className="sidebar-profile__name">{profile.name}</span>
          </button>

          {menuAnim.mounted && (
            <div
              className={`sidebar-profile__dropdown${
                menuAnim.closing ? ' sidebar-profile__dropdown--out' : ''
              }`}
              role="menu"
            >
              <div className="sidebar-profile__head">
                <span className="sidebar-profile__head-name">{profile.name}</span>
                <span className="sidebar-profile__head-email">{profile.email}</span>
                <span className="sidebar-profile__head-since">
                  {t('profile.since', { date: formatDateLong(profile.createdAt, language) })}
                </span>
              </div>
              <button
                type="button"
                role="menuitem"
                className="sidebar-profile__logout"
                onClick={() => {
                  setMenuOpen(false);
                  signOut();
                }}
              >
                <IconLogOut size={14} />
                {t('profile.signOut')}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="sidebar-gear"
          onClick={openSettings}
          aria-label={t('titlebar.settings')}
          title={t('titlebar.settings')}
        >
          <IconSettings size={16} />
        </button>
      </div>
    </aside>
  );
}
// ============================================================
// [END: Сайдбар приложения]
// ============================================================
