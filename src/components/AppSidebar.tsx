// ============================================================
// [START: Сайдбар приложения (v1.22.0, дерево досок v1.25.0,
// перетаскивание досок/папок + вложенность папок v1.26.2,
// скруглённые углы правого края v1.26.4)]
// Левая панель рабочего стола вошедшего профиля: кнопка
// сворачивания, дерево «Доски» (вложенные папки с досками —
// создание, переименование, перенос мышью в другую папку или в
// корень, удаление и экспорт доски), «Архив» с бейджем числа
// архивных задач и нижний блок — профиль (аватар + имя, клик
// открывает дропдаун с данными, «Редактировать профиль» и
// «Выйти») с кнопкой настроек рядом. Оформление — как у остальных
// компонентов: --panel/--border/акценты, перекрашивается любой
// темой/профилем/кастомной темой. Правый край скруглён сверху и
// снизу (20px, зеркально радиусу окна — global.css, v1.26.4).
// Свёрнутость живёт в uiStore (localStorage) и переживает
// перезапуск; в свёрнутом виде доски показываются буквенными
// чипами, папки разворачивают сайдбар.
//
// Перетаскивание (v1.26.2): доску и папку можно тянуть в любую
// папку (вложенность неограниченная) или на верхний уровень —
// дроп на шапку папки/её содержимое переносит внутрь, дроп на
// свободное место списка — в корень. Папку нельзя бросить в саму
// себя или своего потомка (подсветка цели не включается). Нативный
// HTML5 DnD: состояние перетаскиваемого элемента живёт в контексте
// (dragstart), в dataTransfer кладётся JSON-дубликат.
// ============================================================
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type ReactNode,
} from 'react';
import type { Board, BoardFolder } from '../types';
import { formatDateLong } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { folderPath } from '../lib/boardsTree';
import { useClosing } from '../hooks/useClosing';
import { useBoardsStore } from '../store/boardsStore';
import { useSessionStore } from '../store/sessionStore';
import { useTasksStore } from '../store/tasksStore';
import { useTrashStore } from '../store/trashStore';
import { useUiStore } from '../store/uiStore';
import { useContextMenuStore } from '../store/contextMenuStore';
import { prefersTextMenu } from '../lib/contextMenu';
import { ContextMenuItems } from './ContextMenu';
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
          onContextMenu={(event) => {
            // v1.38.0: клик внутри выделения — меню текста
            if (prefersTextMenu(event.target)) return;
            // Правый клик по самому открытому поповеру не должен
            // открывать второе меню поверх — только глушим системное
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={
                item.danger ? 'sidebar-menu__item sidebar-menu__item--danger' : 'sidebar-menu__item'
              }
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

// ------------------------------------------------------------
// Перетаскивание досок/папок (v1.26.2)
// ------------------------------------------------------------

/** Перетаскиваемый сейчас элемент дерева: доска либо папка. */
interface DragItem {
  kind: 'board' | 'folder';
  id: string;
}

/** Контекст DnD дерева сайдбара: разделяется всеми строками дерева. */
interface SidebarDnd {
  /** Перетаскиваемый элемент либо null, когда драга нет. */
  dragItem: DragItem | null;
  /** Фиксирует начало перетаскивания (dragstart на источнике). */
  beginDrag: (item: DragItem) => void;
  /** Завершает перетаскивание (dragend — сброс в любом случае). */
  endDrag: () => void;
  /** Папка folderId лежит внутри переносимой папки? (запрет циклов) */
  isInsideDraggedFolder: (folderId: string) => boolean;
  /** Дроп на папку: доска/папка переезжает внутрь неё. */
  dropIntoFolder: (folderId: string) => void;
  /** Дроп на свободное место списка: переезд на верхний уровень. */
  dropToRoot: () => void;
}

const SidebarDndContext = createContext<SidebarDnd | null>(null);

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
  const dnd = useContext(SidebarDndContext);

  const isActive = activeBoardId === board.id;
  const menuLabel = t('boards.menuLabel', { name: board.name });
  const dragged = dnd?.dragItem ?? null;
  const isDragging = dragged !== null && dragged.kind === 'board' && dragged.id === board.id;
  // Контекстное меню (v1.33.0): пункты — те же, что у мини-меню «⋮»
  const openContextMenu = useContextMenuStore((s) => s.openMenu);

  // Пункты меню: экспорт → переименование → перенос → удаление.
  // Папки показываются путями («Работа / 2025») — при вложенности
  // одноимённые папки разных уровней различимы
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
        label: t('boards.moveTo', { name: folderPath(folders, folder.id) }),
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
    // Свёрнутый сайдбар: буквенный чип доски (без DnD — дерево
    // нечитаемо в 58px, перетаскивание доступно только в развёрнутом)
    return (
      <button
        type="button"
        className={
          isActive ? 'sidebar-board-chip sidebar-board-chip--active' : 'sidebar-board-chip'
        }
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

  // Развёрнутое дерево: строка доски — источник перетаскивания
  // (в папку или в корень сайдбара)
  const rowClass = [
    'sidebar-board',
    isActive ? 'sidebar-board--active' : '',
    isDragging ? 'sidebar-board--dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rowClass}
      draggable
      onDragStart={(event) => {
        // Дубликат в dataTransfer — на случай внешних для дерева
        // потребителей; логика чтёт состояние из контекста
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'board', id: board.id }));
        dnd?.beginDrag({ kind: 'board', id: board.id });
      }}
      onDragEnd={() => dnd?.endDrag()}
      onContextMenu={(event) => {
        // v1.38.0: клик внутри выделения (например, выделили
        // название доски) — меню текста, не меню доски
        if (prefersTextMenu(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        openContextMenu(
          event.clientX,
          event.clientY,
          <ContextMenuItems items={items} />,
          menuLabel,
        );
      }}
    >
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

/** Папка с досками и вложенными папками в дереве (v1.26.2 — вложенность). */
function FolderRow({ folder }: { folder: BoardFolder }) {
  const boards = useBoardsStore((s) => s.boards);
  const folders = useBoardsStore((s) => s.folders);
  const expanded = useBoardsStore((s) => s.expandedFolders.has(folder.id));
  const toggleFolder = useBoardsStore((s) => s.toggleFolder);
  const openBoardNameDialog = useUiStore((s) => s.openBoardNameDialog);
  const askBoardDelete = useUiStore((s) => s.askBoardDelete);
  const { t } = useTranslation();
  const dnd = useContext(SidebarDndContext);

  const folderBoards = boards.filter((board) => board.folderId === folder.id);
  const childFolders = folders
    .filter((child) => (child.parentId ?? null) === folder.id)
    .sort((a, b) => a.position - b.position);
  // Контекстное меню (v1.33.0): пункты — те же, что у мини-меню «⋮»
  const openContextMenu = useContextMenuStore((s) => s.openMenu);

  const dragged = dnd?.dragItem ?? null;
  const isSelf = dragged !== null && dragged.kind === 'folder' && dragged.id === folder.id;
  // Папка — сам переносимый элемент или его потомок: дроп запрещён
  const isInside = dnd !== null && dnd.isInsideDraggedFolder(folder.id);
  const acceptsDrop = dragged !== null && !isSelf && !isInside;

  const [dropActive, setDropActive] = useState(false);
  // Счётчик входов/выходов: dragenter/dragleave срабатывают на каждом
  // переходе между потомками, подсветка гаснет только при полном выходе
  const dragDepth = useRef(0);

  // Дроп-цель — вся папка (шапка и раскрытое содержимое): дроп внутрь.
  // События глотаются здесь (stopPropagation), чтобы родительская
  // папка и корень не подсвечивались поверх; preventDefault только
  // когда папка может принять дроп (иначе курсор «запрещено»)
  const handleDragEnter = (event: ReactDragEvent) => {
    if (dragged === null) return;
    event.stopPropagation();
    if (!acceptsDrop) return;
    dragDepth.current += 1;
  };
  const handleDragOver = (event: ReactDragEvent) => {
    if (dragged === null) return;
    event.stopPropagation();
    if (!acceptsDrop) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropActive(true);
  };
  const handleDragLeave = (event: ReactDragEvent) => {
    if (dragged === null) return;
    event.stopPropagation();
    if (dragDepth.current > 0) dragDepth.current -= 1;
    if (dragDepth.current === 0) setDropActive(false);
  };
  const handleDrop = (event: ReactDragEvent) => {
    if (dragged === null) return;
    event.stopPropagation();
    dragDepth.current = 0;
    setDropActive(false);
    if (!acceptsDrop) return;
    event.preventDefault();
    dnd?.dropIntoFolder(folder.id);
  };

  const items: MenuItem[] = [
    {
      key: 'create-inside',
      label: t('boards.createFolderIn'),
      icon: <IconPlus size={14} />,
      onSelect: () =>
        openBoardNameDialog({
          mode: 'create-folder',
          targetId: null,
          folderId: folder.id,
          initialName: '',
        }),
    },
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

  const headClass = [
    'sidebar-folder__head',
    dropActive ? 'sidebar-folder__head--drop-target' : '',
    isSelf ? 'sidebar-folder__head--dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={dropActive ? 'sidebar-folder sidebar-folder--drop-target' : 'sidebar-folder'}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={(event) => {
        // v1.38.0: клик внутри выделения — меню текста, не папки
        if (prefersTextMenu(event.target)) return;
        // Правый клик по папке (шапка/фон содержимого; строки досок
        // перехватывают клик собой) — пункты мини-меню «⋮»
        event.preventDefault();
        event.stopPropagation();
        openContextMenu(
          event.clientX,
          event.clientY,
          <ContextMenuItems items={items} />,
          t('boards.folderMenuLabel', { name: folder.name }),
        );
      }}
    >
      {/* Шапка — источник перетаскивания папки (в другую папку/в корень) */}
      <div
        className={headClass}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(
            'text/plain',
            JSON.stringify({ kind: 'folder', id: folder.id }),
          );
          dnd?.beginDrag({ kind: 'folder', id: folder.id });
        }}
        onDragEnd={() => dnd?.endDrag()}
      >
        <button
          type="button"
          className="sidebar-folder__toggle"
          onClick={() => toggleFolder(folder.id)}
          aria-expanded={expanded}
        >
          <span
            className={
              expanded
                ? 'sidebar-folder__chevron'
                : 'sidebar-folder__chevron sidebar-folder__chevron--closed'
            }
            aria-hidden="true"
          >
            <IconChevronDown size={13} />
          </span>
          <IconFolder size={14} />
          <span className="sidebar-folder__name" title={folder.name}>
            {folder.name}
          </span>
          <span className="sidebar-folder__count" aria-hidden="true">
            {folderBoards.length}
          </span>
        </button>
        <MiniMenu items={items} ariaLabel={t('boards.folderMenuLabel', { name: folder.name })} />
      </div>
      {expanded && (
        <div className="sidebar-folder__boards">
          {folderBoards.map((board) => (
            <BoardRow key={board.id} board={board} collapsed={false} />
          ))}
          {childFolders.map((child) => (
            <FolderRow key={child.id} folder={child} />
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
  const openTrash = useUiStore((s) => s.openTrash);
  const openSettings = useUiStore((s) => s.openSettings);
  const openProfile = useUiStore((s) => s.openProfile);
  const openBoardNameDialog = useUiStore((s) => s.openBoardNameDialog);
  const profile = useSessionStore((s) => s.profile);
  const signOut = useSessionStore((s) => s.signOut);
  const folders = useBoardsStore((s) => s.folders);
  const boards = useBoardsStore((s) => s.boards);
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
  const moveBoard = useBoardsStore((s) => s.moveBoard);
  const moveFolder = useBoardsStore((s) => s.moveFolder);
  const showToast = useUiStore((s) => s.showToast);
  // Бейдж архива: счётчик архивных задач профиля
  const archivedCount = useTasksStore((s) => s.archived.length);
  // Бейдж корзины (v1.37.0): счётчик удалённых элементов профиля
  const trashCount = useTrashStore((s) => s.entries.length);
  const { t, language } = useTranslation();

  // Состояние DnD дерева: перетаскиваемый элемент (источник драга
  // пишет сюда через контекст, дроп-цели читают для подсветки)
  const [dragItem, setDragItem] = useState<DragItem | null>(null);

  // Корень сайдбара — дроп-цель «перенести на верхний уровень»
  const [rootDropActive, setRootDropActive] = useState(false);
  const rootDragDepth = useRef(0);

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
  const trashAria = trashCount > 0 ? t('trash.openCount', { count: trashCount }) : t('trash.open');

  // Дерево: корневые доски + папки верхнего уровня (каждая со
  // своими досками и вложенными папками — рекурсивно в FolderRow)
  const rootBoards = boards.filter((board) => board.folderId === null);
  const rootFolders = folders
    .filter((folder) => (folder.parentId ?? null) === null)
    .sort((a, b) => a.position - b.position);

  // Свёрнутый сайдбар: корневые доски + активная (даже из папки —
  // пользователь должен видеть, где находится)
  const collapsedBoards = collapsed
    ? boards.filter((board) => board.folderId === null || board.id === activeBoardId)
    : [];

  // Карта «папка → её родитель»: проверки вложенности при драге
  const parentById = new Map(folders.map((folder) => [folder.id, folder.parentId ?? null]));

  /** Папка folderId лежит внутри папки ancestorId? */
  const isFolderInside = (folderId: string, ancestorId: string): boolean => {
    let current: string | null = folderId;
    for (let guard = 0; guard < 100 && current !== null; guard += 1) {
      if (current === ancestorId) return true;
      current = parentById.get(current) ?? null;
    }
    return false;
  };

  // Контекст DnD: замыкания над актуальным состоянием (объект
  // пересоздаётся на каждом рендере — dragstart → рендер → дроп)
  const dnd: SidebarDnd = {
    dragItem,
    beginDrag: (item) => setDragItem(item),
    endDrag: () => setDragItem(null),
    isInsideDraggedFolder: (folderId) =>
      dragItem !== null && dragItem.kind === 'folder' && isFolderInside(folderId, dragItem.id),
    dropIntoFolder: (folderId) => {
      if (dragItem === null) return;
      if (dragItem.kind === 'board') {
        const board = boards.find((candidate) => candidate.id === dragItem.id);
        // Уже в этой папке — перетаскивание не требуется
        if (!board || board.folderId === folderId) return;
        void moveBoard(board.id, folderId).catch(() => showToast(t('boards.moveFailed'), 'error'));
      } else {
        const folder = folders.find((candidate) => candidate.id === dragItem.id);
        if (!folder || folder.id === folderId) return;
        // Уже внутри этой папки / папка — свой потомок (цикл)
        if ((folder.parentId ?? null) === folderId) return;
        if (isFolderInside(folderId, folder.id)) return;
        void moveFolder(folder.id, folderId).catch(() =>
          showToast(t('boards.moveFolderFailed'), 'error'),
        );
      }
    },
    dropToRoot: () => {
      if (dragItem === null) return;
      if (dragItem.kind === 'board') {
        const board = boards.find((candidate) => candidate.id === dragItem.id);
        if (!board || board.folderId === null) return;
        void moveBoard(board.id, null).catch(() => showToast(t('boards.moveFailed'), 'error'));
      } else {
        const folder = folders.find((candidate) => candidate.id === dragItem.id);
        if (!folder || (folder.parentId ?? null) === null) return;
        void moveFolder(folder.id, null).catch(() =>
          showToast(t('boards.moveFolderFailed'), 'error'),
        );
      }
    },
  };

  // Корень: дроп на свободное место списка (вне папок) — переезд
  // на верхний уровень. Внутри папок события глотаются FolderRow
  const handleRootDragEnter = () => {
    if (dragItem === null) return;
    rootDragDepth.current += 1;
  };
  const handleRootDragOver = (event: ReactDragEvent) => {
    if (dragItem === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setRootDropActive(true);
  };
  const handleRootDragLeave = () => {
    if (dragItem === null) return;
    if (rootDragDepth.current > 0) rootDragDepth.current -= 1;
    if (rootDragDepth.current === 0) setRootDropActive(false);
  };
  const handleRootDrop = (event: ReactDragEvent) => {
    if (dragItem === null) return;
    event.preventDefault();
    rootDragDepth.current = 0;
    setRootDropActive(false);
    dnd.dropToRoot();
  };

  const rootListClass = [
    'sidebar-boards__list',
    rootDropActive ? 'sidebar-boards__list--drop-root' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside
      className={collapsed ? 'app-sidebar app-sidebar--collapsed' : 'app-sidebar'}
      aria-label={t('sidebar.name')}
    >
      <SidebarDndContext.Provider value={dnd}>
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

        {/* Дерево досок (v1.25.0; DnD и вложенность — v1.26.2) */}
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
            <div
              className={rootListClass}
              onDragEnter={handleRootDragEnter}
              onDragOver={handleRootDragOver}
              onDragLeave={handleRootDragLeave}
              onDrop={handleRootDrop}
            >
              {rootBoards.map((board) => (
                <BoardRow key={board.id} board={board} collapsed={false} />
              ))}
              {rootFolders.map((folder) => (
                <FolderRow key={folder.id} folder={folder} />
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
          <div
            className="sidebar-boards sidebar-boards--collapsed"
            aria-label={t('sidebar.boards')}
          >
            {collapsedBoards.map((board) => (
              <BoardRow key={board.id} board={board} collapsed />
            ))}
            {rootFolders.map((folder) => (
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
          <button
            type="button"
            className="sidebar-item"
            onClick={openTrash}
            aria-label={trashAria}
            title={trashAria}
          >
            <IconTrash size={16} />
            <span className="sidebar-item__label">{t('trash.title')}</span>
            {trashCount > 0 && (
              <span className="sidebar-item__badge" aria-hidden="true">
                {trashCount > 99 ? '99+' : trashCount}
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
      </SidebarDndContext.Provider>
    </aside>
  );
}
// ============================================================
// [END: Сайдбар приложения]
// ============================================================
