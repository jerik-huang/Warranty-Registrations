import { useMemo } from 'react'
import { ConfigProvider, App as AntdApp } from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import frFR from 'antd/locale/fr_FR'
import ruRU from 'antd/locale/ru_RU'

import { messages } from './messages'
import { useLangStore } from './store'

// Map our language codes to antd's built-in component locales so that
// pagination, empty states, date pickers, etc. follow the selected language.
const ANTD_LOCALES = {
  en: enUS,
  zh: zhCN,
  fr: frFR,
  ru: ruRU,
}

/**
 * Translate a key for the current language.
 *
 *   t('common.total', { n: 12 })  ->  "Total 12 records" (en)
 *
 * Reacts to language changes only when called inside a component via useT().
 * Outside React, use the standalone t() which reads the live store value.
 */
export function t(key, params) {
  const lang = useLangStore.getState().lang
  return translate(key, lang, params)
}

/**
 * Returns a translator bound to the current language.
 *
 * The returned function is memoized per language so it stays referentially
 * stable across re-renders. Without this, using `t` in a hook dependency
 * array (e.g. `useEffect(..., [t])`) creates an infinite render loop.
 */
export function useT() {
  const lang = useLangStore((s) => s.lang)
  return useMemo(() => (key, params) => translate(key, lang, params), [lang])
}

function translate(key, lang, params) {
  const entry = messages[key]
  let str = entry ? entry[lang] ?? entry.en : key
  if (params && typeof str === 'string') {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v))
    }
  }
  return str
}

/**
 * Root provider: injects the matching antd locale and wraps children with
 * antd's App context (needed for static message/notification usage).
 */
export function I18nProvider({ children }) {
  const lang = useLangStore((s) => s.lang)
  return (
    <ConfigProvider locale={ANTD_LOCALES[lang] || enUS}>
      <AntdApp>{children}</AntdApp>
    </ConfigProvider>
  )
}

export { useLangStore, LANGS } from './store'
export { default as LangSwitcher } from './LangSwitcher'
