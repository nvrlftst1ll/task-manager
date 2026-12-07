import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// ============================================================
// [START: Конфигурация Vite для renderer-процесса]
// base: './' критичен для Electron: в проде index.html
// загружается по file:// и абсолютные пути ("/assets/...") не работают.
// ============================================================

/** Версия приложения из package.json — единственный источник (тот же, что читает electron app.getVersion()). */
const appVersion = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
).version;

export default defineConfig({
  plugins: [react()],
  base: './',
  // __APP_VERSION__ — для блока «О приложении» в настройках
  // (app-default-components: версия из сборки, не хардкод)
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  // Приложение использует чистый CSS без плагинов; явная установка
  // postcss отключает поиск конфига вверх по дереву каталогов
  // (иначе подхватывается postcss.config соседних проектов)
  css: {
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
// [END: Конфигурация Vite для renderer-процесса]
