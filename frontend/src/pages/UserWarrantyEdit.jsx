import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  getPublicForm,
  getUserWarrantyDetail,
  updateUserWarranty,
  deleteUserWarranty,
} from '../api'
import { useT, t as translate } from '../i18n'
import SearchSelectField from '../components/SearchSelectField'
import Input from '../components/ui/Input'
import Textarea from '../components/ui/Textarea'
import Select from '../components/ui/Select'
import Label from '../components/ui/Label'
import Button from '../components/ui/Button'

// Validation regexes - match backend logic
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PHONE_RE = /^[\d\s\-\+\(\)]+$/

// Map standard backend field keys to i18n keys so the form follows the language
// selector. Falls back to the backend string when a key has no entry.
const FIELD_I18N = {
  name: { label: 'warranty.field.name', placeholder: 'warranty.field.namePlaceholder' },
  email: { label: 'warranty.field.email', placeholder: 'warranty.field.emailPlaceholder' },
  phone: { label: 'warranty.field.phone', placeholder: 'warranty.field.phonePlaceholder' },
  platform: { label: 'warranty.field.platform', placeholder: 'warranty.field.platformPlaceholder' },
  product: { label: 'warranty.field.product', placeholder: 'warranty.field.productPlaceholder' },
  sn_code: { label: 'warranty.field.snCode', placeholder: 'warranty.field.snCodePlaceholder', help: 'warranty.field.snCodeHelp' },
}

const fieldLabel = (field, t) => {
  const key = FIELD_I18N[field.field_key]?.label
  return (key && t(key)) || field.label
}
const fieldPlaceholder = (field, t) => {
  const key = FIELD_I18N[field.field_key]?.placeholder
  return (key && t(key)) || field.placeholder || ''
}
const fieldHelpText = (field, t) => {
  const key = FIELD_I18N[field.field_key]?.help
  return (key && t(key)) || field.help_text || ''
}

// Field types where the original value is shown as a selected value rather than
// a greyed placeholder (select-like fields have no meaningful placeholder).
const SELECT_LIKE = new Set(['single_select', 'search_select'])

export default function UserWarrantyEdit() {
  const { id } = useParams()
  const navigate = useNavigate()
  const t = useT()

  const [fields, setFields] = useState([])
  const [original, setOriginal] = useState({})
  const [values, setValues] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null) // 'notFound' | 'forbidden' | 'error'
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [submitSuccess, setSubmitSuccess] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  // Load form config + the record's original values.
  useEffect(() => {
    setLoading(true)
    setLoadError(null)
    Promise.all([getPublicForm(), getUserWarrantyDetail(id)])
      .then(([formFields, detail]) => {
        setFields(formFields || [])
        const orig = {
          name: detail.name ?? '',
          email: detail.email ?? '',
          phone: detail.phone ?? '',
          platform: detail.platform ?? '',
          product: detail.product ?? '',
          sn_code: detail.sn_code ?? '',
        }
        setOriginal(orig)
        // Text-like fields start empty (original shown as placeholder);
        // select-like fields are pre-selected to the original value.
        const initial = {}
        for (const f of formFields || []) {
          initial[f.field_key] = SELECT_LIKE.has(f.field_type)
            ? (orig[f.field_key] ?? '')
            : ''
        }
        setValues(initial)
      })
      .catch((err) => {
        const status = err?.response?.status
        if (status === 404) setLoadError('notFound')
        else if (status === 403) setLoadError('forbidden')
        else setLoadError('error')
      })
      .finally(() => setLoading(false))
  }, [id])

  const handleTextChange = useCallback((fieldKey, value) => {
    setValues((prev) => ({ ...prev, [fieldKey]: value }))
    setErrors((prev) => ({ ...prev, [fieldKey]: undefined }))
  }, [])

  const handleSelectChange = useCallback((fieldKey, value) => {
    setValues((prev) => ({ ...prev, [fieldKey]: value }))
    setErrors((prev) => ({ ...prev, [fieldKey]: undefined }))
  }, [])

  const validateField = (field, value) => {
    const is_empty =
      value === null ||
      value === undefined ||
      (typeof value === 'string' && value.trim() === '') ||
      (Array.isArray(value) && value.length === 0)

    if (field.required && is_empty) {
      return `${fieldLabel(field, t)} ${t('warranty.isRequired')}`
    }
    if (is_empty) return null
    if (field.field_type === 'email' && !(typeof value === 'string' && EMAIL_RE.test(value))) {
      return `${fieldLabel(field, t)} ${t('warranty.invalidEmailSuffix')}`
    }
    if (field.field_type === 'phone' && !(typeof value === 'string' && PHONE_RE.test(value))) {
      return `${fieldLabel(field, t)} ${t('warranty.invalidPhoneSuffix')}`
    }
    return null
  }

  // Build the answers payload. Unchanged fields keep their ORIGINAL value.
  const buildAnswers = () => {
    const out = {}
    for (const f of fields) {
      const v = values[f.field_key]
      const orig = original[f.field_key]
      out[f.field_key] =
        v !== undefined && v !== null && v !== '' ? v : (orig ?? '')
    }
    return out
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError(null)
    setSubmitSuccess(false)

    const newErrors = {}
    for (const field of fields) {
      const raw = values[field.field_key]
      // Unchanged fields (left empty) fall back to their original value, so a
      // required field that the user didn't touch stays valid (original kept).
      const effective =
        raw === '' || raw == null ? (original[field.field_key] ?? '') : raw
      const err = validateField(field, effective)
      if (err) newErrors[field.field_key] = err
    }
    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0) {
      const firstKey = Object.keys(newErrors)[0]
      const el = document.querySelector(`[data-field-key="${firstKey}"]`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    setSubmitting(true)
    try {
      await updateUserWarranty(id, buildAnswers())
      setSubmitSuccess(true)
      setErrors({})
      // Refresh local originals so re-saving keeps the new values as baseline.
      setOriginal((prev) => ({ ...prev, ...buildAnswers() }))
      // Show the "更改成功" message briefly, then return to the warranty center home.
      setTimeout(() => {
        navigate('/user/dashboard')
      }, 1200)
    } catch (err) {
      const detail = err?.response?.data?.detail
      setSubmitError(
        typeof detail === 'string' ? detail : t('uw.editFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteUserWarranty(id)
      navigate('/user/my-warranties')
    } catch (err) {
      const status = err?.response?.status
      if (status === 403) setDeleteError(t('uw.forbidden'))
      else if (status === 404) setDeleteError(t('uw.notFound'))
      else setDeleteError(t('uw.deleteFailed'))
      setDeleting(false)
      setShowDeleteConfirm(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center text-sm text-gray-500">
        {t('uw.loading')}
      </div>
    )
  }

  if (loadError === 'notFound') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm text-gray-700">{t('uw.notFound')}</p>
        <Link to="/user/my-warranties" className="mt-3 inline-block text-sm text-blue-600 hover:underline">
          {t('uw.backToList')}
        </Link>
      </div>
    )
  }

  if (loadError === 'forbidden') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm text-gray-700">{t('uw.forbidden')}</p>
        <Link to="/user/my-warranties" className="mt-3 inline-block text-sm text-blue-600 hover:underline">
          {t('uw.backToList')}
        </Link>
      </div>
    )
  }

  if (loadError === 'error') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm text-gray-700">{t('uw.editFailed')}</p>
        <Link to="/user/my-warranties" className="mt-3 inline-block text-sm text-blue-600 hover:underline">
          {t('uw.backToList')}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6">
        <Link to="/user/my-warranties" className="text-sm text-blue-600 hover:underline">
          ← {t('uw.backToList')}
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-gray-900">
          {t('uw.title')}
        </h1>
        <p className="mt-2 text-sm text-gray-600">{t('uw.subtitle')}</p>
      </div>

      {submitSuccess && (
        <div className="mb-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {t('uw.updateSuccess')}
        </div>
      )}
      {submitError && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        {fields.map((field) => {
          const error = errors[field.field_key]
          const value = values[field.field_key]
          const orig = original[field.field_key]
          const showOriginalHint = orig !== undefined && orig !== null && orig !== ''

          return (
            <div key={field.id} data-field-key={field.field_key} data-required={field.required}>
              <Label className="block mb-1.5">
                {fieldLabel(field, t)}
                {field.required && <span className="text-red-500 ml-0.5">*</span>}
              </Label>

              {field.field_type === 'text' && (
                <Input
                  type="text"
                  value={value || ''}
                  placeholder={orig || fieldPlaceholder(field, t)}
                  onChange={(e) => handleTextChange(field.field_key, e.target.value)}
                  aria-invalid={!!error}
                  className={error ? 'border-red-500' : ''}
                />
              )}

              {field.field_type === 'textarea' && (
                <Textarea
                  value={value || ''}
                  placeholder={orig || fieldPlaceholder(field, t)}
                  onChange={(e) => handleTextChange(field.field_key, e.target.value)}
                  aria-invalid={!!error}
                  className={error ? 'border-red-500' : ''}
                  rows={4}
                />
              )}

              {field.field_type === 'email' && (
                <Input
                  type="email"
                  value={value || ''}
                  placeholder={orig || fieldPlaceholder(field, t)}
                  onChange={(e) => handleTextChange(field.field_key, e.target.value)}
                  aria-invalid={!!error}
                  className={error ? 'border-red-500' : ''}
                />
              )}

              {field.field_type === 'phone' && (
                <Input
                  type="tel"
                  value={value || ''}
                  placeholder={orig || fieldPlaceholder(field, t)}
                  onChange={(e) => handleTextChange(field.field_key, e.target.value)}
                  aria-invalid={!!error}
                  className={error ? 'border-red-500' : ''}
                />
              )}

              {field.field_type === 'single_select' && (
                <Select
                  value={value || ''}
                  onChange={(e) => handleSelectChange(field.field_key, e.target.value)}
                  aria-invalid={!!error}
                  className={error ? 'border-red-500' : ''}
                >
                  <option value="">{fieldPlaceholder(field, t)}</option>
                  {(field.options || []).map((opt) => (
                    <option key={opt.id} value={opt.option_value}>
                      {opt.option_label}
                    </option>
                  ))}
                </Select>
              )}

              {field.field_type === 'search_select' && (
                <SearchSelectField
                  options={field.options || []}
                  value={value}
                  placeholder={fieldPlaceholder(field, t)}
                  error={!!error}
                  ariaInvalid={!!error}
                  onChange={(val) => handleSelectChange(field.field_key, val)}
                />
              )}

              {field.field_type === 'multi_select' && (
                <div className="space-y-1">
                  {(field.options || []).map((opt) => (
                    <label key={opt.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={Array.isArray(value) ? value.includes(opt.option_value) : false}
                        onChange={(e) =>
                          handleSelectChange(
                            field.field_key,
                            e.target.checked
                              ? [...(Array.isArray(value) ? value : []), opt.option_value]
                              : (Array.isArray(value) ? value : []).filter((v) => v !== opt.option_value),
                          )
                        }
                      />
                      {opt.option_label}
                    </label>
                  ))}
                </div>
              )}

              {fieldHelpText(field, t) && (
                <p className="mt-1 text-xs text-gray-500">{fieldHelpText(field, t)}</p>
              )}
              {showOriginalHint && (
                <p className="mt-1 text-xs text-gray-400">
                  {t('uw.originalValueHint', { value: orig })}
                </p>
              )}
              {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
            </div>
          )
        })}

        <div className="flex items-center justify-between pt-2">
          <Button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            disabled={submitting || deleting}
            className="bg-red-600 hover:bg-red-700"
          >
            {deleting ? t('uw.deleting') : t('uw.delete')}
          </Button>
          <div className="flex items-center gap-3">
            <Link to="/user/my-warranties" className="text-sm text-gray-500 hover:underline">
              {t('uw.cancel')}
            </Link>
            <Button type="submit" disabled={submitting || deleting}>
              {submitting ? t('uw.saving') : t('uw.save')}
            </Button>
          </div>
        </div>
      </form>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">{t('uw.deleteConfirmTitle')}</h3>
            <p className="mt-2 text-sm text-gray-600">{t('uw.deleteConfirmMsg')}</p>
            {deleteError && (
              <p className="mt-2 text-xs text-red-500">{deleteError}</p>
            )}
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
              >
                {t('uw.confirmNo')}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? t('uw.deleting') : t('uw.confirmYes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
