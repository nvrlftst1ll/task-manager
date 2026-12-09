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
    // Шрифты никогда не инлайнятся в data:-URI (v1.21.0): мелкие
    // woff2 (< 4 КБ — срезы cyrillic-ext у JetBrains Mono) по
    // умолчанию превращаются в base64 внутри CSS, а CSP приложения
    // (default-src 'self' без data: в font-src) их блокирует.
    // Файлами они лежат в dist/assets и грузятся как 'self'
    assetsInlineLimit: (filePath: string) => !filePath.endsWith('.woff2'),
  },
});
// [END: Конфигурация Vite для renderer-процесса]
