import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { userLogin, getUserMe } from '../api'
import { useUserStore } from '../store/user'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import Label from '../components/ui/Label'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

export default function UserLogin() {
  const navigate = useNavigate()
  const t = useT()
  const setSession = useUserStore((s) => s.setSession)
  const setProfile = useUserStore((s) => s.setProfile)
  const isLoggedIn = useUserStore((s) => !!s.token)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  if (isLoggedIn) {
    navigate('/user/dashboard', { replace: true })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await userLogin(email.trim(), password)
      setSession(res.access_token, { email: email.trim() })
      try {
        const me = await getUserMe()
        setProfile(me)
      } catch {
        /* profile refresh is best-effort */
      }
      navigate('/user/dashboard')
    } catch (err) {
      const detail = err?.response?.data?.detail || t('uauth.login.failed')
      setError(typeof detail === 'string' ? detail : t('uauth.login.failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="absolute top-4 right-4">
        <LangSwitcher width={120} />
      </div>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">
            {t('uauth.login.title')}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('uauth.login.subtitle')}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
        >
          <div>
            <Label className="block mb-1.5">{t('uauth.login.email')}</Label>
            <Input
              type="email"
              value={email}
              placeholder="you@example.com"
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <Label className="block mb-1.5">{t('uauth.login.password')}</Label>
            <Input
              type="password"
              value={password}
              placeholder="••••••••"
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? t('uauth.login.signingIn') : t('uauth.login.signIn')}
          </Button>

          <div className="flex items-center justify-between text-sm">
            <Link to="/user/register" className="text-blue-600 hover:underline">
              {t('uauth.login.registerLink')}
            </Link>
            <Link
              to="/user/forgot-password"
              className="text-gray-500 hover:underline"
            >
              {t('uauth.login.forgotLink')}
            </Link>
          </div>
        </form>

        <p className="mt-6 text-center text-xs text-gray-400">
          {t('uauth.login.directSubmit')}{' '}
          <Link to="/warranty" className="text-blue-600 hover:underline">
            {t('uauth.login.submitLink')}
          </Link>
        </p>
      </div>
    </div>
  )
}
