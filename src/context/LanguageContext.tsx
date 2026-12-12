import React, { createContext, useCallback, useContext, useState } from 'react';
import type { UiLanguage } from '../types/design';
import {
  getUiTranslations,
  loadSavedUiLanguage,
  saveUiLanguage,
  type UiTranslationDictionary,
} from '../utils/i18n';

interface LanguageContextValue {
  language: UiLanguage;
  setLanguage: (lang: UiLanguage) => void;
  t: UiTranslationDictionary;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<UiLanguage>(() => loadSavedUiLanguage());

  const setLanguage = useCallback((lang: UiLanguage) => {
    const saved = saveUiLanguage(lang);
    setLanguageState(saved);
  }, []);

  const t = getUiTranslations(language);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'English',
      setLanguage: () => {},
      t: getUiTranslations('English'),
    };
  }
  return ctx;
}
