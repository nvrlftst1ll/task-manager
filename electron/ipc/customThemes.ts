// ============================================================
// [START: IPC пользовательских тем оформления]
// Темы читаются/пишутся в ту же SQLite-базу (таблица
// custom_themes) через чистый репозиторий из repositories.ts.
// save возвращает сохранённую тему (id генерируется при создании),
// remove — оставшийся список (активная тема сбрасывается репозиторем
// транзакционно, отдельного вызова settings:set не нужно).
// ============================================================
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type Database from 'better-sqlite3';
import { createCustomThemeRepository } from './repositories';

/**
 * Регистрирует IPC-каналы пользовательских тем.
 * @param options.getDb поставщик соединения с БД
 */
export function registerCustomThemesIpc(options: { getDb: () => Database.Database }): void {
  ipcMain.handle('custom-themes:list', () => createCustomThemeRepository(options.getDb()).list());

  ipcMain.handle('custom-themes:save', (_event: IpcMainInvokeEvent, input: unknown) => {
    try {
      return createCustomThemeRepository(options.getDb()).save(input);
    } catch (error) {
      console.error('[ipc] ошибка сохранения темы:', error);
      throw error;
    }
  });

  ipcMain.handle('custom-themes:remove', (_event: IpcMainInvokeEvent, id: unknown) => {
    try {
      return createCustomThemeRepository(options.getDb()).remove(id as string);
    } catch (error) {
      console.error('[ipc] ошибка удаления темы:', error);
      throw error;
    }
  });
}
// ============================================================
// [END: IPC пользовательских тем оформления]
// ============================================================
