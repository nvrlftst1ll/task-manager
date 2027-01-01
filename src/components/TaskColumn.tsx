// ============================================================
// [START: Колонка канбан-доски]
// Droppable- и sortable-зона столбца (useSortable даёт и то,
// и другое): карточки можно бросить в любой столбец (подсветка
// isOver), а сам столбец перетаскивается за грип в заголовке
// (порядок сохраняется через columns.reorder). Порог клика
// 6px у PointerSensor отделяет клики по кнопкам меню от drag.
// В заголовке — единое меню «⋮»: переименовать / удалить,
// секция «Цвет» (5 свотчей COLUMN_COLORS + свотч «Свой цвет»,
// разворачивающий ColorPicker прямо в дропдауне) и секция
// «Архивировать выполненные» (у КАЖДОГО столбца): у isDone-столбца
// — «все выполненные» и по тегу, у остальных — отключённый пункт
// с подсказкой. Меню закрывается по клику вне и Esc.
// v1.33.0: содержимое меню вынесено в ColumnMenuBody — его
// использует и дропдаун «⋮» (якорь — кнопка, флип usePopoverFlip),
// и контекстное меню по правому клику на столбец (точка курсора,
// портал ContextMenu). Правый клик во время drag или при открытом
// дропдауне меню не открывает — подавляется.
// ============================================================
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { COLUMN_COLORS, type BoardColumn, type ColumnColorValue, type Task } from '../types';
import { collectTagCounts, pluralizeTasks } from '../lib/archive';
import { isCustomColor } from '../lib/color';
import { sortTasks } from '../lib/filters';
import { useTranslation } from '../lib/i18n';
import { resolveTagColor } from '../lib/tags';
import { useColumnsStore } from '../store/columnsStore';
import { useTagsStore } from '../store/tagsStore';
import { useTasksStore } from '../store/tasksStore';
import { useContextMenuStore } from '../store/contextMenuStore';
import { prefersTextMenu } from '../lib/contextMenu';
import { usePopoverFlip } from '../hooks/usePopoverFlip';
import { useClosing } from '../hooks/useClosing';
import { ColorPicker } from './ColorPicker';
import { TaskCard } from './TaskCard';
import { TagChip } from './TagChip';
import { IconGrip, IconMoreVertical, IconPencil, IconTrash } from './icons';

interface TaskColumnProps {
  column: BoardColumn;
  tasks: Task[];
  /** Фаза «раскрытия» после броска (v1.22.0): класс board-col--dropped. */
  dropping?: boolean;
  /** Открыть модал переименования столбца. */
  onRename: () => void;
  /** Открыть диалог удаления столбца. */
  onDelete: () => void;
}

interface ColumnMenuBodyProps {
  column: BoardColumn;
  tasks: Task[];
  /** Открыть модал переименования столбца. */
  onRename: () => void;
  /** Открыть диалог удаления столбца. */
  onDelete: () => void;
  /** Закрыть меню-контейнер (дропдаун «⋮» или контекстное меню). */
  onRequestClose: () => void;
  /**
   * Сообщает о раскрытии пикера «Свой цвет»: дропдауну «⋮» нужен
   * класс-модификатор ширины (board-col__dropdown--color);
   * контекстное меню справляется само (max-height в .ctx-menu).
   */
  onPickerToggle?: (open: boolean) => void;
}

/**
 * Тело меню столбца (v1.33.0): единый набор пунктов для дропдауна
 * «⋮» и контекстного меню. Состояние раскрытого пикера — внутреннее
 * (перемонтирование тела на каждом открытии контекстного меню
 * сбрасывает его; в дропдауне сброс делает эффект на menuAnim).
 */
function ColumnMenuBody({
  column,
  tasks,
  onRename,
  onDelete,
  onRequestClose,
  onPickerToggle,
}: ColumnMenuBodyProps) {
  const columnsCount = useColumnsStore((s) => s.columns.length);
  const setColor = useColumnsStore((s) => s.setColor);
  const archiveDoneInColumn = useTasksStore((s) => s.archiveDoneInColumn);
  // Тег-чипы пунктов архивации тонированы цветами владельца
  const tagColors = useTagsStore((s) => s.tagColors);
  const { t, language } = useTranslation();
  const sorted = useMemo(() => sortTasks(tasks), [tasks]);
  // ColorPicker «Свой цвет» развёрнут внутри меню (меню не закрывается)
  const [customColorOpen, setCustomColorOpen] = useState(false);
  const toggleCustomColor = (open: boolean) => {
    setCustomColorOpen(open);
    onPickerToggle?.(open);
  };

  // Ограничения удаления: Done защищён семантикой, последний столбец — инвариантом доски
  const deleteDisabled = column.isDone || columnsCount <= 1;
  const deleteTitle = column.isDone
    ? t('column.deleteDoneDisabled')
    : columnsCount <= 1
      ? t('column.deleteLastDisabled')
      : t('column.deleteTitle');

  /** Выбор пункта меню: закрыть контейнер и вызвать действие. */
  const runMenuAction = (action: () => void) => {
    onRequestClose();
    action();
  };

  /**
   * Массовая архивация из меню столбца: скоуп — только этот столбец
   * (undefined = «все выполненные», иначе — задачи с этим тегом).
   */
  const runArchiveAction = (tag?: string) => {
    runMenuAction(() => void archiveDoneInColumn(column.id, tag));
  };

  /**
   * Выбор цвета из секции «Цвет» (пресет или кастомный hex):
   * меню закрывается (как у других действий), ошибка показывается
   * тостом в самом setColor (reject гасим — unhandled rejection
   * не нужен).
   */
  const runColorAction = (color: ColumnColorValue) => {
    runMenuAction(() => {
      setColor(column.id, color).catch(() => undefined);
    });
  };

  // Кастомный hex: классы *--custom + инлайновая переменная цвета
  const customColor = isCustomColor(column.color);

  // Теги задач этого столбца — для пунктов секции архивации
  // (все задачи столбца с isDone считаются выполненными)
  const doneTagCounts = useMemo(() => collectTagCounts(tasks), [tasks]);

  return (
    <>
      {/* Пункты с иконками (как в shadcn dropdown-menu):
          иконка muted + текст; у удаления — danger-цвет текста */}
      <button
        type="button"
        role="menuitem"
        className="board-col__dropdown-item"
        onClick={() => runMenuAction(onRename)}
      >
        <span className="select-option__icon">
          <IconPencil size={15} />
        </span>
        {t('column.rename')}
      </button>
      <button
        type="button"
        role="menuitem"
        className="board-col__dropdown-item board-col__dropdown-item--danger"
        disabled={deleteDisabled}
        title={deleteTitle}
        onClick={() => {
          if (!deleteDisabled) runMenuAction(onDelete);
        }}
      >
        <span className="select-option__icon">
          <IconTrash size={15} />
        </span>
        {t('common.delete')}
      </button>

      {/* Секция смены цвета СУЩЕСТВУЮЩЕГО столбца: один из
          свотчей всегда отмечен — «отсутствия» цвета не бывает;
          свотч «Свой цвет» разворачивает пикер прямо в меню */}
      <div className="board-col__dropdown-separator" aria-hidden="true" />
      <span className="board-col__dropdown-head">{t('column.colorSection')}</span>
      <div className="board-col__swatches" role="group" aria-label={t('column.colorSection')}>
        {COLUMN_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            role="menuitemradio"
            aria-checked={column.color === option}
            aria-label={t(`color.${option}`)}
            title={t(`color.${option}`)}
            className={`board-col__swatch board-col__swatch--${option}${
              column.color === option ? ' board-col__swatch--active' : ''
            }`}
            onClick={() => runColorAction(option)}
          />
        ))}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={customColor}
          aria-label={t('color.custom')}
          title={t('color.custom')}
          className={`board-col__swatch board-col__swatch--custom${
            customColor ? ' board-col__swatch--active' : ''
          }`}
          onClick={() => toggleCustomColor(!customColorOpen)}
        />
      </div>

      {/* Кастомный цвет: пикер разворачивается под свотчами,
          меню остаётся открытым — «Выбрать» закрывает его
          вместе с применением цвета */}
      {customColorOpen && (
        <div className="board-col__color-picker">
          <ColorPicker
            value={column.color}
            presets={COLUMN_COLORS}
            onChange={(picked) => runColorAction(picked as ColumnColorValue)}
            onDone={() => onRequestClose()}
          />
        </div>
      )}

      {/* Секция массовой архивации есть в меню каждого столбца */}
      <div className="board-col__dropdown-separator" aria-hidden="true" />
      <span className="board-col__dropdown-head">{t('column.archiveDone')}</span>

      {column.isDone ? (
        sorted.length > 0 ? (
          <>
            <button
              type="button"
              role="menuitem"
              className="board-col__dropdown-item"
              onClick={() => runArchiveAction()}
            >
              {t('column.archiveAllDone', { count: sorted.length })}
            </button>
            {doneTagCounts.map(({ tag, count }) => (
              <button
                key={tag}
                type="button"
                role="menuitem"
                className="board-col__dropdown-item"
                onClick={() => runArchiveAction(tag)}
              >
                <TagChip tag={tag} color={resolveTagColor(tag, tagColors)} />
                {count} {pluralizeTasks(count, language)}
              </button>
            ))}
          </>
        ) : (
          <button type="button" role="menuitem" className="board-col__dropdown-item" disabled>
            {t('column.archiveNothing')}
          </button>
        )
      ) : (
        <button
          type="button"
          role="menuitem"
          className="board-col__dropdown-item"
          disabled
          title={t('column.archiveNotAvailableHint')}
        >
          {t('column.archiveNotAvailable')}
        </button>
      )}
    </>
  );
}

export function TaskColumn({
  column,
  tasks,
  dropping = false,
  onRename,
  onDelete,
}: TaskColumnProps) {
  // useSortable = useDraggable + useDroppable: столбец и принимает
  // карточки, и сам перетаскивается за грип. data.type отличает
  // drag столбца от drag карточки в KanbanBoard
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isOver,
    isDragging,
    transform,
    transition,
  } = useSortable({
    id: column.id,
    data: { type: 'column' },
    // 150ms — согласовано с CSS-правилом .board-col (transition transform)
    transition: { duration: 150, easing: 'ease' },
  });
  const { t } = useTranslation();
  // Порядок карточек в списке: сортировка кэшируется по ссылке tasks
  // (perfomance-review F2) — ре-рендер столбца не пересортировывает
  const sortedTasks = useMemo(() => sortTasks(tasks), [tasks]);
  const openContextMenu = useContextMenuStore((s) => s.openMenu);
  const closeContextMenu = useContextMenuStore((s) => s.close);
  const [menuOpen, setMenuOpen] = useState(false);
  // Зеркало состояния пикера в теле меню: дропдауну нужен класс
  // ширины board-col__dropdown--color; сам пикер живёт в ColumnMenuBody
  const [customColorOpen, setCustomColorOpen] = useState(false);
  // Флип дропдауна: с раскрытым пикером меню высокое — у низа
  // вьюпорта оно раскрывается вверх, у левого края — вправо;
  // остаток добирается сдвигом (shift → transform)
  const {
    wrapRef: menuRef,
    popRef: dropdownRef,
    side: menuSide,
    shift: menuShift,
  } = usePopoverFlip<HTMLDivElement, HTMLDivElement>(menuOpen, 'br');

  // Выходная анимация (v1.21.0): меню доигрывает fade-out
  // (130 мс) и размонтируется после неё
  const menuAnim = useClosing(menuOpen, 130);

  // Клик вне меню или Esc закрывают дропдаун (только пока он открыт)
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
  }, [menuOpen, menuRef]);

  // После полного размонтирования меню (включая фазу выхода)
  // сбрасываем зеркало пикера — следующее открытие меню начинается
  // с чистого состояния секции «Цвет»; во время fade-out
  // содержимое остаётся как есть (меню не схлопывается)
  useEffect(() => {
    if (!menuAnim.mounted) setCustomColorOpen(false);
  }, [menuAnim.mounted]);

  return (
    <section
      ref={setNodeRef}
      data-column-id={column.id}
      className={`board-col board-col--${isCustomColor(column.color) ? 'custom' : column.color}${isOver ? ' board-col--over' : ''}${isDragging ? ' board-col--dragging' : ''}${dropping ? ' board-col--dropped' : ''}`}
      style={{
        // Кастомный hex столбца: переменная нужна на САМОМ разделе —
        // полоска-псевдоэлемент ::before читает её отсюда (класс
        // board-col--custom разворачивает в --strip-color), точка
        // заголовка берёт её наследованием
        ...(isCustomColor(column.color)
          ? ({ '--custom-color': column.color } as CSSProperties)
          : {}),
        // Сдвиг смещаемых столбцов во время сортировки (translateX)
        transform: CSS.Translate.toString(transform),
        transition: transition ?? undefined,
      }}
      aria-label={t('column.aria', { title: column.title })}
      onContextMenu={(event) => {
        // v1.38.0: клик внутри выделения — меню текста, не столбца
        if (prefersTextMenu(event.target)) return;
        // Правый клик в столбце открывает то же меню, что и «⋮»,
        // в точке курсора. Клик по карточке перехвачен самой
        // карточкой (stopPropagation); во время drag столбца и при
        // открытом дропдауне «⋮» меню не дублируем — подавляем
        if (isDragging || menuOpen) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        openContextMenu(
          event.clientX,
          event.clientY,
          <ColumnMenuBody
            column={column}
            tasks={tasks}
            onRename={onRename}
            onDelete={onDelete}
            onRequestClose={closeContextMenu}
          />,
          t('column.menu', { title: column.title }),
        );
      }}
    >
      {/* Цвет столбца маркируют полоска сверху и точка в заголовке.
          Полоска — CSS-псевдоэлемент .board-col::before (v1.18.1):
          её фон клипается собственным border-radius, поэтому она
          всегда ВНУТРИ верхнего края столбца и повторяет его
          скругление — прежний div-вариант торчал углами за край */}

      <header className="board-col__head">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="board-col__handle"
          title={t('column.dragHandle')}
          aria-label={t('column.dragHandle')}
          {...attributes}
          {...listeners}
        >
          <IconGrip size={14} />
        </button>
        <span
          className={`board-col__dot board-col__dot--${isCustomColor(column.color) ? 'custom' : column.color}`}
          style={
            isCustomColor(column.color)
              ? ({ '--custom-color': column.color } as CSSProperties)
              : undefined
          }
          aria-hidden="true"
        />
        <h2 className="board-col__title">{column.title}</h2>
        <span className="board-col__count">{sortedTasks.length}</span>

        <div className="board-col__menu" ref={menuRef}>
          <button
            type="button"
            className={`icon-btn board-col__menu-btn${menuOpen ? ' board-col__menu-btn--open' : ''}`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t('column.menu', { title: column.title })}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <IconMoreVertical size={14} />
          </button>

          {menuAnim.mounted && (
            <div
              className={`board-col__dropdown board-col__dropdown--archive${
                customColorOpen ? ' board-col__dropdown--color' : ''
              }${menuSide !== 'br' ? ` board-col__dropdown--${menuSide}` : ''}${
                menuAnim.closing ? ' board-col__dropdown--out' : ''
              }`}
              ref={dropdownRef}
              role="menu"
              style={
                menuShift.x !== 0 || menuShift.y !== 0
                  ? { transform: `translate(${menuShift.x}px, ${menuShift.y}px)` }
                  : undefined
              }
              onContextMenu={(event) => {
                // v1.38.0: клик внутри выделения — меню текста
                if (prefersTextMenu(event.target)) return;
                // Правый клик по самому открытому дропдауну не
                // открывает второе меню — только глушим системное
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              <ColumnMenuBody
                column={column}
                tasks={tasks}
                onRename={onRename}
                onDelete={onDelete}
                onRequestClose={() => setMenuOpen(false)}
                onPickerToggle={setCustomColorOpen}
              />
            </div>
          )}
        </div>
      </header>

      <div className="board-col__list">
        {sortedTasks.length === 0 ? (
          <p className="board-col__empty">{t('column.empty')}</p>
        ) : (
          sortedTasks.map((task) => <TaskCard key={task.id} task={task} isDone={column.isDone} />)
        )}
      </div>
    </section>
  );
}
// ============================================================
// [END: Колонка канбан-доски]
// ============================================================
