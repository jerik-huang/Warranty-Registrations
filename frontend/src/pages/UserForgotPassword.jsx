import { useState } from 'react'
import { Link } from 'react-router-dom'
import { userForgotPassword } from '../api'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import Label from '../components/ui/Label'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

export default function UserForgotPassword() {
  const t = useT()
  const [email, setEmail] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError(t('uauth.emailInvalid'))
      return
    }
    setLoading(true)
    try {
      const res = await userForgotPassword(email.trim())
      setResult(res)
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(typeof detail === 'string' ? detail : t('uauth.forgot.failed'))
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
            {t('uauth.forgot.requested')}
          </h1>
          <p className="text-sm text-gray-600 mb-4">{result.message}</p>

          {result.reset_token && (
            <>
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 mb-4">
                <p className="text-xs text-amber-800">
                  {result.dev_note || t('uauth.forgot.devNote')}
                </p>
              </div>
              <Label className="block mb-1 text-xs">
                {t('uauth.forgot.resetToken')}
              </Label>
              <code className="block break-all rounded bg-gray-100 p-2 text-xs text-gray-700 mb-4">
                {result.reset_token}
              </code>
              <Link
                to={`/user/reset-password?token=${encodeURIComponent(result.reset_token)}`}
                className="block w-full rounded bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700"
              >
                {t('uauth.forgot.useToken')}
              </Link>
            </>
          )}

          <div className="mt-4 text-center text-sm">
            <Link to="/user/login" className="text-blue-600 hover:underline">
              {t('uauth.forgot.goLogin')}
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
        <h1 className="text-2xl font-bold text-center text-gray-900 mb-2">
          {t('uauth.forgot.title')}
        </h1>
        <p className="text-center text-sm text-gray-600 mb-8">
          {t('uauth.forgot.subtitle')}
        </p>
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
        >
          <div>
            <Label className="block mb-1.5">{t('uauth.forgot.email')}</Label>
            <Input
              type="email"
              value={email}
              placeholder="you@example.com"
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? t('uauth.forgot.submitting') : t('uauth.forgot.submit')}
          </Button>
          <div className="text-center text-sm">
            <Link to="/user/login" className="text-blue-600 hover:underline">
              {t('uauth.forgot.goLogin')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
