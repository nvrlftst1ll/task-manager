// ============================================================
// [START: theme-bootstrap — тема и шрифт до первого пейнта]
// Синхронный скрипт в <head> (до CSS-бандла и React): убирает
// вспышку светлой темы у тёмных/профильных/кастомных тем и FOUT
// при выбранном шрифте интерфейса (app-default-components).
//
// Читает «слепок» последнего применённого состояния темы из
// localStorage (ключ tm:theme-cache; пишет его useTheme). Любая
// ошибка/отсутствие кэша — тихий fallback: тема system по ОС,
// профиль/шрифт не применяются (их подменит React после загрузки
// настроек). Скрипт не выбрасывает исключений никогда.
// ============================================================
(function () {
  'use strict';
  try {
    var raw = window.localStorage.getItem('tm:theme-cache');
    if (!raw) {
      // Нет кэша (первый запуск): честный system-режим по ОС
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light';
      return;
    }
    var snapshot = JSON.parse(raw);
    if (!snapshot || typeof snapshot.theme !== 'string') return;

    document.documentElement.dataset.theme = snapshot.theme === 'dark' ? 'dark' : 'light';

    if (snapshot.profile === null || snapshot.profile === undefined) {
      delete document.documentElement.dataset.profile;
    } else if (typeof snapshot.profile === 'string') {
      document.documentElement.dataset.profile = snapshot.profile;
    }

    // Инлайн-переменные кастомной темы (имя без «--» → значение)
    if (snapshot.vars && typeof snapshot.vars === 'object') {
      var root = document.documentElement;
      for (var name in snapshot.vars) {
        if (Object.prototype.hasOwnProperty.call(snapshot.vars, name)) {
          root.style.setProperty('--' + name, String(snapshot.vars[name]));
        }
      }
    }

    // Шрифт интерфейса: подмена токена до первого пейнта (нет FOUT)
    if (typeof snapshot.fontStack === 'string' && snapshot.fontStack) {
      document.documentElement.style.setProperty('--font-sans', snapshot.fontStack);
    }
  } catch (error) {
    // Битый кэш/недоступный localStorage — приложение само применит
    // тему после загрузки настроек; молчим, консоль не засоряем
  }
})();
// ============================================================
// [END: theme-bootstrap]
// ============================================================
