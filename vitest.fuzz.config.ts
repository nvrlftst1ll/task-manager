import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// ============================================================
// [START: Конфигурация фаззинг-прогонов (Этап 6)]
// Отдельный конфиг от vitest.config.ts: фаззинг запускается своей
// командой (make fuzz-ci / make fuzz) и не смешивается с обычными
// unit-прогонами. Квоты и seed задаёт tests/fuzz/fuzz.setup.ts
// через переменные окружения FUZZ_NUM_RUNS / FUZZ_SEED.
// ============================================================
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    environment: 'node',
    include: ['tests/fuzz/**/*.fuzz.spec.ts'],
    setupFiles: ['tests/fuzz/fuzz.setup.ts'],
    // Time-box из методологии Based: 30 секунд на таргет в CI.
    // Защита от зависшего свойства, а не от медленных итераций:
    // 100 итераций property-тестов проходят за секунды.
    testTimeout: 30000,
  },
});
// ============================================================
// [END: Конфигурация фаззинг-прогонов (Этап 6)]
// ============================================================
