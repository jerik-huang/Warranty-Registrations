import { Select } from 'antd'
import { GlobalOutlined } from '@ant-design/icons'
import { useLangStore, LANGS } from './store'

/**
 * Language switcher. Placed top-right on every top navigation bar
 * (public submit page, admin layout, user layout). The choice is persisted
 * to localStorage so it survives reloads.
 */
export default function LangSwitcher({ width = 140 }) {
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)

  return (
    <Select
      size="small"
      value={lang}
      onChange={setLang}
      style={{ width }}
      suffixIcon={<GlobalOutlined />}
      options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
    />
  )
}
