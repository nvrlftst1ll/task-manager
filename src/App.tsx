// ============================================================
// [START: Корневой компонент приложения]
// Гейт авторизации: пока sessionStore.ready === false — ничего не
// рендерим (ready наступает синхронно при создании стора); без
// профиля — экран входа (TitleBar остаётся: окно можно таскать,
// кнопки окна работают, но чип профиля, FAB и модалки задач
// недоступны); с профилем — доска. Настройки — модальное окно
// (SettingsModal): uiStore.settingsOpen открывает его поверх доски.
// При активации профиля: сид демо-данных (браузер),
// session.setOwner для наблюдателя уведомлений и загрузка задач
// владельца. Поверх основного экрана живут модальные слои:
// онбординг, форма, детали, подтверждение, архив, настройки.
// В правом нижнем углу доски — плавающая кнопка создания задачи,
// видимость которой считает чистая функция isFabVisible.
// Эффект ниже синхронизирует <html lang> с языком интерфейса.
// ============================================================
import { useEffect } from 'react';
import { useTasksStore } from './store/tasksStore';
import { useColumnsStore } from './store/columnsStore';
import { useSettingsStore } from './store/settingsStore';
import { useSessionStore } from './store/sessionStore';
import { useTagsStore } from './store/tagsStore';
import { useBoardsStore } from './store/boardsStore';
import { useTrashStore } from './store/trashStore';
import { useCustomThemesStore } from './store/customThemesStore';
import { useUiStore } from './store/uiStore';
import { useTheme } from './hooks/useTheme';
import { useHotkeys } from './hooks/useHotkeys';
import { useDeadlineToast } from './hooks/useDeadlineToast';
import { useWindowShape } from './hooks/useWindowShape';
import { TitleBar } from './components/TitleBar';
import { ToastStack } from './components/Toast';
import { TaskFormModal } from './components/TaskFormModal';
import { TaskDetailModal } from './components/TaskDetailModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { OnboardingModal } from './components/OnboardingModal';
import { ArchiveModal } from './components/ArchiveModal';
import { TrashModal } from './components/TrashModal';
import { ViewerModal } from './components/viewer/ViewerModal';
import { SettingsModal } from './components/SettingsModal';
import { ProfileModal } from './components/ProfileModal';
import { BoardNameModal } from './components/BoardNameModal';
import { BoardDeleteConfirm } from './components/BoardDeleteConfirm';
import { ExportDialog } from './components/ExportDialog';
import { ContextMenu } from './components/ContextMenu';
import { Fab } from './components/Fab';
import { BoardPage } from './pages/BoardPage';
import { AuthScreen } from './components/AuthScreen';
import { AppSidebar } from './components/AppSidebar';
import { ensureOwnerSeed, getTaskApi } from './lib/api';
import { isFabVisible } from './lib/fab';

export default function App() {
  const loadTasks = useTasksStore((s) => s.load);
  const loadColumns = useColumnsStore((s) => s.load);
  const loadSettings = useSettingsStore((s) => s.load);
  const loadCustomThemes = useCustomThemesStore((s) => s.load);
  const loadTagColors = useTagsStore((s) => s.load);
  const loadBoards = useBoardsStore((s) => s.load);
  const loadTrash = useTrashStore((s) => s.load);
  const activeBoardId = useBoardsStore((s) => s.activeBoardId);
  const boardsLoading = useBoardsStore((s) => s.loading);
  const settingsOpen = useUiStore((s) => s.settingsOpen);

  // Гейт авторизации: профиль и его флаги
  const ready = useSessionStore((s) => s.ready);
  const profile = useSessionStore((s) => s.profile);
  const profileOnboarded = useSessionStore((s) => s.onboarded);

  // Флаги видимости FAB: доска вошедшего профиля без
  // настроек/онбординга/загрузки
  const loading = useTasksStore((s) => s.loading);
  const fabVisible = isFabVisible({
    settingsOpen,
    onboarded: profileOnboarded,
    loading,
    hasProfile: profile !== null,
  });

  // Порядок загрузки: настройки и темы (параллельно). Темы нужны
  // одновременно с настройками: useTheme применяет активную
  // пользовательскую тему, когда оба стора готовы.
  useEffect(() => {
    void loadSettings();
    void loadCustomThemes();
  }, [loadSettings, loadCustomThemes]);

  // Активация профиля: сид (браузер), владелец для наблюдателя
  // уведомлений, дерево досок (v1.25.0) и цвета тегов владельца
  // (чипы тегов на доске/в форме/в архиве тонированы сразу).
  // Задачи грузит отдельный эффект ниже — после появления активной
  // доски (loadBoards валидирует сохранённую и выставляет первую).
  // Срабатывает при входе, регистрации и восстановлении сессии
  // после перезапуска
  useEffect(() => {
    if (!profile) return;
    ensureOwnerSeed(profile.id);
    // fire-and-forget: неудача setOwner не блокирует интерфейс
    getTaskApi()
      .session.setOwner(profile.id)
      .catch((error) => console.error('[session] не удалось задать владельца:', error));
    void loadBoards(profile.id);
    void loadTagColors(profile.id);
    // Корзина профиля (v1.37.0): бейдж сайдбара знает счётчик сразу
    void loadTrash(profile.id);
  }, [profile, loadBoards, loadTagColors, loadTrash]);

  // Задачи активной доски (v1.25.0): срабатывает при входе (когда
  // loadBoards выставит activeBoardId) и при переключении доски в
  // сайдбаре. Пока дерево грузится — ждём (activeBoardId null);
  // если дерево загрузилось, а доски не пришли (ошибка чтения БД) —
  // грузим задачи всех досок владельца, чтобы интерфейс не «завис»
  useEffect(() => {
    if (!profile) return;
    if (activeBoardId === null) {
      if (!boardsLoading) void loadTasks(profile.id, null);
      return;
    }
    void loadTasks(profile.id, activeBoardId);
  }, [profile, activeBoardId, boardsLoading, loadTasks]);

  // Столбцы АКТИВНОЙ доски (v1.42.0): у каждой доски свой набор —
  // грузятся при входе (когда дерево выставит activeBoardId), при
  // переключении доски и сбрасываются при выходе из профиля
  // (activeBoardId → null). Тот же ключ эффекта, что и у задач:
  // селекты формы и канбан узнают столбцы вместе с задачами доски
  useEffect(() => {
    void loadColumns(activeBoardId);
  }, [activeBoardId, loadColumns]);

  // Миграция онбординга: глобальный settings.onboarded старых
  // версий означает «на этой машине онбординг уже проходили» —
  // новые профили помечаются онбордингнутыми автоматически
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const settingsOnboarded = useSettingsStore((s) => s.settings.onboarded);
  const completeOnboarding = useSessionStore((s) => s.completeOnboarding);
  useEffect(() => {
    if (!settingsLoaded || !profile || profileOnboarded) return;
    if (settingsOnboarded) completeOnboarding();
  }, [settingsLoaded, settingsOnboarded, profile, profileOnboarded, completeOnboarding]);

  // Splash-экран Electron (v1.17.0): сигнал «приложение готов»
  // (window.taskApi.appReady() → IPC 'app-ready') отправляется после
  // начальной загрузки данных — настройки, пользовательские темы,
  // столбцы, дерево досок и, для восстановленного профиля, задачи
  // активной доски. Без профиля задачи не ждём: экран входа статичен.
  // Ошибки загрузки не блокируют показ: сторы выставляют флаги и в catch.
  // В браузерном фолбэке window.taskApi нет — optional chaining
  // просто пропускает вызов; StrictMode может вызвать его дважды —
  // это безвредно (main слушает ipcMain.once).
  //
  // v1.26.1 (репорт: появление окна подвисало): сигнал уходит после
  // первого ОТРИСОВАННОГО кадра загруженного интерфейса. Эффект
  // срабатывает сразу после коммита React, но кадр с итоговым деревом
  // браузер мог ещё не собрать — reveal приходился на середину
  // растеризации, и окно показывалось «замершим». Двойной
  // requestAnimationFrame — стандартный идиом «после пейнта»: второй
  // callback означает, что кадр с загруженным UI собран и лежит в
  // текстуре окна (скрытое окно Electron рендерит кадры полным темпом —
  // проверено зондом: visibilityState 'visible', rAF ~60 fps). Фолбэк-
  // таймаут страхует от экзотических случаев стоящего rAF.
  const themesLoaded = useCustomThemesStore((s) => s.loaded);
  const columnsLoading = useColumnsStore((s) => s.loading);
  useEffect(() => {
    if (!ready || !settingsLoaded || !themesLoaded || columnsLoading) return;
    // Доски и задачи ждём только вошедшего профиля: без профиля
    // loadBoards/loadTasks не вызываются вовсе (флаги остались бы
    // true навсегда) — экран входа статичен и готов сразу
    if (profile !== null && (boardsLoading || loading)) return;
    let cancelled = false;
    let sent = false;
    const send = (): void => {
      if (!cancelled && !sent) {
        sent = true;
        window.taskApi?.appReady?.();
      }
    };
    const fallback = setTimeout(send, 250);
    requestAnimationFrame(() => requestAnimationFrame(send));
    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, [ready, settingsLoaded, themesLoaded, columnsLoading, boardsLoading, profile, loading]);

  // Язык интерфейса отражается в <html lang> — для скринридеров
  // и системных подсказок браузера
  const language = useSettingsStore((s) => s.settings.language);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useTheme();
  useHotkeys();
  // Скруглённые углы окна (v1.23.0): класс window-rounded на <html>
  // для прозрачного окна Windows 10 (снимается в maximized/fullscreen;
  // в браузерном фолбэке хук бездействует)
  useWindowShape();
  // Внутренние уведомления о дедлайнах (v1.22.0): тост в текущей
  // цветовой теме рядом с системным уведомлением ОС (в браузерном
  // фолбэке notifications нет — подписка пропускается)
  useDeadlineToast();

  // До готовности стора сессии не рендерим ничего лишнего
  if (!ready) return null;

  return (
    <div className="app-shell">
      <TitleBar />
      <main className="app-body">
        {/* Рабочий стол вошедшего профиля (v1.22.0): слева
            сворачиваемый сайдбар (архив/профиль/настройки),
            справа — страница доски. Экран входа живёт без сайдбара,
            шестерёнка настроек остаётся в шапке */}
        {profile === null ? (
          <AuthScreen />
        ) : (
          <div className="app-workspace">
            <AppSidebar />
            <BoardPage />
          </div>
        )}
      </main>

      {/* Плавающая кнопка — только на доске профиля; модалки
          перекрывают её своим оверлеем (z-index 60 против 40) */}
      <Fab visible={fabVisible} />

      {/* Слои поверх интерфейса */}
      <ToastStack />
      {/* Контекстное меню (v1.33.0): портал в body, содержимое —
          из contextMenuStore; смонтировано всегда — заодно держит
          подавление системного Chromium-меню */}
      <ContextMenu />
      <OnboardingModal />
      <TaskFormModal />
      <TaskDetailModal />
      <ConfirmDialog />
      <ArchiveModal />
      <SettingsModal />
      <TrashModal />
      <ProfileModal />
      <BoardNameModal />
      <BoardDeleteConfirm />
      <ExportDialog />
      <ViewerModal />
    </div>
  );
}
// ============================================================
// [END: Корневой компонент приложения]
// ============================================================
