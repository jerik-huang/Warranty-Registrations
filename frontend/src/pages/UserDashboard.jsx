import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Modal, Input, Checkbox, Button, message } from 'antd'
import { useUserStore } from '../store/user'
import MyWarrantiesList from '../components/MyWarrantiesList'
import { useT } from '../i18n'
import { deleteUserAccount } from '../api'

export default function UserDashboard() {
  const t = useT()
  const { email, displayName, isVerified, logout } = useUserStore()
  const navigate = useNavigate()
  const name = displayName || email || t('user.account')

  const [delOpen, setDelOpen] = useState(false)
  const [delPassword, setDelPassword] = useState('')
  const [delConfirm, setDelConfirm] = useState(false)
  const [delSubmitting, setDelSubmitting] = useState(false)

  const resetDeleteState = () => {
    setDelPassword('')
    setDelConfirm(false)
  }

  const handleDelete = async () => {
    if (!delPassword || !delConfirm) return
    setDelSubmitting(true)
    try {
      await deleteUserAccount(delPassword)
      message.success(t('account.success'))
      // Clear local session, then send the user to the login screen.
      await logout()
      navigate('/user/login')
    } catch (e) {
      const detail = e?.response?.data?.detail
      if (detail === 'Incorrect password') {
        message.error(t('account.wrongPassword'))
      } else {
        message.error(typeof detail === 'string' ? detail : t('account.failed'))
      }
    } finally {
      setDelSubmitting(false)
      setDelOpen(false)
      resetDeleteState()
    }
  }

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              {t('user.greeting', { name })}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {t('user.greetingDesc')}
            </p>
          </div>
          {isVerified ? (
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              {t('user.verified')}
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-700">
              {t('user.unverified')}
            </span>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          to="/warranty"
          className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-400"
        >
          <div className="text-sm font-medium text-gray-900">
            {t('user.card.submitNew')}
          </div>
          <div className="mt-1 text-xs text-gray-500">
            {t('user.card.submitNewDesc')}
          </div>
        </Link>
        <Link
          to="/user/my-warranties"
          className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-400"
        >
          <div className="text-sm font-medium text-gray-900">
            {t('user.card.viewMine')}
          </div>
          <div className="mt-1 text-xs text-gray-500">
            {t('user.card.viewMineDesc')}
          </div>
        </Link>
      </div>

      {/* Recent warranties */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">
            {t('user.recentTitle')}
          </h2>
          <Link
            to="/user/my-warranties"
            className="text-sm text-blue-600 hover:underline"
          >
            {t('common.viewAll')}
          </Link>
        </div>
        <MyWarrantiesList limit={5} compact />
      </div>

      {/* Account settings — danger zone */}
      <div className="rounded-lg border border-red-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900">
          {t('account.dangerZone')}
        </h2>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium text-gray-900">
              {t('account.deleteCardTitle')}
            </div>
            <div className="mt-1 max-w-md text-xs text-gray-500">
              {t('account.deleteCardDesc')}
            </div>
          </div>
          <Button danger size="small" onClick={() => setDelOpen(true)}>
            {t('account.deleteBtn')}
          </Button>
        </div>
      </div>

      {/* Delete-account confirmation modal */}
      <Modal
        title={t('account.modalTitle')}
        open={delOpen}
        onCancel={() => {
          if (!delSubmitting) {
            setDelOpen(false)
            resetDeleteState()
          }
        }}
        footer={[
          <Button
            key="cancel"
            size="small"
            onClick={() => {
              setDelOpen(false)
              resetDeleteState()
            }}
            disabled={delSubmitting}
          >
            {t('account.cancel')}
          </Button>,
          <Button
            key="ok"
            danger
            type="primary"
            size="small"
            loading={delSubmitting}
            disabled={!delPassword || !delConfirm}
            onClick={handleDelete}
          >
            {t('account.deleteBtn')}
          </Button>,
        ]}
      >
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {t('account.modalWarning')}
        </div>

        <label className="mb-1 block text-sm font-medium text-gray-700">
          {t('account.passwordLabel')}
        </label>
        <Input.Password
          value={delPassword}
          onChange={(e) => setDelPassword(e.target.value)}
          placeholder={t('account.passwordPlaceholder')}
          onPressEnter={handleDelete}
          autoFocus
        />

        <div className="mt-3">
          <Checkbox
            checked={delConfirm}
            onChange={(e) => setDelConfirm(e.target.checked)}
          >
            {t('account.confirmCheck')}
          </Checkbox>
        </div>
      </Modal>
    </div>
  )
}
