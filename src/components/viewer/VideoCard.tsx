// ============================================================
// [START: Карточка-плеер видеоссылки в описании (v1.39.0)]
// Вместо голой ссылки на видео в тексте рендерится карточка:
// превью (миниатюра YouTube, если онлайн), бейдж домена и кнопка
// «Смотреть в окне приложения». Клик открывает окно просмотра:
// YouTube — iframe-плеер, прямые .mp4/.webm — нативный <video>.
// Ссылки остаются ссылками и в тексте редактора — карточка живёт
// только в рендере.
// ============================================================
import { useState } from 'react';
import { useTranslation } from '../../lib/i18n';
import { httpHost, youTubeThumbUrl } from '../../lib/videoLinks';
import { useViewerStore } from '../../store/viewerStore';
import { IconPlay } from '../icons';

interface VideoCardProps {
  /** Исходная ссылка (http/https). */
  url: string;
  /** Идентификатор YouTube (если ссылка YouTube) — для превью/плеера. */
  videoId: string | null;
}

export function VideoCard({ url, videoId }: VideoCardProps) {
  const { t } = useTranslation();
  const open = useViewerStore((s) => s.open);
  const [thumbFailed, setThumbFailed] = useState(false);
  const host = httpHost(url) ?? '';
  const title = t('markdown.videoTitle', { host });

  const openViewer = () => {
    if (videoId !== null) open({ kind: 'youtube', videoId, url });
    else open({ kind: 'video-url', url });
  };

  return (
    <span className="video-card">
      <button
        type="button"
        className="video-card__button"
        onClick={openViewer}
        aria-label={t('markdown.videoOpenAria', { url })}
        title={t('markdown.videoOpen')}
      >
        <span className="video-card__thumb">
          {videoId !== null && !thumbFailed ? (
            <img
              src={youTubeThumbUrl(videoId)}
              alt={t('markdown.videoThumbAlt', { host })}
              loading="lazy"
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <span className="video-card__thumb-fallback" aria-hidden="true">
              <IconPlay size={22} />
            </span>
          )}
          <span className="video-card__play" aria-hidden="true">
            <IconPlay size={18} />
          </span>
        </span>
        <span className="video-card__meta">
          <span className="video-card__title">{title}</span>
          <span className="video-card__hint">{t('markdown.videoOpen')}</span>
        </span>
      </button>
    </span>
  );
}
// ============================================================
// [END: Карточка-плеер видеоссылки]
// ============================================================
