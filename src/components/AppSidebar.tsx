// ============================================================
// [START: Сайдбар приложения (v1.22.0, дерево досок v1.25.0)]
// Левая панель рабочего стола вошедшего профиля: кнопка
// сворачивания, дерево «Доски» (папки с досками — создание,
// переименование, перенос, удаление и экспорт доски), «Архив»
// с бейджем числа архивных задач и нижний блок — профиль (аватар
// + имя, клик открывает дропдаун с данными, «Редактировать
// профиль» и «Выйти») с кнопкой настроек рядом. Оформление — как
// у остальных компонентов: --panel/--border/акценты, перекрашивается
// любой темой/профилем/кастомной темой. Свёрнутость живёт в
// uiStore (localStorage) и переживает перезапуск; в свёрнутом
// виде доски показываются буквенными чипами, папки разворачивают
// сайдбар.
// ============================================================
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Board, BoardFolder } from '../types';
import { formatDateLong } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { useClosing } from '../hooks/useClosing';
import { useBoardsStore } from '../store/boardsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { useUiStore } from '../store/uiStore';
import {
  IconArchive,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconFolder,
  IconLogOut,
  IconMoreVertical,
  IconPencil,
  IconPlus,
  IconSettings,
  IconExportBox,
  IconTrash,
  IconUser,
} from './icons';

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

/** Пункт мини-меню (доска/папка). */
interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  onSelect: () => void;
}

interface MiniMenuProps {
  items: ReadonlyArray<MenuItem>;
  ariaLabel: string;
}

/**
 * Мини-меню «⋮» (доска/папка): поповер с фазой выхода, закрытие по
 * клику вне и Esc — та же механика, что у дропдауна профиля.
 */
function MiniMenu({ items, ariaLabel }: MiniMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const anim = useClosing(open, 130);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div className="sidebar-menu" ref={rootRef}>
      <button
        type="button"
        className="icon-btn sidebar-menu__trigger"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={ariaLabel}
      >
        <IconMoreVertical size={14} />
      </button>
      {anim.mounted && (
        <div
          className={`sidebar-menu__popover${anim.closing ? ' sidebar-menu__popover--out' : ''}`}
          role="menu"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={item.danger ? 'sidebar-menu__item sidebar-menu__item--danger' : 'sidebar-menu__item'}
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Строка доски в дереве. */
function BoardRow({ board, collapsed }: { board: Board; collapsed: boolean }) {
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
  const setActiveBoard = useBoardsStore((s) => s.setActiveBoard);
  const expandSidebar = useUiStore((s) => s.expandSidebar);
  const openBoardNameDialog = useUiStore((s) => s.openBoardNameDialog);
  const askBoardDelete = useUiStore((s) => s.askBoardDelete);
  const openExportDialog = useUiStore((s) => s.openExportDialog);
  const folders = useBoardsStore((s) => s.folders);
  const moveBoard = useBoardsStore((s) => s.moveBoard);
  const showToast = useUiStore((s) => s.showToast);
  const { t } = useTranslation();

  const isActive = activeBoardId === board.id;
  const menuLabel = t('boards.menuLabel', { name: board.name });

  // Пункты меню: экспорт → переименование → перенос → удаление
  const items: MenuItem[] = [
    {
      key: 'export',
      label: t('boards.export'),
      icon: <IconExportBox size={14} />,
      onSelect: () => openExportDialog({ kind: 'board', id: board.id, name: board.name }),
    },
    {
      key: 'rename',
      label: t('common.rename'),
      icon: <IconPencil size={14} />,
      onSelect: () =>
        openBoardNameDialog({
          mode: 'rename-board',
          targetId: board.id,
          folderId: board.folderId,
          initialName: board.name,
        }),
    },
    // Перенос в папку: корень + все папки, кроме текущей
    ...folders
      .filter((folder) => folder.id !== board.folderId)
      .map((folder) => ({
        key: `move-${folder.id}`,
        label: t('boards.moveTo', { name: folder.name }),
        icon: <IconFolder size={14} />,
        onSelect: () => {
          void moveBoard(board.id, folder.id).catch(() =>
            showToast(t('boards.moveFailed'), 'error'),
          );
        },
      })),
    ...(board.folderId !== null
      ? [
          {
            key: 'move-root',
            label: t('boards.moveToRoot'),
            icon: <IconFolder size={14} />,
            onSelect: () => {
              void moveBoard(board.id, null).catch(() =>
                showToast(t('boards.moveFailed'), 'error'),
              );
            },
          },
        ]
      : []),
    {
      key: 'delete',
      label: t('common.delete'),
      icon: <IconTrash size={14} />,
      danger: true,
      onSelect: () => askBoardDelete({ kind: 'board', id: board.id, name: board.name }),
    },
  ];

  if (collapsed) {
    // Свёрнутый сайдбар: буквенный чип доски
    return (
      <button
        type="button"
        className={isActive ? 'sidebar-board-chip sidebar-board-chip--active' : 'sidebar-board-chip'}
        onClick={() => {
          // В свёрнутом виде клик открывает доску И разворачивает
          // сайдбар: имя доски видно только в развёрнутом дереве
          setActiveBoard(board.id);
          expandSidebar();
        }}
        title={board.name}
        aria-label={board.name}
        aria-current={isActive ? 'page' : undefined}
      >
        {board.name.trim().charAt(0).toUpperCase() || '…'}
      </button>
    );
  }

  return (
    <div className={isActive ? 'sidebar-board sidebar-board--active' : 'sidebar-board'}>
      <button
        type="button"
        className="sidebar-board__button"
        onClick={() => setActiveBoard(board.id)}
        title={board.name}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="sidebar-board__dot" aria-hidden="true" />
        <span className="sidebar-board__name">{board.name}</span>
      </button>
      <MiniMenu items={items} ariaLabel={menuLabel} />
    </div>
  );
}

/** Папка с досками в дереве. */
function FolderRow({ folder, boards }: { folder: BoardFolder; boards: Board[] }) {
  const expanded = useBoardsStore((s) => s.expandedFolders.has(folder.id));
  const toggleFolder = useBoardsStore((s) => s.toggleFolder);
  const openBoardNameDialog = useUiStore((s) => s.openBoardNameDialog);
  const askBoardDelete = useUiStore((s) => s.askBoardDelete);
  const { t } = useTranslation();

  const items: MenuItem[] = [
    {
      key: 'rename',
      label: t('common.rename'),
      icon: <IconPencil size={14} />,
      onSelect: () =>
        openBoardNameDialog({
          mode: 'rename-folder',
          targetId: folder.id,
          folderId: null,
          initialName: folder.name,
        }),
    },
    {
      key: 'delete',
      label: t('common.delete'),
      icon: <IconTrash size={14} />,
      danger: true,
      onSelect: () => askBoardDelete({ kind: 'folder', id: folder.id, name: folder.name }),
    },
  ];

  return (
    <div className="sidebar-folder">
      <div className="sidebar-folder__head">
        <button
          type="button"
          className="sidebar-folder__toggle"
          onClick={() => toggleFolder(folder.id)}
          aria-expanded={expanded}
        >
          <span
            className={expanded ? 'sidebar-folder__chevron' : 'sidebar-folder__chevron sidebar-folder__chevron--closed'}
            aria-hidden="true"
          >
            <IconChevronDown size={13} />
          </span>
          <IconFolder size={14} />
          <span className="sidebar-folder__name" title={folder.name}>
            {folder.name}
          </span>
          <span className="sidebar-folder__count" aria-hidden="true">
            {boards.length}
          </span>
        </button>
        <MiniMenu items={items} ariaLabel={t('boards.folderMenuLabel', { name: folder.name })} />
      </div>
      {expanded && (
        <div className="sidebar-folder__boards">
          {boards.map((board) => (
            <BoardRow key={board.id} board={board} collapsed={false} />
          ))}
        </div>
      )}
    </div>
  );
}

export function AppSidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const expandSidebar = useUiStore((s) => s.expandSidebar);
  const openArchive = useUiStore((s) => s.openArchive);
  const openSettings = useUiStore((s) => s.openSettings);
  const openProfile = useUiStore((s) => s.openProfile);
  const openBoardNameDialog = useUiStore((s) => s.openBoardNameDialog);
  const profile = useSessionStore((s) => s.profile);
  const signOut = useSessionStore((s) => s.signOut);
  const folders = useBoardsStore((s) => s.folders);
  const boards = useBoardsStore((s) => s.boards);
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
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

  // Дерево: корневые доски + папки (каждая со своими досками)
  const rootBoards = boards.filter((board) => board.folderId === null);
  const folderBoards = (folderId: string) => boards.filter((board) => board.folderId === folderId);

  // Свёрнутый сайдбар: корневые доски + активная (даже из папки —
  // пользователь должен видеть, где находится)
  const collapsedBoards = collapsed
    ? boards.filter((board) => board.folderId === null || board.id === activeBoardId)
    : [];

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

      {/* Дерево досок (v1.25.0): папки с досками */}
      {!collapsed && (
        <div className="sidebar-boards">
          <div className="sidebar-boards__head">
            <span className="sidebar-boards__title">{t('sidebar.boards')}</span>
            <div className="sidebar-boards__actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  openBoardNameDialog({
                    mode: 'create-board',
                    targetId: null,
                    folderId: null,
                    initialName: '',
                  })
                }
                aria-label={t('boards.createBoardTitle')}
                title={t('boards.createBoardTitle')}
              >
                <IconPlus size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  openBoardNameDialog({
                    mode: 'create-folder',
                    targetId: null,
                    folderId: null,
                    initialName: '',
                  })
                }
                aria-label={t('boards.createFolderTitle')}
                title={t('boards.createFolderTitle')}
              >
                <IconFolder size={14} />
              </button>
            </div>
          </div>
          <div className="sidebar-boards__list">
            {rootBoards.map((board) => (
              <BoardRow key={board.id} board={board} collapsed={false} />
            ))}
            {folders.map((folder) => (
              <FolderRow key={folder.id} folder={folder} boards={folderBoards(folder.id)} />
            ))}
            {boards.length === 0 && folders.length === 0 && (
              <p className="sidebar-boards__empty">{t('sidebar.noBoards')}</p>
            )}
          </div>
        </div>
      )}

      {/* Свёрнутый режим: чипы досок (только корневые и активная,
          остальное — после разворота: дерево нечитаемо в 58px) */}
      {collapsed && (
        <div className="sidebar-boards sidebar-boards--collapsed" aria-label={t('sidebar.boards')}>
          {collapsedBoards.map((board) => (
            <BoardRow key={board.id} board={board} collapsed />
          ))}
          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              className="sidebar-board-chip"
              onClick={expandSidebar}
              title={folder.name}
              aria-label={t('boards.openFolder', { name: folder.name })}
            >
              <IconFolder size={15} />
            </button>
          ))}
          <button
            type="button"
            className="sidebar-board-chip"
            onClick={expandSidebar}
            aria-label={t('boards.createBoardTitle')}
            title={t('boards.createBoardTitle')}
          >
            <IconPlus size={15} />
          </button>
        </div>
      )}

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
              {profile.avatarImage !== null ? (
                <img src={profile.avatarImage} alt="" />
              ) : (
                getInitials(profile.name)
              )}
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
                  openProfile();
                }}
              >
                <IconUser size={14} />
                {t('profile.edit')}
              </button>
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
