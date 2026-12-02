import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// ============================================================
// [START: Конфигурация unit/integration/regression-прогонов]
// Unit- и integration-тесты выполняются в Node-окружении.
// Regression — минимальные контрпримеры из фаззинга (Этап 6):
// крутятся вместе с unit, чтобы находки не откатились.
// E2E-тесты (tests/e2e) запускаются отдельно через Playwright,
// фаззинг (tests/fuzz) — отдельным конфигом vitest.fuzz.config.ts.
// Порог покрытия (методология Based): 80% на statements/branches/
// functions/lines при фактических ~89% — запас на колебания,
// база методологии 70% превышена с запасом (ADR-005).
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
    include: [
      'tests/unit/**/*.spec.ts',
      'tests/integration/**/*.spec.ts',
      'tests/regression/**/*.spec.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});
// ============================================================
// [END: Конфигурация unit/integration/regression-прогонов]
// ============================================================
