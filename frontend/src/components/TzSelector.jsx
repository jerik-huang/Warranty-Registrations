import { Select } from 'antd'
import { useTzStore, HK, UTC } from '../store/tz'
import { useT } from '../i18n'

/**
 * Timezone selector. Picks the single zone used to render every timestamp;
 * changing it re-renders every time cell subscribed via useFormatTime.
 */
export default function TzSelector() {
  const tz = useTzStore((s) => s.tz)
  const setTz = useTzStore((s) => s.setTz)
  const t = useT()
  return (
    <Select
      size="small"
      value={tz}
      style={{ width: 170 }}
      onChange={(v) => setTz(v)}
      options={[
        { value: HK, label: t('tz.hk') },
        { value: UTC, label: t('tz.utc') },
      ]}
    />
  )
}
