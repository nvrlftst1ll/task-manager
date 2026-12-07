// ============================================================
// [START: Карточка задачи]
// TaskCardView — чистая презентация (используется и в DragOverlay);
// TaskCard — draggable-обёртка. Клик/Enter открывают детали,
// Space запускает перетаскивание с клавиатуры (dnd-kit).
// Признак «выполнено» приходит от столбца (isDone), а не от задачи.
// Если в описании есть чек-лист — рядом со сниппетом значок
// прогресса «☑ 2/5» (checkboxProgress, интерактивные чек-боксы —
// в модале деталей).
// ============================================================
import { memo, useMemo } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import type { Task } from '../types';
import { formatDeadlineShort } from '../lib/format';
import { useTranslation } from '../lib/i18n';
import { checkboxProgress, markdownToPlain } from '../lib/markdown';
import { resolveTagColor } from '../lib/tags';
import { useTagsStore } from '../store/tagsStore';
import { useUiStore } from '../store/uiStore';
import { IconCalendar } from './icons';
import { TagChip } from './TagChip';

// ============================================================
// [START: Сниппет описания для карточки]
// ============================================================
/** Максимальная длина сниппета описания в карточке. */
const DESCRIPTION_SNIPPET_MAX = 120;

/** Многоточие, добавляемое к обрезанному сниппету. */
const SNIPPET_ELLIPSIS = '…';

/**
 * Готовит однострочный сниппет описания для карточки: Markdown
 * превращается в чистый текст (markdownToPlain), переводы строк —
 * в пробелы, длинный текст обрезается до DESCRIPTION_SNIPPET_MAX
 * символов с многоточием. Разметка не «просачивается» в карточку.
 * @param description исходное описание задачи (может быть пустым)
 * @returns сниппет либо '' (описания нет/в нём только разметка)
 */
function descriptionSnippet(description: string): string {
  const plain = markdownToPlain(description)
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  if (plain.length <= DESCRIPTION_SNIPPET_MAX) {
    return plain;
  }
  return `${plain.slice(0, DESCRIPTION_SNIPPET_MAX).trimEnd()}${SNIPPET_ELLIPSIS}`;
}
// ============================================================
// [END: Сниппет описания для карточки]
// ============================================================

/** Презентационная часть карточки (без drag-логики). Мемоизирована: ре-рендер доски (поиск, drag, модалки) не трогает карточки, чьи props-ссылки стабильны (task — та же ссылка из стора). */
export const TaskCardView = memo(function TaskCardView({
  task,
  overlay = false,
  isDone = false,
}: {
  task: Task;
  overlay?: boolean;
  /** Задача считается выполненной, если её столбец has isDone. */
  isDone?: boolean;
}) {
  const { t, language } = useTranslation();
  // Цвета тегов владельца: чипы карточки всегда тонированы
  // (не интерактивны — выбор цвета живёт в деталях задачи)
  const tagColors = useTagsStore((s) => s.tagColors);
  const deadlineTs = task.deadline ? Date.parse(task.deadline) : null;
  const overdue = deadlineTs !== null && deadlineTs < Date.now() && !isDone;
  // Сниппет — чистый текст без разметки: тяжёлая конвертация кэшируется
  const snippet = useMemo(() => descriptionSnippet(task.description), [task.description]);
  // Прогресс чек-листа описания: «☑ 2/5» рядом со сниппетом, когда
  // в описании есть чек-боксы (checkboxProgress считает их же так же,
  // как интерактивный рендер в деталях). Сканирование кэшируется
  const checklist = useMemo(() => checkboxProgress(task.description), [task.description]);

  return (
    <article
      className={`task-card${overlay ? ' task-card--overlay' : ''}`}
    >
      <div className="task-card__top">
        <span className={`chip chip--prio-${task.priority}`}>{t(`priority.${task.priority}`)}</span>
        {overdue && <span className="task-card__overdue">{t('card.overdue')}</span>}
        {isDone && <span className="task-card__done">{t('card.done')}</span>}
      </div>

      <h4 className="task-card__title">{task.title}</h4>

      {(snippet !== '' || checklist.total > 0) && (
        <p className="task-card__desc">
          {checklist.total > 0 && (
            <span
              className="task-card__checklist"
              aria-label={t('card.checklistProgress', {
                done: checklist.done,
                total: checklist.total,
              })}
            >
              ☑ {checklist.done}/{checklist.total}
            </span>
          )}
          {snippet}
        </p>
      )}

      {(task.deadline || task.tags.length > 0) && (
        <div className="task-card__meta">
          {task.deadline && (
            <span className={`task-card__deadline${overdue ? ' task-card__deadline--late' : ''}`}>
              <IconCalendar size={13} />
              {formatDeadlineShort(task.deadline, language)}
            </span>
          )}
          {task.tags.map((tag) => (
            <TagChip key={tag} tag={tag} color={resolveTagColor(tag, tagColors)} />
          ))}
        </div>
      )}
    </article>
  );
});

/**
 * Draggable-карточка столбца. Мемоизирована (perfomance-review F2):
 * props (task, isDone) — стабильные ссылки/примитивы, поэтому
 * ре-рендер столбца с неизменившимся набором задач пропускает и
 * обёртку, и презентацию целиком (замер: полный ре-рендер доски
 * из 500 карточек ~26 мс → ~0.4 мс при неизменных задачах).
 */
export const TaskCard = memo(function TaskCard({ task, isDone = false }: { task: Task; isDone?: boolean }) {
  const openDetail = useUiStore((s) => s.openDetail);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
  });

  // transform у LiveAnnouncer-ов dnd-kit приходит готовым к CSS
  const style = useMemo(() => ({ transform: CSS.Translate.toString(transform) }), [transform]);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'task-card-wrap task-card-wrap--dragging' : 'task-card-wrap'}
      {...attributes}
      {...listeners}
      onClick={() => openDetail(task.id)}
      onKeyDown={(event) => {
        // Space отдан dnd-kit (старт drag с клавиатуры), Enter — детали
        if (event.key === 'Enter') {
          event.preventDefault();
          openDetail(task.id);
        }
      }}
    >
      <TaskCardView task={task} isDone={isDone} />
    </div>
  );
});
// ============================================================
// [END: Карточка задачи]
// ============================================================
