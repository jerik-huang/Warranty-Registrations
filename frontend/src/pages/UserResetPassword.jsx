import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { userResetPassword } from '../api'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import Label from '../components/ui/Label'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

export default function UserResetPassword() {
  const navigate = useNavigate()
  const t = useT()
  const [params] = useSearchParams()
  const [token, setToken] = useState(params.get('token') || '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    if (!token.trim()) {
      setError(t('uauth.reset.tokenRequired'))
      return
    }
    if (password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      setError(t('uauth.pwdRule'))
      return
    }
    if (password !== confirm) {
      setError(t('uauth.pwdMismatch'))
      return
    }
    setLoading(true)
    try {
      await userResetPassword(token.trim(), password)
      setDone(true)
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(typeof detail === 'string' ? detail : t('uauth.reset.failed'))
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
        <div className="absolute top-4 right-4">
          <LangSwitcher width={120} />
        </div>
        <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">
            {t('uauth.reset.done')}
          </h1>
          <p className="text-sm text-gray-600 mb-4">
            {t('uauth.reset.doneDesc')}
          </p>
          <button
            type="button"
            onClick={() => navigate('/user/login')}
            className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {t('uauth.reset.goLogin')}
          </button>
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
        <h1 className="text-2xl font-bold text-center text-gray-900 mb-8">
          {t('uauth.reset.title')}
        </h1>
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
        >
          <div>
            <Label className="block mb-1.5">{t('uauth.reset.token')}</Label>
            <Input
              type="text"
              value={token}
              placeholder={t('uauth.reset.token')}
              onChange={(e) => setToken(e.target.value)}
              required
            />
          </div>
          <div>
            <Label className="block mb-1.5">{t('uauth.reset.newPassword')}</Label>
            <Input
              type="password"
              value={password}
              placeholder="At least 8 chars, with letters and numbers"
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <Label className="block mb-1.5">{t('uauth.reset.confirm')}</Label>
            <Input
              type="password"
              value={confirm}
              placeholder={t('uauth.reset.confirm')}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </div>
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? t('uauth.reset.submitting') : t('uauth.reset.submit')}
          </Button>
          <div className="text-center text-sm">
            <Link to="/user/login" className="text-blue-600 hover:underline">
              {t('uauth.reset.goLogin')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
