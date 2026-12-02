// ============================================================
// [START: Модальная форма столбца (создание и переименование)]
// Создание: поле «Название» + выбор цвета (5 кружков-свотчей +
// свотч «Свой цвет», разворачивающий ColorPicker c полями
// HEX/RGB; имена цветов — ключи color.*). Переименование: только
// название (цвет СУЩЕСТВУЮЩЕГО столбца меняется секцией «Цвет»
// в меню «⋮»). Валидация — общие чистые функции validation.ts:
// ошибки показываются инлайн у поля.
// ============================================================
import { useState, type FormEvent } from 'react';
import { COLUMN_COLORS, type BoardColumn, type ColumnColorValue, type ColumnInput } from '../types';
import {
  isColumnTitleUnique,
  validateColumnTitle,
  MAX_COLUMN_TITLE_LENGTH,
} from '../lib/validation';
import { isCustomColor } from '../lib/color';
import { useTranslation } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useUiStore } from '../store/uiStore';
import { ColorPicker } from './ColorPicker';
import { Modal } from './Modal';

/** Состояние модалки: создание либо переименование конкретного столбца. */
export type ColumnFormState = { mode: 'create' } | { mode: 'rename'; column: BoardColumn } | null;

interface ColumnFormModalProps {
  state: ColumnFormState;
  onClose: () => void;
}

/** Содержимое формы: живёт только пока открыто окно. */
function ColumnForm({
  state,
  onClose,
}: {
  state: Exclude<ColumnFormState, null>;
  onClose: () => void;
}) {
  const columns = useColumnsStore((s) => s.columns);
  const createColumn = useColumnsStore((s) => s.createColumn);
  const renameColumn = useColumnsStore((s) => s.renameColumn);
  const showToast = useUiStore((s) => s.showToast);
  const { t } = useTranslation();

  const [title, setTitle] = useState(state.mode === 'rename' ? state.column.title : '');
  // Цвет нового столбца: именованный пресет либо кастомный `#rrggbb`
  const [color, setColor] = useState<ColumnColorValue>('slate');
  // ColorPicker «Свой цвет» развёрнут под рядом свотчей (inline)
  const [customColorOpen, setCustomColorOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * Клиентская проверка: формат заголовка + уникальность на доске
   * (сравнение со всеми столбцами, кроме переименовываемого).
   * @returns сообщение об ошибке либо null
   */
  const validate = (): string | null => {
    const titleError = validateColumnTitle(title);
    if (titleError) return titleError;
    const excludeId = state.mode === 'rename' ? state.column.id : undefined;
    if (!isColumnTitleUnique(title, columns, excludeId)) {
      return t('columnForm.duplicate', { title: title.trim() });
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const validationError = validate();
    setError(validationError);
    if (validationError) return;

    setSaving(true);
    try {
      if (state.mode === 'create') {
        const input: ColumnInput = { title: title.trim(), color };
        await createColumn(input);
        showToast(t('toast.columnCreated'));
      } else {
        await renameColumn(state.column.id, title.trim());
        showToast(t('toast.columnRenamed'));
      }
      onClose();
    } catch (submitError) {
      // Ошибка API (гонка с другим окном и т.п.) — инлайн у поля
      setError(submitError instanceof Error ? submitError.message : t('columnForm.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <label className="field">
        <span className="field__label">{t('columnForm.title')}</span>
        <input
          className={`input${error ? ' input--error' : ''}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('columnForm.titlePlaceholder')}
          maxLength={MAX_COLUMN_TITLE_LENGTH}
          autoFocus
          aria-invalid={Boolean(error)}
        />
        {error && <span className="field__error">{error}</span>}
      </label>

      {state.mode === 'create' && (
        <div className="field">
          <span className="field__label">{t('columnForm.color')}</span>
          <div className="swatches" role="radiogroup" aria-label={t('columnForm.colorAria')}>
            {COLUMN_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={color === option}
                aria-label={t('columnForm.swatchAria', { color: t(`color.${option}`) })}
                title={t(`color.${option}`)}
                className={`swatch swatch--${option}${color === option ? ' swatch--active' : ''}`}
                onClick={() => {
                  setColor(option);
                  // выбор пресета сворачивает пикер — цвет уже определён
                  setCustomColorOpen(false);
                }}
              />
            ))}
            {/* «Свой цвет»: разворачивает пикер c HEX/RGB под свотчами */}
            <button
              type="button"
              role="radio"
              aria-checked={isCustomColor(color)}
              aria-label={t('columnForm.swatchAria', { color: t('color.custom') })}
              title={t('color.custom')}
              className={`swatch swatch--custom${isCustomColor(color) ? ' swatch--active' : ''}`}
              onClick={() => setCustomColorOpen((open) => !open)}
            />
          </div>
          {customColorOpen && (
            <div className="column-form__color-picker">
              <ColorPicker
                value={color}
                presets={COLUMN_COLORS}
                onChange={(picked) => setColor(picked as ColumnColorValue)}
                onDone={() => setCustomColorOpen(false)}
              />
            </div>
          )}
        </div>
      )}

      <footer className="modal__foot">
        <button type="button" className="btn" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving
            ? t('common.saving')
            : state.mode === 'create'
              ? t('common.create')
              : t('common.save')}
        </button>
      </footer>
    </form>
  );
}

/** Обёртка над базовым Modal: рендерит форму создания/переименования. */
export function ColumnFormModal({ state, onClose }: ColumnFormModalProps) {
  const { t } = useTranslation();
  const title =
    state === null
      ? ''
      : state.mode === 'create'
        ? t('columnForm.newTitle')
        : t('columnForm.renameTitle');

  return (
    <Modal open={state !== null} title={title} onClose={onClose} width={420}>
      {state && (
        <ColumnForm
          key={state.mode === 'rename' ? state.column.id : 'create'}
          state={state}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
// ============================================================
// [END: Модальная форма столбца]
// ============================================================
