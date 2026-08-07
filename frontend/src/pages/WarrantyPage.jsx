import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPublicForm, submitWarranty } from '../api'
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

export default function WarrantyPage() {
  const navigate = useNavigate()

  const [fields, setFields] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState(null)
  const [searchTerms, setSearchTerms] = useState({})

  // Fetch form configuration
  useEffect(() => {
    let active = true
    setLoading(true)
    getPublicForm()
      .then((data) => {
        if (!active) return
        // Sort by sort_order (API already sorts, but ensure)
        const sorted = [...data].sort((a, b) => a.sort_order - b.sort_order)
        setFields(sorted)
        // Initialize values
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
        setSubmitError(
          'Failed to load form configuration. Please refresh the page and try again.'
        )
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
      return `${field.label} is required`
    }

    if (is_empty) return null

    if (field.field_type === 'email') {
      if (typeof value !== 'string' || !EMAIL_RE.test(value)) {
        return `Invalid email format for ${field.label}`
      }
    }

    if (field.field_type === 'phone') {
      if (typeof value !== 'string' || !PHONE_RE.test(value)) {
        return `Invalid phone format for ${field.label}`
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
      // Scroll to first error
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
        err?.response?.data?.detail || 'Submission failed. Please try again.'
      setSubmitError(
        typeof detail === 'string' ? detail : 'Submission failed. Please try again.'
      )
      // Values are preserved (not cleared) so user can retry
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
          <p className="text-gray-600 text-sm">Loading form...</p>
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
            Form Not Available
          </h2>
          <p className="text-gray-600 text-sm">
            The warranty registration form is not currently available. Please try
            again later.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-6 px-4 sm:py-12">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-6 text-center sm:mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            Warranty Registration
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Please fill in the information below to register your product warranty.
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {fields.map((field) => {
              const error = errors[field.field_key]
              const value = values[field.field_key]

              return (
                <div key={field.id} data-field-key={field.field_key}>
                  {/* Label */}
                  <Label className="block mb-1.5">
                    {field.label}
                    {field.required && <span className="text-red-500 ml-0.5">*</span>}
                  </Label>

                  {/* Field by type */}
                  {field.field_type === 'text' && (
                    <Input
                      type="text"
                      value={value || ''}
                      placeholder={field.placeholder || ''}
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
                      placeholder={field.placeholder || ''}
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
                      placeholder={field.placeholder || ''}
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
                      placeholder={field.placeholder || ''}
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
                  {field.help_text && (
                    <p className="mt-1 text-xs text-gray-500">
                      {field.help_text}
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
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <span className="flex items-center justify-center">
                    <span className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span>
                    Submitting...
                  </span>
                ) : (
                  'Submit Registration'
                )}
              </Button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-gray-400">
          Your information is protected and will only be used for warranty
          purposes.
        </p>
      </div>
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
          placeholder="Search options..."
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
        <option value="">Please select...</option>
        {filteredOptions.map((opt) => (
          <option key={opt.id} value={opt.option_value}>
            {opt.option_label}
          </option>
        ))}
      </Select>
      {showSearch && filteredOptions.length === 0 && (
        <p className="mt-1 text-xs text-gray-400">No matching options found.</p>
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
          placeholder="Search options..."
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
          <p className="text-xs text-gray-400 py-1">No matching options found.</p>
        )}
      </div>
    </div>
  )
}
