// ============================================================
// [START: Диалог подтверждения удаления столбца]
// Пустой столбец удаляется сразу; если в нём есть задачи —
// в диалоге появляется селект «Перенести задачи в…».
// Визуально повторяет ConfirmDialog задачи (те же классы).
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import type { BoardColumn } from '../types';
import { colorToHex } from '../lib/color';
import { useTranslation } from '../lib/i18n';
import { useColumnsStore } from '../store/columnsStore';
import { useTasksStore } from '../store/tasksStore';
import { Modal } from './Modal';
import { Select, ColumnDot, type SelectOption } from './Select';

interface ColumnConfirmDialogProps {
  /** Удаляемый столбец либо null (диалог закрыт). */
  column: BoardColumn | null;
  onClose: () => void;
}

export function ColumnConfirmDialog({ column, onClose }: ColumnConfirmDialogProps) {
  const removeColumn = useColumnsStore((s) => s.removeColumn);
  const columns = useColumnsStore((s) => s.columns);
  const tasks = useTasksStore((s) => s.tasks);
  const { t } = useTranslation();
  const [moveTo, setMoveTo] = useState<string>('');
  const [deleting, setDeleting] = useState(false);

  // Задачи удаляемого столбца и список целей для переноса (стабильные ссылки для эффектов)
  const affected = useMemo(
    () => (column ? tasks.filter((t) => t.columnId === column.id) : []),
    [column, tasks],
  );
  const targets = useMemo(
    () => (column ? columns.filter((c) => c.id !== column.id) : []),
    [column, columns],
  );

  // Дефолтная цель переноса — первый «неготовый» столбец (или просто первый)
  useEffect(() => {
    if (!column || affected.length === 0) return;
    const preferred = targets.find((c) => !c.isDone) ?? targets[0];
    setMoveTo(preferred ? preferred.id : '');
  }, [column, affected.length, targets]);

  // Опции списка целей переноса: точка цвета + название (стиль shadcn)
  const targetOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () =>
      targets.map((target) => ({
        value: target.id,
        label: target.title,
        icon: <ColumnDot color={colorToHex(target.color)} />,
      })),
    [targets],
  );

  const confirm = async () => {
    if (!column) return;
    setDeleting(true);
    try {
      // ошибки уже показаны тостом в columnsStore — здесь молчим
      await removeColumn(column.id, affected.length > 0 ? moveTo : undefined);
    } catch {
      // тост об ошибке показывает columnsStore
    } finally {
      setDeleting(false);
      onClose();
    }
  };

  return (
    <Modal open={Boolean(column)} title={t('columnConfirm.title')} onClose={onClose} width={440}>
      {column && (
        <div>
          <p className="confirm__text">{t('columnConfirm.text', { title: column.title })}</p>

          {affected.length > 0 && (
            <div className="field">
              <span className="field__label">
                {t('columnConfirm.moveTo', { count: affected.length })}
              </span>
              <Select
                value={moveTo}
                onChange={setMoveTo}
                options={targetOptions}
                ariaLabel={t('columnConfirm.moveTarget')}
              />
            </div>
          )}

          <footer className="modal__foot">
            <button type="button" className="btn" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void confirm()}
              disabled={deleting || (affected.length > 0 && moveTo === '')}
            >
              {deleting ? t('common.deleting') : t('common.delete')}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Диалог подтверждения удаления столбца]
// ============================================================
