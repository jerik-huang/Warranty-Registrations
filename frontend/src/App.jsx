import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from './store/auth'
import { useUserStore } from './store/user'

import WarrantyPage from './pages/WarrantyPage'
import SuccessPage from './pages/SuccessPage'
import AdminLogin from './admin/AdminLogin'
import WarrantyList from './admin/WarrantyList'
import WarrantyDetail from './admin/WarrantyDetail'
import WarrantyCreate from './pages/WarrantyCreate'
import FormConfig from './admin/FormConfig'
import AuditLogs from './admin/AuditLogs'
import Roles from './admin/Roles'
import AdminUsers from './admin/AdminUsers'
import ApprovalRequests from './admin/ApprovalRequests'
import AdminLayout from './admin/AdminLayout'

import UserLogin from './pages/UserLogin'
import UserRegister from './pages/UserRegister'
import UserLayout from './pages/UserLayout'
import UserDashboard from './pages/UserDashboard'
import UserMyWarranties from './pages/UserMyWarranties'
import UserWarrantyEdit from './pages/UserWarrantyEdit'
import UserForgotPassword from './pages/UserForgotPassword'
import UserResetPassword from './pages/UserResetPassword'
import UserVerifyEmail from './pages/UserVerifyEmail'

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

/**
 * Route guard for regular user pages.
 * If no user token is stored, redirect to /user/login.
 */
function ProtectedUserRoute({ children }) {
  const token = useUserStore((state) => state.token)
  const location = useLocation()

  if (!token) {
    return <Navigate to="/user/login" state={{ from: location }} replace />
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

      {/* Regular user auth / account routes */}
      <Route path="/user/login" element={<UserLogin />} />
      <Route path="/user/register" element={<UserRegister />} />
      <Route path="/user/forgot-password" element={<UserForgotPassword />} />
      <Route path="/user/reset-password" element={<UserResetPassword />} />
      <Route path="/user/verify-email" element={<UserVerifyEmail />} />
      <Route
        path="/user"
        element={
          <ProtectedUserRoute>
            <UserLayout />
          </ProtectedUserRoute>
        }
      >
        <Route index element={<Navigate to="/user/dashboard" replace />} />
        <Route path="dashboard" element={<UserDashboard />} />
        <Route path="my-warranties" element={<UserMyWarranties />} />
        <Route path="my-warranties/:id" element={<UserWarrantyEdit />} />
      </Route>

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
        <Route path="warranties/new" element={<WarrantyCreate />} />
        <Route path="warranties/:id" element={<WarrantyDetail />} />
        <Route path="form-config" element={<FormConfig />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="roles" element={<Roles />} />
        <Route path="admins" element={<AdminUsers />} />
        <Route path="approval-requests" element={<ApprovalRequests />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/warranty" replace />} />
    </Routes>
  )
}
