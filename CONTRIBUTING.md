# CONTRIBUTING — Task Manager

> Назначение: минимальные правила контрибьюции — как поднять окружение,
> проверить изменения и оформить pull request.

## Окружение

- Node.js 20 (>= 20.19) — версия зафиксирована в `.nvmrc` (`nvm use`).
- npm — установка: `npm install` (postinstall сам пересоберёт better-sqlite3
  под Electron; нюансы двойного ABI — в `readme.md`, раздел «Нативный модуль»).

## Проверки перед PR

Команды — через Makefile (единая точка входа, детали — в `handoff.md`):

| Команда | Что проверяет |
|---|---|
| `make lint` | ESLint (предупреждения = ошибки) |
| `make typecheck` | TypeScript: renderer + electron |
| `make test` | Unit-тесты + регрессия фаззинга |
| `make fuzz-ci` | Property-тесты (fast-check, 100 итераций, seed 42) |

`make lint`, `make typecheck`, `make test`, `make fuzz-ci` должны быть зелёными
до открытия PR.

## Стиль кода и коммитов

- TypeScript strict; логику по возможности выносить в чистые модули `src/lib/`
  и `electron/ipc/repositories.ts` — они автоматически попадают под тесты.
- Коммиты — [Conventional Commits](https://www.conventionalcommits.org/ru/):
  `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. Пример:
  `feat: фильтр задач по столбцу в архиве`.
- Ошибки, найденные при разработке, фиксируются записью `ERR-XXX` в
  `errors.md`; прогоны — строкой в `testlog.md`; версии — в `devlog.md` и
  `CHANGELOG.md`.

## Процесс PR

1. Ветка от `main`, изменения + тесты к ним.
2. Локально прогнать проверки (таблица выше).
3. Pull request в `main`. Требуется зелёный CI
   (`.github/workflows/build.yml`: quality → integration → build → e2e);
   упаковка (package/release) в PR не запускается — только по тегам
   `v*.*.*`.
