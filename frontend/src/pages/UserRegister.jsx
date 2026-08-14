import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { userRegister } from '../api'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import Label from '../components/ui/Label'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

// Dev-only note: no email channel is configured, so the verification token is
// returned to the client for manual verification. Remove once SMTP is wired.
export default function UserRegister() {
  const navigate = useNavigate()
  const t = useT()
  const [form, setForm] = useState({
    email: '',
    display_name: '',
    phone: '',
    password: '',
    confirm: '',
  })
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null) // { email, verify_token }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
      setError(t('uauth.emailInvalid'))
      return
    }
    if (form.password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(form.password)) {
      setError(t('uauth.pwdRule'))
      return
    }
    if (form.password !== form.confirm) {
      setError(t('uauth.pwdMismatch'))
      return
    }
    if (form.phone.trim() && !/^[\d\s\-\+\(\)]+$/.test(form.phone.trim())) {
      setError(t('uauth.register.phoneInvalid'))
      return
    }

    setLoading(true)
    try {
      const res = await userRegister({
        email: form.email.trim(),
        password: form.password,
        display_name: form.display_name.trim() || null,
        phone: form.phone.trim() || null,
      })
      setResult({ email: res.email, verify_token: res.verify_token })
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(
        typeof detail === 'string' ? detail : t('uauth.register.failed')
      )
    } finally {
      setLoading(false)
    }
  }

  if (result) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
        <div className="absolute top-4 right-4">
          <LangSwitcher width={120} />
        </div>
        <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-bold text-gray-900 mb-2">
            {t('uauth.register.success')}
          </h1>
          <p className="text-sm text-gray-600 mb-4">
            {t('uauth.register.created', { email: result.email })}
          </p>

          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 mb-4">
            <p className="text-xs text-amber-800">
              {t('uauth.register.devNote')}
            </p>
          </div>

          {result.verify_token && (
            <div className="mb-4">
              <Label className="block mb-1 text-xs">
                {t('uauth.register.verifyToken')}
              </Label>
              <code className="block break-all rounded bg-gray-100 p-2 text-xs text-gray-700">
                {result.verify_token}
              </code>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {result.verify_token && (
              <Link
                to={`/user/verify-email?token=${encodeURIComponent(result.verify_token)}`}
                className="w-full rounded bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700"
              >
                {t('uauth.register.verifyNow')}
              </Link>
            )}
            <Link
              to="/user/login"
              className="w-full rounded border border-gray-300 px-4 py-2 text-center text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {t('uauth.register.goLogin2')}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="absolute top-4 right-4">
        <LangSwitcher width={120} />
      </div>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">
            {t('uauth.register.title')}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('uauth.register.subtitle')}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
        >
          <div>
            <Label className="block mb-1.5">{t('uauth.register.email')}</Label>
            <Input
              type="email"
              value={form.email}
              placeholder="you@example.com"
              onChange={(e) => set('email', e.target.value)}
              required
            />
          </div>
          <div>
            <Label className="block mb-1.5">
              {t('uauth.register.name')}
            </Label>
            <Input
              type="text"
              value={form.display_name}
              placeholder={t('uauth.register.name')}
              onChange={(e) => set('display_name', e.target.value)}
            />
          </div>
          <div>
            <Label className="block mb-1.5">
              {t('uauth.register.phone')}
            </Label>
            <Input
              type="tel"
              value={form.phone}
              placeholder={t('uauth.register.phone')}
              onChange={(e) => set('phone', e.target.value)}
            />
          </div>
          <div>
            <Label className="block mb-1.5">{t('uauth.register.password')}</Label>
            <Input
              type="password"
              value={form.password}
              placeholder="At least 8 chars, with letters and numbers"
              onChange={(e) => set('password', e.target.value)}
              required
            />
          </div>
          <div>
            <Label className="block mb-1.5">{t('uauth.register.confirm')}</Label>
            <Input
              type="password"
              value={form.confirm}
              placeholder="Re-enter password"
              onChange={(e) => set('confirm', e.target.value)}
              required
            />
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? t('uauth.register.submitting') : t('uauth.register.register')}
          </Button>

          <div className="text-center text-sm">
            <span className="text-gray-500">
              {t('uauth.register.haveAccount')}
            </span>
            <Link to="/user/login" className="text-blue-600 hover:underline ml-1">
              {t('uauth.register.goLogin')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
