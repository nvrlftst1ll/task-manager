// ============================================================
// [START: Редактор профиля (v1.25.0)]
// Аватар + никнейм: загрузка картинки (кадрируется в квадрат
// 256×256 на canvas), выбор цвета монохраммы (когда картинки нет),
// смена отображаемого имени. Открывается из дропдауна профиля в
// сайдбаре (uiStore.profileOpen).
// ============================================================
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AVATAR_PALETTE, type AvatarColor } from '../lib/auth';
import { useTranslation } from '../lib/i18n';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { Modal } from './Modal';
import { IconUser } from './icons';

/** Целевой размер аватарки: квадрат 256×256 (дата-URL ~30–80 КБ). */
const AVATAR_SIZE = 256;

/** Считает инициалы имени (общая логика с сайдбаром). */
function getInitials(name: string): string {
  const tokens = name
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return '';
  const first = tokens[0].charAt(0);
  const second = tokens.length > 1 ? tokens[1].charAt(0) : '';
  return `${first}${second}`.toUpperCase();
}

/**
 * Кадрирует картинку в квадрат AVATAR_SIZE×AVATAR_SIZE (cover) и
 * кодирует в data:-URL: без canvas большие фото не влезли бы в
 * профиль (лимит 400 КБ строки).
 * @param file выбранная картинка
 * @returns data:-URL JPEG (с альфой PNG не нужен — аватар на подложке)
 */
async function fileToAvatarDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('decode failed'));
    element.src = dataUrl;
  });
  // Cover-кроп: масштаб по большей стороне, центр — по центру картинки
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d');
  if (context === null) return dataUrl;
  const scale = Math.max(AVATAR_SIZE / image.width, AVATAR_SIZE / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(
    image,
    (AVATAR_SIZE - width) / 2,
    (AVATAR_SIZE - height) / 2,
    width,
    height,
  );
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function ProfileModal() {
  const open = useUiStore((s) => s.profileOpen);
  const closeProfile = useUiStore((s) => s.closeProfile);
  const showToast = useUiStore((s) => s.showToast);
  const profile = useSessionStore((s) => s.profile);
  const updateProfile = useSessionStore((s) => s.updateProfile);
  const { t } = useTranslation();

  // Черновик формы живёт, пока открыт модал: сбрасывается при открытии
  const [name, setName] = useState('');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>('emerald');
  const [avatarImage, setAvatarImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // Синхронизация черновика с профилем: при открытии (и смене профиля)
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  if (open && profile !== null && syncedFor !== profile.id) {
    setSyncedFor(profile.id);
    setName(profile.name);
    setAvatarColor(profile.avatarColor);
    setAvatarImage(profile.avatarImage);
    setError(null);
  }
  if (!open && syncedFor !== null) setSyncedFor(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    if (!file.type.startsWith('image/')) {
      setError(t('profile.avatarInvalid'));
      return;
    }
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setAvatarImage(dataUrl);
      setError(null);
    } catch (error) {
      console.error('[profile] не удалось обработать аватар:', error);
      setError(t('profile.avatarInvalid'));
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (profile === null) return;
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setError(t('auth.errorNameEmpty'));
      return;
    }
    setSaving(true);
    try {
      // Патч отправляем целиком: все три поля редактируются здесь
      await updateProfile({ name: trimmed, avatarColor, avatarImage });
      closeProfile();
    } catch (updateError) {
      // Ошибка валидации (длинное имя/кривая аватарка) — у поля формы
      setError(
        updateError instanceof Error ? updateError.message : t('profile.updateFailed'),
      );
      showToast(t('profile.updateFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open && profile !== null}
      title={t('profile.editTitle')}
      onClose={closeProfile}
      width={460}
      className="modal--profile"
    >
      {open && profile !== null && (
        <form className="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          {/* Аватар: картинка (cover) либо монохрамма выбранного цвета */}
          <div className="profile-editor__avatar-row">
            <span
              className={`profile-editor__avatar sidebar-profile__avatar--${avatarColor}`}
              aria-hidden="true"
            >
              {avatarImage !== null ? (
                <img src={avatarImage} alt={profile.name} />
              ) : (
                getInitials(name || profile.name)
              )}
            </span>
            <div className="profile-editor__avatar-actions">
              <button
                type="button"
                className="btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <IconUser size={14} />
                {t('profile.uploadPhoto')}
              </button>
              {avatarImage !== null && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setAvatarImage(null)}
                >
                  {t('profile.removePhoto')}
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => void handleFile(e)}
                aria-label={t('profile.uploadPhoto')}
                tabIndex={-1}
              />
            </div>
          </div>

          {/* Цвет монохраммы (применяется, когда картинки нет) */}
          <div className="field">
            <span className="field__label">{t('profile.avatarColor')}</span>
            <div className="profile-editor__palette" role="radiogroup" aria-label={t('profile.avatarColor')}>
              {AVATAR_PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={avatarColor === color && avatarImage === null}
                  className={`profile-editor__swatch profile-editor__swatch--${color}${
                    avatarColor === color ? ' profile-editor__swatch--active' : ''
                  }`}
                  onClick={() => {
                    setAvatarColor(color);
                    // Выбор цвета возвращает монохрамму (картинку снимаем):
                    // иначе свотч «не работает» и вводит в заблуждение
                    setAvatarImage(null);
                  }}
                  aria-label={color}
                />
              ))}
            </div>
          </div>

          {/* Никнейм */}
          <label className="field">
            <span className="field__label">{t('profile.nickname')}</span>
            <input
              className={`input${error !== null ? ' input--error' : ''}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder={t('auth.namePlaceholder')}
              autoFocus
              maxLength={40}
              aria-invalid={error !== null}
            />
            {error !== null && <span className="field__error">{error}</span>}
          </label>

          <footer className="modal__foot">
            <button type="button" className="btn" onClick={closeProfile}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
// ============================================================
// [END: Редактор профиля]
// ============================================================
