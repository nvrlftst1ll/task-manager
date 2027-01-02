// ============================================================
// [START: Просмотр изображений — лайтбокс (v1.39.0)]
// Масштаб рядом ×1.25 (кнопки/колесо/±), поворот кратно 90°,
// «вписать в окно», листание картинок задачи (←/→ и кнопки),
// счётчик «2 / 5». Геометрия — чистая lib/imageViewer (unit+fuzz);
// здесь только DOM: transform картинки и обработчики.
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fitScale,
  IMAGE_MAX_SCALE,
  IMAGE_MIN_SCALE,
  rotateStep,
  rotatedSize,
  zoomStep,
} from '../../lib/imageViewer';
import { useTranslation } from '../../lib/i18n';
import {
  IconChevronLeft,
  IconChevronRight2,
  IconMaximize,
  IconRotateLeft,
  IconRotateRight,
  IconZoomIn,
  IconZoomOut,
} from '../icons';

/** Один просматриваемый файл: id + data:-URL + имя. */
export interface ViewerImage {
  id: string;
  name: string;
  url: string;
}

interface ImageViewerProps {
  /** Картинки задачи в порядке списка вложений. */
  images: ReadonlyArray<ViewerImage>;
  /** Стартовый индекс (клик по конкретной картинке). */
  startIndex: number;
}

export function ImageViewer({ images, startIndex }: ImageViewerProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), images.length - 1));
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);

  const current = images[index];

  // Смена картинки сбрасывает вид: каждая открывается «вписанной»
  useEffect(() => {
    setScale(1);
    setRotation(0);
    setNatural(null);
  }, [index]);

  /** «Вписать в окно» по фактическим размерам картинки и области. */
  const fitToWindow = useCallback(() => {
    if (natural === null || areaRef.current === null) return;
    const box = areaRef.current.getBoundingClientRect();
    setScale(fitScale(natural.width, natural.height, box.width, box.height));
  }, [natural]);

  const next = useCallback(() => {
    setIndex((value) => (images.length <= 1 ? value : (value + 1) % images.length));
  }, [images.length]);
  const previous = useCallback(() => {
    setIndex((value) => (images.length <= 1 ? value : (value - 1 + images.length) % images.length));
  }, [images.length]);

  // Клавиатура лайтбокса: ←/→ листают, +/− масштаб, R — поворот,
  // 0 — «вписать». Хук вешает слушателя на документ — модал
  // держит фокус-трап, но стрелки не таб-навигация (по образцу
  // Esc-обработчиков модалок приложения)
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        next();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previous();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setScale((value) => zoomStep(value, 1));
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setScale((value) => zoomStep(value, -1));
      } else if (event.key === 'r' || event.key === 'R' || event.key === 'к' || event.key === 'К') {
        event.preventDefault();
        setRotation((value) => rotateStep(value, 1));
      } else if (event.key === '0') {
        event.preventDefault();
        fitToWindow();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [next, previous, fitToWindow]);

  const size = useMemo(
    () => rotatedSize(natural?.width ?? 0, natural?.height ?? 0, rotation),
    [natural, rotation],
  );

  if (images.length === 0) {
    return <p className="viewer__empty">{t('viewer.imageMissing')}</p>;
  }

  const zoomPercent = Math.round(scale * 100);
  const canZoomIn = scale < IMAGE_MAX_SCALE - 1e-6;
  const canZoomOut = scale > IMAGE_MIN_SCALE + 1e-6;

  return (
    <div className="viewer viewer--image">
      <div
        className="viewer__stage"
        ref={areaRef}
        // Колесо — масштаб: привычное поведение просмотрщиков
        onWheel={(event) => {
          event.preventDefault();
          setScale((value) => zoomStep(value, event.deltaY < 0 ? 1 : -1));
        }}
      >
        <img
          key={current.id}
          src={current.url}
          alt={current.name}
          className="viewer__image"
          style={{
            transform: `scale(${scale}) rotate(${rotation}deg)`,
            width: size.width > 0 ? size.width : undefined,
          }}
          onLoad={(event) => {
            const image = event.currentTarget;
            setNatural({ width: image.naturalWidth, height: image.naturalHeight });
          }}
        />
      </div>

      {images.length > 1 && (
        <>
          <button
            type="button"
            className="icon-btn viewer__nav viewer__nav--prev"
            onClick={previous}
            aria-label={t('viewer.imagePrevAria')}
            title={t('viewer.imagePrev')}
          >
            <IconChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="icon-btn viewer__nav viewer__nav--next"
            onClick={next}
            aria-label={t('viewer.imageNextAria')}
            title={t('viewer.imageNext')}
          >
            <IconChevronRight2 size={18} />
          </button>
        </>
      )}

      <div className="viewer__toolbar">
        <span className="viewer__name" title={current.name}>
          {current.name}
        </span>
        {images.length > 1 && (
          <span className="viewer__counter" aria-live="polite">
            {index + 1} / {images.length}
          </span>
        )}
        <span className="viewer__zoom-value">{zoomPercent}%</span>
        <span className="viewer__toolbar-spacer" aria-hidden="true" />
        <button
          type="button"
          className="icon-btn"
          onClick={() => setScale((value) => zoomStep(value, -1))}
          disabled={!canZoomOut}
          aria-label={t('viewer.zoomOutAria')}
          title={t('viewer.zoomOut')}
        >
          <IconZoomOut size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setScale((value) => zoomStep(value, 1))}
          disabled={!canZoomIn}
          aria-label={t('viewer.zoomInAria')}
          title={t('viewer.zoomIn')}
        >
          <IconZoomIn size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={fitToWindow}
          disabled={natural === null}
          aria-label={t('viewer.fitAria')}
          title={t('viewer.fit')}
        >
          <IconMaximize size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setRotation((value) => rotateStep(value, -1))}
          aria-label={t('viewer.rotateLeftAria')}
          title={t('viewer.rotateLeft')}
        >
          <IconRotateLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setRotation((value) => rotateStep(value, 1))}
          aria-label={t('viewer.rotateRightAria')}
          title={t('viewer.rotateRight')}
        >
          <IconRotateRight size={16} />
        </button>
      </div>
    </div>
  );
}
// ============================================================
// [END: Просмотр изображений]
// ============================================================
