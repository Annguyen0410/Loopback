import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import type { AppLanguage } from '@shared/types'

/** The app is English-only; the language picker has a single choice. */
export const LANGUAGES: { value: AppLanguage; label: string }[] = [
  { value: 'en', label: 'English' }
]

const STORAGE_KEY = 'taskorbit.language'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, vi: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
})

document.documentElement.lang = 'en'

export function setLanguage(_language: AppLanguage): void {
  try {
    localStorage.setItem(STORAGE_KEY, 'en')
  } catch {
    // ignore — the app config remains the source of truth
  }
  document.documentElement.lang = 'en'
  void i18n.changeLanguage('en')
}

export default i18n
