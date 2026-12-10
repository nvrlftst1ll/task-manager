// ============================================================
// [START: Картинка-вложение с асинхронным разрешением URL (v1.25.0)]
// data:-URL вложения приходит по IPC (BLOB → base64) — грузим его
// один раз в кэш (lib/attachments) и показываем <img>; до загрузки
// рисуем нейтральную заглушку, при ошибке (вложение удалено) —
// сломанную картинку с alt-текстом.
// ============================================================
import { useEffect, useState } from 'react';
import { resolveAttachmentUrl } from '../lib/attachments';

interface AttachmentImageProps {
  /** id вложения (attachment:<id> в markdown-описании). */
  id: string;
  /** alt-текст (имя файла). */
  alt: string;
  /** Класс <img> (например, markdown__img). */
  className?: string;
}

export function AttachmentImage({ id, alt, className }: AttachmentImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    resolveAttachmentUrl(id)
      .then((resolved) => {
        if (!cancelled) setUrl(resolved);
      })
      .catch(() => {
        // Вложение удалено/недоступно — показываем alt-заглушку
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (failed) {
    return <span className="markdown__image-missing">🖼 {alt}</span>;
  }
  if (url === null) {
    // Заглушка до загрузки: держит размеры картинки, чтобы markdown
    // не «прыгал» при подстановке реального src
    return <span className="markdown__image-loading" aria-label={alt} />;
  }
  return <img src={url} alt={alt} className={className} loading="lazy" />;
}
// ============================================================
// [END: Картинка-вложение]
// ============================================================
