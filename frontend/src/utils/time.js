import { useMemo } from 'react'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { HK, UTC, useTzStore } from '../store/tz'

dayjs.extend(utc)
dayjs.extend(timezone)

// Short, locale-neutral suffix so the reader always knows which single zone
// the timestamp belongs to.
const TZ_SUFFIX = {
  [HK]: 'GMT+8',
  [UTC]: 'UTC',
}

/**
 * Render a stored timestamp in the ONE timezone currently selected by the user
 * (see the timezone selector in the page header).
 *
 * Stored values are naive datetime strings produced by the backend using the
 * system local time (GMT+8). We anchor them explicitly to Asia/Hong_Kong and
 * then convert to the selected zone, so the output is deterministic regardless
 * of the viewer's browser timezone.
 *
 * @param {string|Date|dayjs.Dayjs} value
 * @param {string} [tzOverride] - subscribed tz; prefer useFormatTime() instead.
 * @returns {string}
 */
export function formatTime(value, tzOverride) {
  if (!value) return '-'
  const tz = tzOverride || useTzStore.getState().tz
  const d = dayjs.tz(value, HK)
  if (!d.isValid()) return String(value)
  return `${d.tz(tz).format('YYYY-MM-DD HH:mm:ss')} ${TZ_SUFFIX[tz] || tz}`
}

/**
 * Hook variant: subscribes to the timezone store so the returned formatter is
 * reactive. Components should use this instead of wiring up useTzStore
 * themselves, which previously had to be repeated at every call site.
 */
export function useFormatTime() {
  const tz = useTzStore((s) => s.tz)
  return useMemo(() => (value) => formatTime(value, tz), [tz])
}

export { HK, UTC }
