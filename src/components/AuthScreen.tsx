// ============================================================
// [START: Экран входа/регистрации]
// Показывается, пока нет активного профиля (sessionStore.profile
// === null). Центрированная карточка на мягком градиенте палитры,
// сегмент-переключатель «Вход | Регистрация», инлайн-валидация
// полей (те же сообщения, что в lib/auth) и общая ошибка формы
// от auth-модуля. Enter отправляет форму, Esc ведёт себя как
// обычный HTML-элемент (действия по умолчанию не блокируются).
// ============================================================
import { useState, type FormEvent } from 'react';
import { useSessionStore } from '../store/sessionStore';
import { useTranslation } from '../lib/i18n';
import { validateEmail, validateName, validatePassword } from '../lib/auth';

/** Режим экрана: вход существующего профиля или регистрация нового. */
type AuthMode = 'signin' | 'signup';

/** Ошибки полей формы: ключ = поле, form = общая ошибка auth-модуля. */
interface AuthFormErrors {
  name?: string;
  email?: string;
  password?: string;
  confirm?: string;
  form?: string;
}

/** Начальное (пустое) состояние ошибок. */
const NO_ERRORS: AuthFormErrors = {};

/**
 * Проверяет значения полей до вызова auth-модуля. Сообщения
 * возвращает валидация lib/auth на текущем языке интерфейса.
 * @param mode текущий режим формы
 * @param values значения полей
 * @returns объект с ошибками; пустой объект = валидация пройдена
 */
function validateAuthForm(
  mode: AuthMode,
  values: { name: string; email: string; password: string; confirm: string },
  mismatchMessage: string,
): AuthFormErrors {
  const errors: AuthFormErrors = {};

  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;

  const passwordError = validatePassword(values.password);
  if (passwordError) errors.password = passwordError;

  if (mode === 'signup') {
    const nameError = validateName(values.name);
    if (nameError) errors.name = nameError;
    // Подтверждение сверяется только при регистрации
    if (values.confirm !== values.password) {
      errors.confirm = mismatchMessage;
    }
  }

  return errors;
}

/**
 * Экран локальной авторизации: карточка с логотипом приложения,
 * переключателем «Вход | Регистрация» и формой. Активный профиль
 * создаётся/восстанавливается в sessionStore — сам экран ничего
 * не знает о хранилище.
 */
export function AuthScreen() {
  const signIn = useSessionStore((s) => s.signIn);
  const signUp = useSessionStore((s) => s.signUp);
  const { t } = useTranslation();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<AuthFormErrors>(NO_ERRORS);
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === 'signup';

  /** Переключение режима сбрасывает ошибки, но не введённые значения. */
  const switchMode = (next: AuthMode) => {
    if (submitting) return;
    setMode(next);
    setErrors(NO_ERRORS);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    // Сначала клиентская валидация — без обращения к auth-модулю
    const formErrors = validateAuthForm(
      mode,
      { name, email, password, confirm },
      t('auth.passwordsMismatch'),
    );
    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      return;
    }

    setSubmitting(true);
    setErrors(NO_ERRORS);
    try {
      if (isSignUp) {
        await signUp(email, password, name.trim() === '' ? undefined : name.trim());
      } else {
        await signIn(email, password);
      }
      // Успех: профиль в sessionStore, App сам переключит экран
    } catch (error) {
      // Ошибки auth-модуля — человекочитаемые, инлайн над формой
      setErrors({
        form: error instanceof Error ? error.message : t('auth.signInFailed'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-screen">
      <div className="auth-card">
        {/* Фирменная иконка приложения (public/icon.png) — тот же ассет,
            что в title bar, установщиках и витрине (v1.22.1) */}
        <img
          className="auth-card__logo"
          src="icon.png"
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <h1 className="auth-card__title">{t('auth.appTitle')}</h1>
        <p className="auth-card__subtitle">{t('auth.subtitle')}</p>

        <div
          className="segment-tabs auth-card__tabs"
          role="tablist"
          aria-label={t('auth.modeTabs')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`segment-tab${mode === 'signin' ? ' segment-tab--active' : ''}`}
            onClick={() => switchMode('signin')}
          >
            {t('auth.signInTab')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`segment-tab${mode === 'signup' ? ' segment-tab--active' : ''}`}
            onClick={() => switchMode('signup')}
          >
            {t('auth.signUpTab')}
          </button>
        </div>

        <form className="form auth-card__form" onSubmit={submit} noValidate>
          {isSignUp && (
            <label className="field">
              <span className="field__label">{t('auth.name')}</span>
              <input
                className={`input${errors.name ? ' input--error' : ''}`}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('auth.namePlaceholder')}
                autoComplete="name"
                maxLength={80}
                aria-invalid={Boolean(errors.name)}
              />
              {errors.name && (
                <span className="field__error" role="alert">
                  {errors.name}
                </span>
              )}
            </label>
          )}

          <label className="field">
            <span className="field__label">{t('auth.email')}</span>
            <input
              className={`input${errors.email ? ' input--error' : ''}`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              autoComplete="email"
              autoFocus
              aria-invalid={Boolean(errors.email)}
            />
            {errors.email && (
              <span className="field__error" role="alert">
                {errors.email}
              </span>
            )}
          </label>

          <label className="field">
            <span className="field__label">{t('auth.password')}</span>
            <input
              className={`input${errors.password ? ' input--error' : ''}`}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.passwordPlaceholder')}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              aria-invalid={Boolean(errors.password)}
            />
            {errors.password && (
              <span className="field__error" role="alert">
                {errors.password}
              </span>
            )}
          </label>

          {isSignUp && (
            <label className="field">
              <span className="field__label">{t('auth.confirm')}</span>
              <input
                className={`input${errors.confirm ? ' input--error' : ''}`}
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={t('auth.confirmPlaceholder')}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirm)}
              />
              {errors.confirm && (
                <span className="field__error" role="alert">
                  {errors.confirm}
                </span>
              )}
            </label>
          )}

          {errors.form && (
            <div className="form__error" role="alert">
              {errors.form}
            </div>
          )}

          <button
            type="submit"
            className="btn btn--primary btn--lg auth-card__submit"
            disabled={submitting}
          >
            {submitting
              ? isSignUp
                ? t('auth.creatingProfile')
                : t('auth.signingIn')
              : isSignUp
                ? t('auth.createProfile')
                : t('auth.signInButton')}
          </button>
        </form>
      </div>
    </section>
  );
}
// ============================================================
// [END: Экран входа/регистрации]
// ============================================================
