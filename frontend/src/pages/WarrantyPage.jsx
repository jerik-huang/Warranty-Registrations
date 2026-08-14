import { useState, useEffect, useCallback, Fragment } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { getPublicForm, submitWarranty } from '../api'
import { useUserStore } from '../store/user'
import { useT, t as translate } from '../i18n'
import LangSwitcher from '../components/LangSwitcher'
import SearchSelectField from '../components/SearchSelectField'
import Input from '../components/ui/Input'
import Textarea from '../components/ui/Textarea'
import Select from '../components/ui/Select'
import Label from '../components/ui/Label'
import Button from '../components/ui/Button'

// Validation regexes - match backend logic
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PHONE_RE = /^[\d\s\-\+\(\)]+$/

// Show search box when options exceed this count
const SEARCH_THRESHOLD = 6

// Map standard backend field keys to i18n keys so the form follows the language
// selector instead of rendering the backend's static English label/placeholder/
// help text. Falls back to the backend string when a field_key has no entry
// here (so admin-added custom fields keep working).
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

export default function WarrantyPage() {
  const navigate = useNavigate()
  const t = useT()
  const userLoggedIn = useUserStore((s) => !!s.token)
  const userEmail = useUserStore((s) => s.email)
  const userDisplayName = useUserStore((s) => s.displayName)
  const userPhone = useUserStore((s) => s.phone)

  // For a logged-in user, surface their own name/email/phone as the placeholder
  // of the corresponding warranty fields (box stays empty; backend fills the
  // value on submit if left unchanged). Falls back to the i18n placeholder.
  const prefillPlaceholder = (field) => {
    if (userLoggedIn) {
      if (field.field_key === 'name' && userDisplayName) return userDisplayName
      if (field.field_key === 'email' && userEmail) return userEmail
      if (field.field_key === 'phone' && userPhone) return userPhone
    }
    return fieldPlaceholder(field, t)
  }

  const [fields, setFields] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState(null)
  const [searchTerms, setSearchTerms] = useState({})

  // --- U3: first-visit operation guide (zero-dependency, localStorage once) ---
  const GUIDE_KEY = 'warranty_guide_v1'
  const GUIDE_STEPS = [
    { sel: '#warranty-form-card', text: t('warranty.guideStep1') },
    { sel: '[data-required="true"]', text: t('warranty.guideStep2') },
    { sel: '#warranty-submit-btn', text: t('warranty.guideStep3') },
  ]
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState(0)

  const clearHighlight = () => {
    document.querySelectorAll('[data-tour-highlight]').forEach((el) => {
      el.removeAttribute('data-tour-highlight')
      el.style.outline = ''
      el.style.position = ''
      el.style.zIndex = ''
      el.style.borderRadius = ''
    })
  }
  const applyHighlight = (sel) => {
    clearHighlight()
    const el = document.querySelector(sel)
    if (!el) return
    el.setAttribute('data-tour-highlight', 'true')
    el.style.outline = '2px solid #1677ff'
    el.style.outlineOffset = '2px'
    el.style.position = 'relative'
    el.style.zIndex = '1001'
    el.style.borderRadius = '8px'
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const closeTour = (markSeen = true) => {
    setTourOpen(false)
    clearHighlight()
    if (markSeen) {
      try { localStorage.setItem(GUIDE_KEY, '1') } catch (e) { /* ignore */ }
    }
  }
  const startTour = () => {
    setTourStep(0)
    setTourOpen(true)
  }

  // Auto-open the guide on a user's first visit (once only).
  useEffect(() => {
    if (!loading && fields.length > 0 && !localStorage.getItem(GUIDE_KEY)) {
      startTour()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, fields])

  // Apply / clear the highlight whenever the tour step changes.
  useEffect(() => {
    if (tourOpen) {
      applyHighlight(GUIDE_STEPS[tourStep].sel)
    } else {
      clearHighlight()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourOpen, tourStep])

  // Fetch form configuration
  useEffect(() => {
    let active = true
    setLoading(true)
    getPublicForm()
      .then((data) => {
        if (!active) return
        const sorted = [...data].sort((a, b) => a.sort_order - b.sort_order)
        setFields(sorted)
        const initialValues = {}
        for (const field of sorted) {
          if (field.field_type === 'multi_select') {
            initialValues[field.field_key] = []
          } else {
            initialValues[field.field_key] = ''
          }
        }
        setValues(initialValues)
      })
      .catch((err) => {
        if (!active) return
        setSubmitError(t('warranty.formLoadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Handle text/textarea/email/phone input
  const handleTextChange = useCallback((fieldKey, value) => {
    setValues((prev) => ({ ...prev, [fieldKey]: value }))
    setErrors((prev) => ({ ...prev, [fieldKey]: undefined }))
  }, [])

  // Handle single_select change
  const handleSelectChange = useCallback((fieldKey, value) => {
    setValues((prev) => ({ ...prev, [fieldKey]: value }))
    setErrors((prev) => ({ ...prev, [fieldKey]: undefined }))
  }, [])

  // Handle multi_select change (checkbox)
  const handleMultiSelectChange = useCallback((fieldKey, optionValue, checked) => {
    setValues((prev) => {
      const current = Array.isArray(prev[fieldKey]) ? prev[fieldKey] : []
      const next = checked
        ? [...current, optionValue]
        : current.filter((v) => v !== optionValue)
      return { ...prev, [fieldKey]: next }
    })
    setErrors((prev) => ({ ...prev, [fieldKey]: undefined }))
  }, [])

  // Handle search input for select fields with many options
  const handleSearchChange = useCallback((fieldKey, term) => {
    setSearchTerms((prev) => ({ ...prev, [fieldKey]: term }))
  }, [])

  // Validate a single field
  const validateField = (field, value) => {
    const is_empty =
      value === null ||
      value === undefined ||
      (typeof value === 'string' && value.trim() === '') ||
      (Array.isArray(value) && value.length === 0)

    if (field.required && is_empty) {
      // A logged-in user's name/email/phone are pre-filled from their account
      // on submit (shown as placeholders). An empty box with a known value is
      // therefore valid — the backend will supply the value.
      if (
        userLoggedIn &&
        ((field.field_key === 'name' && userDisplayName) ||
          (field.field_key === 'email' && userEmail) ||
          (field.field_key === 'phone' && userPhone))
      ) {
        return null
      }
      return `${fieldLabel(field, t)} ${t('warranty.isRequired')}`
    }

    if (is_empty) return null

    if (field.field_type === 'email') {
      if (typeof value !== 'string' || !EMAIL_RE.test(value)) {
        return `${fieldLabel(field, t)} ${t('warranty.invalidEmailSuffix')}`
      }
    }

    if (field.field_type === 'phone') {
      if (typeof value !== 'string' || !PHONE_RE.test(value)) {
        return `${fieldLabel(field, t)} ${t('warranty.invalidPhoneSuffix')}`
      }
    }

    return null
  }

  // Validate all fields, returns the errors object
  const validateAll = () => {
    const newErrors = {}
    for (const field of fields) {
      const error = validateField(field, values[field.field_key])
      if (error) {
        newErrors[field.field_key] = error
      }
    }
    setErrors(newErrors)
    return newErrors
  }

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError(null)

    const newErrors = validateAll()
    if (Object.keys(newErrors).length > 0) {
      const firstErrorKey = Object.keys(newErrors)[0]
      if (firstErrorKey) {
        const el = document.querySelector(`[data-field-key="${firstErrorKey}"]`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      return
    }

    setSubmitting(true)
    try {
      await submitWarranty(values)
      navigate('/warranty/success')
    } catch (err) {
      const detail =
        err?.response?.data?.detail || t('warranty.submitFailed')
      setSubmitError(
        typeof detail === 'string' ? detail : t('warranty.submitFailed')
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 mb-3"></div>
          <p className="text-gray-600 text-sm">{t('warranty.loading')}</p>
        </div>
      </div>
    )
  }

  // No fields configured
  if (fields.length === 0 && !loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="text-center max-w-md">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {t('warranty.formNotAvailable')}
          </h2>
          <p className="text-gray-600 text-sm">
            {t('warranty.formNotAvailableDesc')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-6 px-4 sm:py-12">
      {/* Top navigation: account entry + language switcher.
          Keep it above the first-visit tour overlay (z-[1000]) so the
          language switcher stays reachable on a user's first visit. */}
      <div className="relative z-[1100] mx-auto mb-4 flex max-w-2xl items-center justify-between">
        <Link to="/warranty" className="text-sm font-semibold text-gray-900">
          {t('warranty.navTitle')}
        </Link>
        <div className="flex items-center gap-3">
          <LangSwitcher width={130} />
          <div className="text-sm">
            {userLoggedIn ? (
              <Link
                to="/user/dashboard"
                className="text-blue-600 hover:underline"
              >
                {t('common.myAccount')}
                {userDisplayName || userEmail ? `（${userDisplayName || userEmail}）` : ''}
              </Link>
            ) : (
              <span className="space-x-3">
                <Link to="/user/login" className="text-gray-700 hover:underline">
                  {t('warranty.loginPrompt')}
                </Link>
                <Link
                  to="/user/register"
                  className="rounded bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700"
                >
                  {t('warranty.registerPrompt')}
                </Link>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-6 text-center sm:mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            {t('warranty.title')}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('warranty.subtitle')}
          </p>
        </div>

        {/* Form Card */}
        <div id="warranty-form-card" className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* U3: submission stepper */}
            <div className="mb-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm">
              {[
                t('warranty.stepper'),
                t('warranty.stepperSubmit'),
                t('warranty.stepperDone'),
              ].map((label, i) => {
                const stepNow = submitting ? 1 : 0
                const active = i === stepNow
                const done = i < stepNow
                return (
                  <Fragment key={label}>
                    <span
                      className={
                        'flex items-center gap-1.5 ' +
                        (active
                          ? 'text-blue-600 font-medium'
                          : done
                          ? 'text-green-600'
                          : 'text-gray-400')
                      }
                    >
                      <span
                        className={
                          'flex h-5 w-5 items-center justify-center rounded-full text-[10px] ' +
                          (active
                            ? 'bg-blue-600 text-white'
                            : done
                            ? 'bg-green-600 text-white'
                            : 'bg-gray-200 text-gray-500')
                        }
                      >
                        {done ? '✓' : i + 1}
                      </span>
                      {label}
                    </span>
                    {i < 2 && <span className="text-gray-300">→</span>}
                  </Fragment>
                )
              })}
            </div>

            {fields.map((field) => {
              const error = errors[field.field_key]
              const value = values[field.field_key]

              return (
                <div key={field.id} data-field-key={field.field_key} data-required={field.required}>
                  {/* Label */}
                  <Label className="block mb-1.5">
                    {fieldLabel(field, t)}
                    {field.required && <span className="text-red-500 ml-0.5">*</span>}
                  </Label>

                  {/* Field by type */}
                  {field.field_type === 'text' && (
                    <Input
                      type="text"
                      value={value || ''}
                      placeholder={prefillPlaceholder(field)}
                      onChange={(e) =>
                        handleTextChange(field.field_key, e.target.value)
                      }
                      aria-invalid={!!error}
                      className={error ? 'border-red-500' : ''}
                    />
                  )}

                  {field.field_type === 'textarea' && (
                    <Textarea
                      value={value || ''}
                      placeholder={prefillPlaceholder(field)}
                      onChange={(e) =>
                        handleTextChange(field.field_key, e.target.value)
                      }
                      aria-invalid={!!error}
                      className={error ? 'border-red-500' : ''}
                      rows={4}
                    />
                  )}

                  {field.field_type === 'email' && (
                    <Input
                      type="email"
                      value={value || ''}
                      placeholder={prefillPlaceholder(field)}
                      onChange={(e) =>
                        handleTextChange(field.field_key, e.target.value)
                      }
                      aria-invalid={!!error}
                      className={error ? 'border-red-500' : ''}
                    />
                  )}

                  {field.field_type === 'phone' && (
                    <Input
                      type="tel"
                      value={value || ''}
                      placeholder={prefillPlaceholder(field)}
                      onChange={(e) =>
                        handleTextChange(field.field_key, e.target.value)
                      }
                      aria-invalid={!!error}
                      className={error ? 'border-red-500' : ''}
                    />
                  )}

                  {field.field_type === 'single_select' && (
                    <SingleSelectField
                      field={field}
                      value={value || ''}
                      error={!!error}
                      onChange={(val) =>
                        handleSelectChange(field.field_key, val)
                      }
                      searchTerm={searchTerms[field.field_key] || ''}
                      onSearchChange={(term) =>
                        handleSearchChange(field.field_key, term)
                      }
                    />
                  )}

                  {field.field_type === 'search_select' && (
                    <SearchSelectField
                      options={field.options || []}
                      value={value}
                      placeholder={prefillPlaceholder(field)}
                      error={!!error}
                      ariaInvalid={!!error}
                      onChange={(val) =>
                        handleSelectChange(field.field_key, val)
                      }
                    />
                  )}

                  {field.field_type === 'multi_select' && (
                    <MultiSelectField
                      field={field}
                      value={Array.isArray(value) ? value : []}
                      onChange={(optVal, checked) =>
                        handleMultiSelectChange(
                          field.field_key,
                          optVal,
                          checked
                        )
                      }
                    />
                  )}

                  {/* Help text */}
                  {fieldHelpText(field, t) && (
                    <p className="mt-1 text-xs text-gray-500">
                      {fieldHelpText(field, t)}
                    </p>
                  )}

                  {/* Error message */}
                  {error && (
                    <p className="mt-1 text-sm text-red-600">{error}</p>
                  )}
                </div>
              )
            })}

            {/* Submit error */}
            {submitError && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-800">{submitError}</p>
              </div>
            )}

            {/* Submit button */}
            <div className="pt-2">
              <Button
                id="warranty-submit-btn"
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <span className="flex items-center justify-center">
                    <span className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span>
                    {t('warranty.submitting')}
                  </span>
                ) : (
                  t('warranty.submit')
                )}
              </Button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-gray-400">
          {t('warranty.footerNote')}
        </p>
      </div>

      {/* U3: re-open guide button (hidden while the tour is open) */}
      {!tourOpen && (
        <button
          type="button"
          onClick={startTour}
          aria-label={t('warranty.guideReplay')}
          title={t('warranty.guideReplay')}
          className="fixed bottom-5 right-5 z-[1100] flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white shadow-lg transition-colors hover:bg-blue-700"
        >
          ?
        </button>
      )}

      {/* U3: first-visit tour overlay */}
      {tourOpen && (
        <Fragment>
          <div className="fixed inset-0 z-[1000] bg-black/40" />
          <div className="fixed inset-x-0 bottom-0 z-[1002] flex justify-center p-4">
            <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
              <p className="text-sm text-gray-700">
                {GUIDE_STEPS[tourStep].text}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => closeTour(true)}
                  className="text-xs text-gray-400 hover:text-gray-600"
                >
                  {t('warranty.guideSkip')}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTourStep((s) => Math.max(0, s - 1))}
                    disabled={tourStep === 0}
                    className="rounded px-3 py-1 text-sm text-gray-600 disabled:opacity-40"
                  >
                    {t('warranty.guidePrev')}
                  </button>
                  {tourStep < GUIDE_STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setTourStep((s) => s + 1)}
                      className="rounded bg-blue-600 px-3 py-1 text-sm text-white"
                    >
                      {t('warranty.guideNext')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => closeTour(true)}
                      className="rounded bg-blue-600 px-3 py-1 text-sm text-white"
                    >
                      {t('warranty.guideDone')}
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-2 text-center text-[10px] text-gray-300">
                {tourStep + 1} / {GUIDE_STEPS.length}
              </div>
            </div>
          </div>
        </Fragment>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Single select field with optional search
// ---------------------------------------------------------------------------

function SingleSelectField({
  field,
  value,
  error,
  onChange,
  searchTerm,
  onSearchChange,
}) {
  const options = field.options || []
  const showSearch = options.length > SEARCH_THRESHOLD

  const filteredOptions = showSearch && searchTerm
    ? options.filter(
        (opt) =>
          opt.option_label
            .toLowerCase()
            .includes(searchTerm.toLowerCase()) ||
          opt.option_value.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : options

  return (
    <div>
      {showSearch && (
        <Input
          type="text"
          placeholder={translate('warranty.searchOptions')}
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          className="mb-2"
        />
      )}
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error}
        className={error ? 'border-red-500' : ''}
      >
        <option value="">{translate('wc.selectPlaceholder')}</option>
        {filteredOptions.map((opt) => (
          <option key={opt.id} value={opt.option_value}>
            {opt.option_label}
          </option>
        ))}
      </Select>
      {showSearch && filteredOptions.length === 0 && (
        <p className="mt-1 text-xs text-gray-400">
          {translate('warranty.noMatchingOptions')}
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Multi select field (checkboxes)
// ---------------------------------------------------------------------------

function MultiSelectField({ field, value, onChange }) {
  const options = field.options || []
  const showSearch = options.length > SEARCH_THRESHOLD
  const [searchTerm, setSearchTerm] = useState('')

  const filteredOptions = showSearch && searchTerm
    ? options.filter(
        (opt) =>
          opt.option_label
            .toLowerCase()
            .includes(searchTerm.toLowerCase()) ||
          opt.option_value.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : options

  return (
    <div>
      {showSearch && (
        <Input
          type="text"
          placeholder={translate('warranty.searchOptions')}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="mb-2"
        />
      )}
      <div className="space-y-2 rounded-md border border-gray-200 p-3">
        {filteredOptions.map((opt) => {
          const isChecked = value.includes(opt.option_value)
          return (
            <label
              key={opt.id}
              className="flex items-center space-x-2 cursor-pointer hover:bg-gray-50 px-2 py-1 rounded transition-colors"
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={(e) => onChange(opt.option_value, e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-2 focus:ring-gray-900 focus:ring-offset-0"
              />
              <span className="text-sm text-gray-700">{opt.option_label}</span>
            </label>
          )
        })}
        {filteredOptions.length === 0 && (
          <p className="text-xs text-gray-400 py-1">
            {translate('warranty.noMatchingOptions')}
          </p>
        )}
      </div>
    </div>
  )
}
