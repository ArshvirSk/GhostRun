/**
 * NF-20: React Translation Hook + Persistent Locale Store
 */

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getLocale,
  setLocale,
  SUPPORTED_LOCALES,
  t,
  type SupportedLocale,
  type TranslationKey,
} from './i18n';

export const LOCALE_STORAGE_KEY = '@ghostrun:locale';

const listeners = new Set<(locale: SupportedLocale) => void>();

export async function initSavedLocale(): Promise<SupportedLocale> {
  try {
    const saved = await AsyncStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && SUPPORTED_LOCALES.some((l) => l.id === saved)) {
      setLocale(saved as SupportedLocale);
      listeners.forEach((cb) => cb(saved as SupportedLocale));
      return saved as SupportedLocale;
    }
  } catch {
    // ignore storage read error
  }
  return getLocale();
}

export async function setAppLocale(locale: SupportedLocale): Promise<void> {
  setLocale(locale);
  listeners.forEach((cb) => cb(locale));
  try {
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore storage write error
  }
}

export function useTranslation() {
  const [locale, setLocalLocale] = useState<SupportedLocale>(() => getLocale());

  useEffect(() => {
    listeners.add(setLocalLocale);
    return () => {
      listeners.delete(setLocalLocale);
    };
  }, []);

  return {
    locale,
    locales: SUPPORTED_LOCALES,
    setAppLocale,
    t: (key: TranslationKey, params?: Record<string, string | number>) => t(key, params, locale),
  };
}
