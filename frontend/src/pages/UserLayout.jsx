import { Outlet, useNavigate, Link } from 'react-router-dom'
import { useUserStore } from '../store/user'
import TzSelector from '../components/TzSelector'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

export default function UserLayout() {
  const navigate = useNavigate()
  const t = useT()
  const { email, displayName, isVerified, logout: doLogout } = useUserStore()
  const logout = async () => {
    await doLogout()
    navigate('/user/login')
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top navigation */}
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to="/user/dashboard" className="text-lg font-bold text-gray-900">
              {t('user.brand')}
            </Link>
            {/* Navigation items intentionally removed per UX request: only the
                warranty-center brand link remains in the top menu. */}
          </div>
          <div className="flex items-center gap-3">
            <LangSwitcher width={120} />
            <TzSelector />
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium text-gray-900">
                {displayName || email || t('user.account')}
              </div>
              <div className="text-xs text-gray-400">
                {isVerified ? t('user.verified') : t('user.unverified')}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
            >
              {t('common.logout')}
            </button>
          </div>
        </div>
      </header>

      {/* Page content */}
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
