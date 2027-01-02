// ============================================================
// [START: Геометрия окна просмотра изображений (v1.39.0)]
// Чистая математика лайтбокса: мультипликативный масштаб (шаг ×1.25
// от текущего значения, зажатый в границах — симметричен вокруг
// любой точки, включая 100%), поворот кратно 90° и расчёт
// «вписать в окно». Не знает о DOM — unit + fuzz.
// ============================================================

/** Минимальный масштаб просмотра (px = исходные пиксели × 0.1). */
export const IMAGE_MIN_SCALE = 0.1;

/** Максимальный масштаб просмотра (×8). */
export const IMAGE_MAX_SCALE = 8;

/** Шаг масштабирования: ×1.25 (как у настольных просмотрщиков). */
export const IMAGE_ZOOM_STEP = 1.25;

/**
 * Соседний масштаб: мультипликативный шаг ×1.25 от ТЕКУЩЕГО
 * значения (зажат в границах MIN…MAX). Симметричен вокруг любой
 * точки — включая 100%: 1 → 1.25 → 1 (первый дизайн с фиксирован-
 * ным геометрическим рядом давал 1 → 1.164 → 0.931 — асимметрия,
 * находка e2e). Округление до 4 знаков страхует дрейф float при
 * длинных цепочках шагов.
 * @param current текущий масштаб
 * @param direction +1 (приблизить) либо −1 (отдалить)
 */
export function zoomStep(current: number, direction: 1 | -1): number {
  const factor = direction === 1 ? IMAGE_ZOOM_STEP : 1 / IMAGE_ZOOM_STEP;
  const next = current * factor;
  const clamped = Math.min(Math.max(next, IMAGE_MIN_SCALE), IMAGE_MAX_SCALE);
  return Number(clamped.toFixed(4));
}

/**
 * Поворот на 90° с нормализацией в [0; 360): стрелка «повернуть
 * влево» — −90 (270 после нормализации), «вправо» — +90.
 * @param rotation текущий угол, градусы
 * @param direction +1 (по часовой) либо −1 (против)
 */
export function rotateStep(rotation: number, direction: 1 | -1): number {
  const next = rotation + direction * 90;
  const normalized = ((next % 360) + 360) % 360;
  return normalized;
}

/**
 * Масштаб «вписать в окно»: картинка целиком внутри области с
 * отступами; минимум — MIN_SCALE (большая картинка уменьшается,
 * маленькая не растягивается больше 1:1 — как у просмотрщиков).
 * @param imageWidth ширина картинки, px
 * @param imageHeight высота картинки, px
 * @param boxWidth ширина области просмотра, px
 * @param boxHeight высота области просмотра, px
 * @param padding сумма горизонтальных/вертикальных отступов (запас)
 */
export function fitScale(
  imageWidth: number,
  imageHeight: number,
  boxWidth: number,
  boxHeight: number,
  padding = 32,
): number {
  if (imageWidth <= 0 || imageHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) {
    return 1;
  }
  const availableWidth = Math.max(boxWidth - padding, 1);
  const availableHeight = Math.max(boxHeight - padding, 1);
  const scale = Math.min(availableWidth / imageWidth, availableHeight / imageHeight, 1);
  return Math.max(scale, IMAGE_MIN_SCALE);
}

/**
 * Размеры картинки с учётом поворота: при 90°/270° стороны
 * меняются местами (важно для вписывания в окно).
 * @param width ширина картинки
 * @param height высота картинки
 * @param rotation угол, кратный 90°
 */
export function rotatedSize(
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number } {
  const normalized = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360;
  return normalized === 90 || normalized === 270
    ? { width: height, height: width }
    : { width, height };
}
// ============================================================
// [END: Геометрия окна просмотра изображений]
// ============================================================
