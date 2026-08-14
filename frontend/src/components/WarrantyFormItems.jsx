import { Form, Input, Select } from 'antd'
import { useT } from '../i18n'
import SearchSelectField from './SearchSelectField'

// Validation regexes – kept in sync with the backend.
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const PHONE_RE = /^[\d\s\-\+\(\)]+$/

export function isEmpty(value) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

export function buildRules(field, t) {
  const rules = []
  if (field.required) {
    rules.push({
      validator: (_, value) =>
        isEmpty(value)
          ? Promise.reject(new Error(t('wc.required', { field: field.label })))
          : Promise.resolve(),
    })
  }
  if (field.field_type === 'email') {
    rules.push({
      pattern: EMAIL_RE,
      message: t('wc.invalidEmail', { field: field.label }),
    })
  }
  if (field.field_type === 'phone') {
    rules.push({
      pattern: PHONE_RE,
      message: t('wc.invalidPhone', { field: field.label }),
    })
  }
  return rules
}

export function renderControl(field, t) {
  // The public /api/form endpoint already excludes disabled options and does
  // not expose an `enabled` flag, so no client-side filtering is needed.
  const enabledOptions = (field.options || [])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((o) => ({ value: o.option_value, label: o.option_label }))

  switch (field.field_type) {
    case 'textarea':
      return (
        <Input.TextArea
          rows={4}
          placeholder={field.placeholder || ''}
          maxLength={2000}
        />
      )
    case 'single_select':
      return (
        <Select
          placeholder={t('wc.selectPlaceholder')}
          allowClear
          showSearch
          optionFilterProp="label"
          options={enabledOptions}
        />
      )
    case 'multi_select':
      return (
        <Select
          mode="multiple"
          placeholder={t('wc.selectPlaceholder')}
          allowClear
          showSearch
          optionFilterProp="label"
          options={enabledOptions}
        />
      )
    case 'search_select':
      // Product / platform style searchable autocomplete. Pass the raw
      // FieldOption list so the component can match on both label and value.
      return (
        <SearchSelectField
          options={field.options || []}
          placeholder={field.placeholder || t('wc.selectPlaceholder')}
        />
      )
    case 'email':
      return <Input type="email" placeholder={field.placeholder || ''} />
    case 'phone':
      return <Input type="tel" placeholder={field.placeholder || ''} />
    case 'text':
    default:
      return <Input placeholder={field.placeholder || ''} />
  }
}

/**
 * Shared form-body used by both the admin "create" page and the admin "edit"
 * modal. Rendering the same controls + validation rules in one place guarantees
 * the two entry points can never diverge (e.g. the edit modal previously fell
 * back to a plain text input for every field, letting arbitrary strings slip
 * past the option whitelist for platform/product).
 */
export default function WarrantyFormItems({ fields }) {
  const t = useT()
  return (
    <>
      {fields.map((field) => (
        <Form.Item
          key={field.field_key || field.id}
          name={field.field_key}
          label={
            <span>
              {field.label}
              {field.required && (
                <span style={{ color: '#ff4d4f', marginLeft: 4 }}>*</span>
              )}
            </span>
          }
          rules={buildRules(field, t)}
          extra={field.help_text || undefined}
        >
          {renderControl(field, t)}
        </Form.Item>
      ))}
    </>
  )
}
