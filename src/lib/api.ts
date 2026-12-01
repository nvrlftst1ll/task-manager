// ============================================================
// [START: Резолвер API (Electron bridge или localStorage-фолбэк)]
// ============================================================
import type { TaskApi } from '../types';
import { LocalStorageApi } from './localStorageApi';

let fallbackApi: LocalStorageApi | null = null;

/**
 * Возвращает API задач: внутри Electron — window.taskApi
 * (preload + contextBridge), в обычном браузере — адаптер
 * поверх localStorage с демо-данными.
 */
export function getTaskApi(): TaskApi {
  if (typeof window !== 'undefined' && window.taskApi) {
    return window.taskApi;
  }
  if (!fallbackApi) {
    fallbackApi = new LocalStorageApi(window.localStorage);
  }
  return fallbackApi;
}

/**
 * Готовит демо-данные для профиля (только браузерный фолбэк:
 * в Electron данные живут в SQLite, сидов там нет). Вызывается
 * при активации профиля — до первой загрузки его задач.
 * @param ownerId идентификатор профиля-владельца
 */
export function ensureOwnerSeed(ownerId: string): void {
  if (typeof window !== 'undefined' && window.taskApi) return;
  const api = getTaskApi();
  if (api instanceof LocalStorageApi) api.ensureSeed(ownerId);
}
// ============================================================
// [END: Резолвер API]
// ============================================================
