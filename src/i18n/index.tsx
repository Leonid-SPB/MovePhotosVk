import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { ru, type TranslationKey } from './ru';
import { en } from './en';
import type { AppLanguage } from './detect';

const DICTIONARIES: Record<AppLanguage, Record<TranslationKey, string>> = {
  ru,
  en,
};

interface I18nContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  initialLanguage?: AppLanguage;
  children: ReactNode;
}

export function I18nProvider({ initialLanguage = 'ru', children }: I18nProviderProps) {
  const [language, setLanguage] = useState<AppLanguage>(initialLanguage);

  const toggleLanguage = useCallback(() => {
    setLanguage((prev) => (prev === 'ru' ? 'en' : 'ru'));
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => DICTIONARIES[language][key],
    [language],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ language, setLanguage, toggleLanguage, t }),
    [language, toggleLanguage, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
