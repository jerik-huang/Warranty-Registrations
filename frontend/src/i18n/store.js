import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Supported UI languages. Ordered for the switcher dropdown.
 * Default is 'en' (English) per product requirement — first load shows English
 * unless the user previously chose another language (persisted to localStorage).
 */
export const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'zh', label: '简体中文' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
]

export const DEFAULT_LANG = 'en'

export const useLangStore = create(
  persist(
    (set) => ({
      lang: DEFAULT_LANG,
      setLang: (lang) => set({ lang }),
    }),
    {
      name: 'wr_lang',
      // Persist only the selected language.
      partialize: (state) => ({ lang: state.lang }),
    }
  )
)
