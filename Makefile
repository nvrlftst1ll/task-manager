# ============================================================
# [START: Единая точка входа (методология Based v1.1.4)]
# Makefile — обёртка над npm-скриптами: человек, CI и документация
# используют одни и те же команды. CI-таргеты (в порядке шагов CI):
#   make install → make lint → make audit → make test → make fuzz-ci → make build
# Локальные таргеты:
#   make dev    — запуск в режиме разработки (vite + esbuild + electron)
#   make fuzz   — глубокий фаззинг (1000 итераций, seed 1337)
#   make clean  — очистка артефактов сборки и временных файлов
# Дополнительные таргеты (не входят в CI-цепочку):
#   make typecheck / make test-integration / make test-e2e / make dist
#
# Windows-совместимость: полный набор команд продублирован
# npm-скриптами в package.json (npm run lint, npm test, …) —
# Makefile не является единственным способом запуска (ADR-004).
# ============================================================

SHELL := /bin/sh

.PHONY: install lint audit test fuzz-ci build dev fuzz clean \
        typecheck test-integration test-e2e test-coverage dist format

# ── CI-таргеты (порядок совпадает с шагами build.yml) ──────────

## Установка зависимостей (локально — с постустановкой Electron;
## в CI установка идёт с --ignore-scripts — см. build.yml)
install:
	npm install

## Линт: ESLint, предупреждения считаются ошибками
lint:
	npm run lint

## Аудит производственного дерева зависимостей (0 уязвимостей;
## полный аудит dev-цепочек — см. ADR-006 и errors.md ERR-018)
audit:
	npm run audit

## Unit-тесты + регрессия фаззинга (Vitest)
test:
	npm test

## Фаззинг CI-режима: 100 итераций, seed 42, time-box 30 с/таргет
fuzz-ci:
	npm run fuzz:ci

## Прод-сборка: esbuild (main/preload) + Vite (renderer)
build:
	npm run build

# ── Локальные таргеты ──────────────────────────────────────────

## Разработка: renderer + main-процесс + Electron с hot-reload
dev:
	npm run dev

## Глубокий фаззинг: 1000 итераций, воспроизводимый seed 1337
fuzz:
	npm run fuzz

## Очистка артефактов сборки, кэшей и временных файлов
clean:
	rm -rf dist dist-electron release coverage
	rm -rf node_modules/.vite node_modules/.cache playwright-report test-results

# ── Дополнительные таргеты ─────────────────────────────────────

## Проверка типов TypeScript (renderer + electron-конфиги)
typecheck:
	npm run typecheck

## Интеграционные тесты SQLite (пересобирает better-sqlite3 под Node)
test-integration:
	npm run test:integration

## E2E-тесты Playwright (сборка + запуск Electron; нужен дисплей)
test-e2e:
	npm run test:e2e

## Unit-тесты с отчётом покрытия и порогом 80%
test-coverage:
	npm run test:coverage

## Установщики (electron-builder → release/)
dist:
	npm run dist

## Форматирование Prettier
format:
	npm run format
# ============================================================
# [END: Единая точка входа (методология Based v1.1.4)]
# ============================================================
