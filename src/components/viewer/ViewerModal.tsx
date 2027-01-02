// ============================================================
// [START: Окно просмотра файлов (v1.39.0)]
// Единая оболочка над просмотрщиками: картинка (зум/поворот/
// листание), текст (чтение/правка/сохранение), pdf, видео/аудио
// (вложение, локальный файл, прямая ссылка) и YouTube-плеер.
// Данные грузит оболочка: вложение — attachments.dataUrl, локальный
// путь — files.read (Electron), текст декодируется UTF-8 с детектом
// невалидных байтов (не-UTF-8 — только чтение). Состояние —
// viewerStore; монтируется в App поверх модала деталей.
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import type { LocalFileData, TaskAttachment } from '../../types';
import { getTaskApi } from '../../lib/api';
import { resolveAttachmentUrl } from '../../lib/attachments';
import { classifyFileKind } from '../../lib/fileKinds';
import { useTranslation, type Translator } from '../../lib/i18n';
import { useViewerStore, type ViewerTarget } from '../../store/viewerStore';
import { Modal } from '../Modal';
import { ImageViewer, type ViewerImage } from './ImageViewer';
import { TextViewer } from './TextViewer';
import { MediaPlayer, PdfPlayer, YouTubePlayer } from './MediaViewer';

/** Загруженное содержимое цели просмотра. */
type LoadedPayload =
  | { kind: 'image'; images: ViewerImage[]; startIndex: number }
  | {
      kind: 'text';
      name: string;
      text: string;
      attachmentId: string | null;
      readOnlyReason?: string;
    }
  | { kind: 'pdf'; name: string; url: string }
  | { kind: 'video'; name: string; url: string }
  | { kind: 'audio'; name: string; url: string }
  | { kind: 'youtube'; videoId: string }
  /** Семантические причины — текст ошибки локализуется в рендере */
  | { kind: 'error'; reason: 'local-unsupported' | 'local-not-found' };

/**
 * Декодирует байты в UTF-8 текст; невалидные последовательности —
 * null (файл в другой кодировке: правки исказили бы его при
 * сохранении, открываем только чтение — UTF-8 round-trip честен).
 */
function decodeUtf8Strict(bytes: Uint8Array): string | null {
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return decoded;
  } catch {
    return null;
  }
}

/** Картинки задачи для лайтбокса: список + data:-URL каждого. */
async function loadTaskImages(taskId: string): Promise<ViewerImage[]> {
  const attachments = await getTaskApi().attachments.list(taskId);
  const images = attachments.filter(
    (attachment) =>
      classifyFileKind(attachment.name, attachment.mime) === 'image' ||
      attachment.mime.startsWith('image/'),
  );
  return Promise.all(
    images.map(async (attachment) => ({
      id: attachment.id,
      name: attachment.name,
      url: await resolveAttachmentUrl(attachment.id),
    })),
  );
}

/** Данные вложения: data:-URL (картинки/медиа/pdf) либо байты (текст). */
async function loadAttachmentPayload(
  target: Extract<ViewerTarget, { kind: 'image' | 'text' | 'pdf' | 'media' }>,
  t: Translator,
): Promise<LoadedPayload> {
  const attachments: TaskAttachment[] = await getTaskApi().attachments.list(target.taskId);
  const attachment = attachments.find((item) => item.id === target.attachmentId);
  if (attachment === undefined) throw new Error('Вложение не найдено');
  const kind = classifyFileKind(attachment.name, attachment.mime);

  if (target.kind === 'image' || kind === 'image') {
    const images = await loadTaskImages(target.taskId);
    const startIndex = Math.max(
      images.findIndex((image) => image.id === target.attachmentId),
      0,
    );
    return { kind: 'image', images, startIndex };
  }
  if (target.kind === 'text' || kind === 'text') {
    // Текст вложения: dataUrl → base64 → байты (getData отсутствует
    // в контракте — dataUrl канальный путь; base64 разбираем здесь)
    const url = await getTaskApi().attachments.dataUrl(attachment.id);
    const base64 = url.slice(url.indexOf(',') + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const text = decodeUtf8Strict(bytes);
    if (text === null) {
      // Не UTF-8: показываем «мягкую» интерпретацию без права правки
      const lossy = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      return {
        kind: 'text',
        name: attachment.name,
        text: lossy,
        attachmentId: null,
        readOnlyReason: t('viewer.textNotUtf8'),
      };
    }
    return { kind: 'text', name: attachment.name, text, attachmentId: attachment.id };
  }
  const url = await getTaskApi().attachments.dataUrl(attachment.id);
  if (kind === 'pdf' || target.kind === 'pdf') return { kind: 'pdf', name: attachment.name, url };
  if (kind === 'audio') return { kind: 'audio', name: attachment.name, url };
  return { kind: 'video', name: attachment.name, url };
}

/** Локальный файл: files.read в Electron; фолбэк — пояснение. */
async function loadLocalPayload(filePath: string, t: Translator): Promise<LoadedPayload> {
  const api = getTaskApi();
  if (api.files === undefined) return { kind: 'error', reason: 'local-unsupported' };
  let file: LocalFileData | null;
  try {
    file = await api.files.read(filePath);
  } catch (error) {
    // Electron оборачивает ошибку IPC-канала в технический префикс
    // «Error invoking remote method 'files:read': Error: …» —
    // пользователю показываем только само сообщение канала
    // (не найден/не файл/лимит размера), без служебного текста
    const raw = error instanceof Error ? error.message : '';
    const stripped = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
    throw new Error(stripped !== '' ? stripped : t('viewer.localNotFound'));
  }
  if (file === null) return { kind: 'error', reason: 'local-not-found' };
  if (file.mime.startsWith('image/')) {
    return {
      kind: 'image',
      images: [{ id: file.path, name: file.name, url: file.dataUrl }],
      startIndex: 0,
    };
  }
  if (file.mime === 'application/pdf') return { kind: 'pdf', name: file.name, url: file.dataUrl };
  if (file.mime.startsWith('audio/')) return { kind: 'audio', name: file.name, url: file.dataUrl };
  if (file.mime.startsWith('video/')) return { kind: 'video', name: file.name, url: file.dataUrl };
  // Текст с диска: только чтение (перезапись пользовательских
  // файлов вне приложения не входит в задачу)
  const text = decodeUtf8Strict(file.bytes);
  return {
    kind: 'text',
    name: file.name,
    text: text ?? new TextDecoder('utf-8', { fatal: false }).decode(file.bytes),
    attachmentId: null,
    readOnlyReason: text === null ? t('viewer.textNotUtf8') : t('viewer.localReadOnly'),
  };
}

export function ViewerModal() {
  const target = useViewerStore((s) => s.target);
  const close = useViewerStore((s) => s.close);
  const { t } = useTranslation();
  const [payload, setPayload] = useState<LoadedPayload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // Загрузка при открытии; закрытие — сброс (каждое открытие живёт
  // с чистого состояния, как окно корзины)
  useEffect(() => {
    if (target === null) {
      setPayload(null);
      setFailed(null);
      return;
    }
    let cancelled = false;
    setPayload(null);
    setFailed(null);
    (async () => {
      try {
        // Аннотация сужает литералы веток до вариантов LoadedPayload
        const loaded: LoadedPayload =
          target.kind === 'local'
            ? await loadLocalPayload(target.path, t)
            : target.kind === 'video-url'
              ? { kind: 'video', name: target.url, url: target.url }
              : target.kind === 'youtube'
                ? { kind: 'youtube', videoId: target.videoId }
                : await loadAttachmentPayload(target, t);
        if (!cancelled) setPayload(loaded);
      } catch (error) {
        console.error('[viewer] не удалось открыть файл:', error);
        if (!cancelled) {
          setFailed(error instanceof Error ? error.message : t('viewer.openFailed'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // t не в зависимостях: сообщения читаются единожды на открытие
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const title = useMemo(() => {
    if (target === null) return '';
    switch (target.kind) {
      case 'youtube':
        return t('viewer.titleVideo');
      case 'video-url':
        return t('viewer.titleVideo');
      case 'local':
        return t('viewer.titleFile');
      default:
        return t('viewer.titleFile');
    }
  }, [target, t]);

  return (
    <Modal
      open={target !== null}
      title={title}
      onClose={close}
      width="92vw"
      className="viewer-modal"
    >
      {failed !== null && <p className="viewer__empty">{failed}</p>}
      {failed === null && payload === null && (
        <div className="viewer__loading" aria-live="polite">
          {t('viewer.loading')}
        </div>
      )}
      {payload !== null && (
        <>
          {payload.kind === 'image' && (
            <ImageViewer images={payload.images} startIndex={payload.startIndex} />
          )}
          {payload.kind === 'text' && (
            <TextViewer
              name={payload.name}
              initialText={payload.text}
              attachmentId={payload.attachmentId}
              readOnlyReason={payload.readOnlyReason}
            />
          )}
          {payload.kind === 'pdf' && <PdfPlayer url={payload.url} name={payload.name} />}
          {payload.kind === 'video' && (
            <MediaPlayer url={payload.url} name={payload.name} isAudio={false} />
          )}
          {payload.kind === 'audio' && (
            <MediaPlayer url={payload.url} name={payload.name} isAudio />
          )}
          {payload.kind === 'youtube' && <YouTubePlayer videoId={payload.videoId} />}
          {payload.kind === 'error' && (
            <p className="viewer__empty">
              {payload.reason === 'local-unsupported'
                ? t('viewer.localUnsupported')
                : t('viewer.localNotFound')}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Окно просмотра файлов]
// ============================================================
