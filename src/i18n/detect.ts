export type AppLanguage = 'ru' | 'en';

const RU_LIKE_LANGUAGES = new Set(['ru', 'uk', 'be', 'kz']);

export function detectInitialLanguage(vkLanguage?: string | null): AppLanguage {
  if (!vkLanguage) {
    return 'ru';
  }
  const normalized = vkLanguage.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  if (!normalized || RU_LIKE_LANGUAGES.has(normalized)) {
    return 'ru';
  }
  return 'en';
}
