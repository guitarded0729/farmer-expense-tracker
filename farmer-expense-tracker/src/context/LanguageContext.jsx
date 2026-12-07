import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { translations, SUPPORTED_LANGUAGES } from './translations';

const LanguageContext = createContext();

function lookupKey(dict, keys) {
  let value = dict;
  for (const k of keys) {
    if (value && typeof value === 'object' && value[k] !== undefined) {
      value = value[k];
    } else {
      return undefined;
    }
  }
  return value;
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem('farm_ledger_lang');
    return saved && translations[saved] ? saved : 'en';
  });

  const setLang = useCallback((nextLang) => {
    if (translations[nextLang]) {
      setLangState(nextLang);
    } else {
      setLangState('en');
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('farm_ledger_lang', lang);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback(
    (key, params = {}) => {
      if (!key || typeof key !== 'string') return '';
      const keys = key.split('.');
      let value = lookupKey(translations[lang], keys);
      if (value === undefined && lang !== 'en') {
        value = lookupKey(translations.en, keys);
      }
      if (value === undefined) {
        return key;
      }

      if (typeof value === 'string') {
        let str = value;
        Object.keys(params).forEach((paramKey) => {
          str = str.split(`{${paramKey}}`).join(String(params[paramKey] ?? ''));
        });
        return str;
      }

      return value;
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, languages: SUPPORTED_LANGUAGES }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  return useContext(LanguageContext);
}
