import { useEffect, useMemo, useRef, useState } from 'react'
import { Select } from 'antd'
import { useT } from '../i18n'

// Debounce window for the search box so filtering stays smooth even with a
// long option list.
const DEBOUNCE_MS = 250

/**
 * Searchable single-select (autocomplete) used for the "product" and "platform"
 * warranty-registration fields.
 *
 * Behavior (per requirements):
 *  - Search box drives real-time suggestion dropdown (debounced).
 *  - Fuzzy match is case-insensitive substring on BOTH the option label
 *    (name) and the option value (keyword).
 *  - Selecting a suggestion fills the form value and closes the dropdown.
 *  - Options are de-duplicated by `option_value` to avoid duplicate entries.
 *  - Integrates with the existing form layout / submit flow: it only emits the
 *    selected `option_value` through `onChange`, exactly like the previous
 *    single_select control.
 *
 * `options` items follow the FieldOption shape: { option_value, option_label }.
 */
export default function SearchSelectField({
  options = [],
  value,
  onChange,
  placeholder,
  allowClear = true,
  disabled = false,
  error = false,
  ariaInvalid = false,
  id,
}) {
  const t = useT()

  // De-duplicate by option_value (defensive against duplicate DB rows).
  const deduped = useMemo(() => {
    const seen = new Set()
    const out = []
    for (const o of options || []) {
      const v = o?.option_value
      if (v == null || seen.has(v)) continue
      seen.add(v)
      out.push(o)
    }
    return out
  }, [options])

  // Immediate echo for the input box + debounced value that actually drives
  // filtering, so we don't re-filter on every keystroke.
  const [searchInput, setSearchInput] = useState('')
  const [debounced, setDebounced] = useState('')
  const timer = useRef(null)

  useEffect(() => () => timer.current && clearTimeout(timer.current), [])

  const handleSearch = (input) => {
    setSearchInput(input)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setDebounced(input), DEBOUNCE_MS)
  }

  const filtered = useMemo(() => {
    const q = (debounced || '').trim().toLowerCase()
    if (!q) return deduped
    return deduped.filter((o) => {
      const label = String(o.option_label ?? '').toLowerCase()
      const val = String(o.option_value ?? '').toLowerCase()
      return label.includes(q) || val.includes(q)
    })
  }, [deduped, debounced])

  const handleChange = (val) => {
    // AntD calls onChange(undefined) when allowClear is used.
    onChange?.(val)
    // Close dropdown + reset search after a pick.
    setSearchInput('')
    setDebounced('')
  }

  return (
    <Select
      id={id}
      showSearch
      // We manage filtering ourselves (debounced), so disable AntD's built-in.
      filterOption={false}
      value={value || undefined}
      onChange={handleChange}
      onSearch={handleSearch}
      searchValue={searchInput}
      allowClear={allowClear}
      disabled={disabled}
      placeholder={placeholder || t('wc.selectPlaceholder')}
      status={error ? 'error' : undefined}
      aria-invalid={ariaInvalid}
      notFoundContent={
        debounced ? t('warranty.noMatchingOptions') : null
      }
      options={filtered.map((o) => ({
        value: o.option_value,
        label: o.option_label,
      }))}
      style={{ width: '100%' }}
    />
  )
}
