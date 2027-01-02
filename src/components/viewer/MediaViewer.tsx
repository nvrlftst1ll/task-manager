// ============================================================
// [START: Просмотр видео, аудио и pdf (v1.39.0)]
// Видео/аудио — нативный <video>/<audio> с controls (источник:
// вложение, локальный файл или прямая http-ссылка); YouTube —
// iframe-плеер YouTube (клик по карточке в описании открывает
// окно); pdf — встроенный просмотрщик Chromium через iframe с
// data:-URL (plugins: true в окне приложения).
// ============================================================
import { useTranslation } from '../../lib/i18n';
import { youTubeEmbedUrl } from '../../lib/videoLinks';

/** Медиафайл (видео/аудио): нативный плеер Chromium. */
export function MediaPlayer({
  url,
  name,
  isAudio,
}: {
  url: string;
  name: string;
  isAudio: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="viewer viewer--media">
      {isAudio ? (
        <div className="viewer__audio">
          <span className="viewer__name" title={name}>
            {name}
          </span>
          <audio className="viewer__audio-element" src={url} controls aria-label={name} />
        </div>
      ) : (
        <video
          className="viewer__video"
          src={url}
          controls
          autoPlay
          playsInline
          aria-label={t('viewer.videoAria', { name })}
        />
      )}
    </div>
  );
}

/** YouTube-видео: iframe-плеер (autoplay — клик уже состоялся). */
export function YouTubePlayer({ videoId }: { videoId: string }) {
  return (
    <div className="viewer viewer--youtube">
      <div className="viewer__youtube-frame">
        <iframe
          src={youTubeEmbedUrl(videoId)}
          title="YouTube video player"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    </div>
  );
}

/** pdf: встроенный просмотрщик Chromium (iframe + data:-URL). */
export function PdfPlayer({ url, name }: { url: string; name: string }) {
  return (
    <div className="viewer viewer--pdf">
      <iframe className="viewer__pdf-frame" src={url} title={name} aria-label={name} />
    </div>
  );
}
// ============================================================
// [END: Просмотр видео, аудио и pdf]
// ============================================================
