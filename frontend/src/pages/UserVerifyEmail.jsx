import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { userVerifyEmail } from '../api'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import Label from '../components/ui/Label'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

export default function UserVerifyEmail() {
  const navigate = useNavigate()
  const t = useT()
  const [params] = useSearchParams()
  const [token, setToken] = useState(params.get('token') || '')
  const [status, setStatus] = useState('idle') // idle | verifying | ok | error
  const [error, setError] = useState(null)

  // Auto-verify when arriving with a token in the URL (e.g. from the
  // register / forgot-password success screens).
  useEffect(() => {
    if (token.trim()) {
      verify(token.trim())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const verify = async (tok) => {
    setStatus('verifying')
    setError(null)
    try {
      await userVerifyEmail(tok)
      setStatus('ok')
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(typeof detail === 'string' ? detail : t('uauth.verify.failed'))
      setStatus('error')
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="absolute top-4 right-4">
        <LangSwitcher width={120} />
      </div>
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold text-center text-gray-900 mb-8">
          {t('uauth.verify.title')}
        </h1>

        {status === 'ok' ? (
          <div className="rounded-lg border border-green-200 bg-green-50 p-6 text-center">
            <h2 className="text-lg font-semibold text-green-800 mb-2">
              {t('uauth.verify.ok')}
            </h2>
            <p className="text-sm text-green-700 mb-4">
              {t('uauth.verify.okDesc')}
            </p>
            <button
              type="button"
              onClick={() => navigate('/user/login')}
              className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t('uauth.verify.goLogin')}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!token.trim()) {
                setError(t('uauth.verify.tokenRequired'))
                return
              }
              verify(token.trim())
            }}
            className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
          >
            <div>
              <Label className="block mb-1.5">{t('uauth.verify.token')}</Label>
              <Input
                type="text"
                value={token}
                placeholder={t('uauth.verify.token')}
                onChange={(e) => setToken(e.target.value)}
                required
                disabled={status === 'verifying'}
              />
            </div>
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-800">{error}</p>
              </div>
            )}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={status === 'verifying'}
            >
              {status === 'verifying'
                ? t('uauth.verify.verifying')
                : t('uauth.verify.submit')}
            </Button>
            <div className="text-center text-sm">
              <Link to="/user/login" className="text-blue-600 hover:underline">
                {t('uauth.verify.goLogin')}
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
