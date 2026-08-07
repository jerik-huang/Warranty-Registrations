import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from './store/auth'

import WarrantyPage from './pages/WarrantyPage'
import SuccessPage from './pages/SuccessPage'
import AdminLogin from './admin/AdminLogin'
import WarrantyList from './admin/WarrantyList'
import WarrantyDetail from './admin/WarrantyDetail'
import FormConfig from './admin/FormConfig'
import AdminLayout from './admin/AdminLayout'

/**
 * Route guard for admin pages.
 * If no token is stored, redirect to /admin/login.
 */
function ProtectedRoute({ children }) {
  const token = useAuthStore((state) => state.token)
  const location = useLocation()

  if (!token) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />
  }
  return children
}

export default function App() {
  return (
    <Routes>
      {/* User-facing routes */}
      <Route path="/" element={<Navigate to="/warranty" replace />} />
      <Route path="/warranty" element={<WarrantyPage />} />
      <Route path="/warranty/success" element={<SuccessPage />} />

      {/* Admin routes */}
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/admin/warranties" replace />} />
        <Route path="warranties" element={<WarrantyList />} />
        <Route path="warranties/:id" element={<WarrantyDetail />} />
        <Route path="form-config" element={<FormConfig />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/warranty" replace />} />
    </Routes>
  )
}
