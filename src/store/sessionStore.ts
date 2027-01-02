// ============================================================
// [START: Стор сессии (Zustand) — активный профиль локальной авторизации]
// Читает localStorage при создании стора (синхронно, поэтому ready
// сразу true). Действия signIn/signUp заворачивают синхронный
// lib/auth в Promise: экран входа показывает состояние «Входим…».
// Загрузка задач нового владельца происходит в App через эффект
// на смену profile.id — единая точка и для входа, и для
// восстановления сессии после перезапуска.
// ============================================================
import { create } from 'zustand';
import {
  changePassword as changePasswordLib,
  getSession,
  isProfileOnboarded,
  markProfileOnboarded,
  signIn as signInLib,
  signOut as signOutLib,
  signUp as signUpLib,
  updateProfile as updateProfileLib,
  type ProfilePatch,
  type UserProfile,
} from '../lib/auth';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useBoardsStore } from './boardsStore';
import { useTagsStore } from './tagsStore';
import { useTrashStore } from './trashStore';
import { useViewerStore } from './viewerStore';
import { useTasksStore } from './tasksStore';
import { useUiStore } from './uiStore';

interface SessionState {
  /** Активный профиль либо null (экран входа). */
  profile: UserProfile | null;
  /** Онбординг пройден для ТЕКУЩЕГО профиля (tm:onboarded:<id>). */
  onboarded: boolean;
  /** Хранилище профилей прочитано (синхронно при создании стора). */
  ready: boolean;
  signUp: (email: string, password: string, name?: string) => Promise<UserProfile>;
  signIn: (email: string, password: string) => Promise<UserProfile>;
  /** Смена пароля активного профиля (подтверждается старым). */
  changePassword: (oldPassword: string, newPassword: string) => Promise<UserProfile>;
  /** Редактирование профиля (v1.25.0): никнейм, аватар. */
  updateProfile: (patch: ProfilePatch) => Promise<UserProfile>;
  /** Выход: чистит сессию, списки задач и оверлеи интерфейса. */
  signOut: () => void;
  /** Помечает онбординг текущего профиля пройденным. */
  completeOnboarding: () => void;
}

/** Профиль, восстановленный из localStorage при старте приложения. */
const initialProfile = getSession();

export const useSessionStore = create<SessionState>()((set, get) => ({
  profile: initialProfile,
  onboarded: initialProfile !== null && isProfileOnboarded(initialProfile.id),
  ready: true,

  signUp: async (email, password, name) => {
    const profile = signUpLib(email, password, name);
    // Регистрация = вход: сессия уже открыта, онбординг нового
    // профиля ещё не пройден
    set({ profile, onboarded: isProfileOnboarded(profile.id) });
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.profileCreated'));
    return profile;
  },

  signIn: async (email, password) => {
    const profile = signInLib(email, password);
    set({ profile, onboarded: isProfileOnboarded(profile.id) });
    useUiStore
      .getState()
      .showToast(t(getCurrentLanguage(), 'toast.welcomeBack', { name: profile.name }));
    return profile;
  },

  changePassword: async (oldPassword, newPassword) => {
    // Ошибки (неверный старый пароль, слабый новый) бросаются
    // как есть — UI настроек показывает их у поля; успех — тост
    const profile = changePasswordLib(oldPassword, newPassword);
    set({ profile });
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.passwordChanged'));
    return profile;
  },

  updateProfile: async (patch) => {
    // Ошибки валидации (пустое имя, кривая аватарка) пробрасываются
    // в форму редактора профиля; успех — тост и обновление стора
    const profile = updateProfileLib(patch);
    set({ profile });
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.profileUpdated'));
    return profile;
  },

  signOut: () => {
    signOutLib();
    // Списки задач, дерево досок и цвета тегов сбрасываются БЕЗ
    // загрузки: следующий профиль загрузит свои данные эффектом в App
    useTasksStore.getState().reset();
    useBoardsStore.getState().reset();
    useTagsStore.getState().reset();
    useTrashStore.getState().reset();
    useViewerStore.getState().reset();
    useUiStore.getState().resetOverlays();
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.signedOut'), 'info');
    set({ profile: null, onboarded: false });
  },

  completeOnboarding: () => {
    const { profile } = get();
    if (!profile) return;
    markProfileOnboarded(profile.id);
    set({ onboarded: true });
  },
}));
// ============================================================
// [END: Стор сессии]
// ============================================================
