import { useState, useEffect } from 'react'
import {
  Table,
  Card,
  Tag,
  Typography,
  Space,
  Button,
  Modal,
  Form,
  Input,
  Select,
  Switch,
  message,
} from 'antd'
import {
  getAdmins,
  createAdmin,
  updateAdmin,
  deleteAdmin,
  getRoles,
  changeMyPassword,
} from '../api'
import { useT } from '../i18n'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'

const { Title, Text } = Typography

export default function AdminUsers() {
  const t = useT()
  const navigate = useNavigate()
  const hasPerm = useAuthStore((state) => state.hasPerm)
  const clearToken = useAuthStore((state) => state.clearToken)
  const currentRole = useAuthStore((state) => state.role)
  const canManage = hasPerm('admin:manage')
  const isSuperAdmin = currentRole === 'super_admin'
  const [admins, setAdmins] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [createForm] = Form.useForm()
  const [editForm] = Form.useForm()

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  // Self-service "change my password" modal.
  const [pwOpen, setPwOpen] = useState(false)
  const [pwForm] = Form.useForm()

  const load = () => {
    setLoading(true)
    Promise.all([getAdmins(), getRoles()])
      .then(([a, r]) => {
        setAdmins(a || [])
        setRoles(r || [])
      })
      .catch(() => {
        setAdmins([])
        setRoles([])
      })
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const roleOptions = roles.map((r) => ({ label: r.name, value: r.code }))

  const openCreate = () => {
    createForm.resetFields()
    createForm.setFieldsValue({ enabled: true })
    setCreateOpen(true)
  }
  const submitCreate = async () => {
    try {
      const v = await createForm.validateFields()
      await createAdmin(v)
      message.success(t('adminUsers.submittedPending'))
      setCreateOpen(false)
      load()
    } catch (e) {
      // Submission blocked (e.g. duplicate credential / duplicate pending).
      // The modal is controlled (open={createOpen}) so it stays open on error;
      // we just surface the backend's warning message.
      const detail = e?.response?.data?.detail
      message.error(detail || t('adminUsers.createFailed'))
    }
  }

  const openEdit = (admin) => {
    setEditing(admin)
    editForm.setFieldsValue({
      enabled: admin.enabled,
      role_code: admin.role_code || undefined,
    })
    setEditOpen(true)
  }
  const submitEdit = async () => {
    try {
      const v = await editForm.validateFields()
      const payload = { enabled: v.enabled }
      if (v.role_code) payload.role_code = v.role_code
      await updateAdmin(editing.id, payload)
      message.success(t('adminUsers.submittedPending'))
      setEditOpen(false)
      load()
    } catch (e) {
      // Submission blocked (e.g. duplicate pending update). Controlled modal
      // stays open; surface the backend's warning message.
      const detail = e?.response?.data?.detail
      message.error(detail || t('adminUsers.updateFailed'))
    }
  }

  const openDelete = (admin) => {
    setDeleteTarget(admin)
    setDeleteOpen(true)
  }
  const confirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteAdmin(deleteTarget.id)
      message.success(t('adminUsers.deleteSubmitted'))
      setDeleteOpen(false)
      setDeleteTarget(null)
      load()
    } catch (e) {
      const detail = e?.response?.data?.detail
      message.error(detail || t('adminUsers.deleteNoPermission'))
      setDeleteOpen(false)
      setDeleteTarget(null)
    }
  }

  const submitChangePassword = async () => {
    try {
      const v = await pwForm.validateFields()
      await changeMyPassword(v.current_password, v.new_password)
      message.success(t('adminUsers.passwordChangedRelogin'))
      setPwOpen(false)
      pwForm.resetFields()
      // The backend invalidates all of this admin's sessions after a password
      // change (bump_account_version). Clear the now-dead token and send the
      // admin back to login so they re-authenticate with the new password,
      // instead of silently failing the next request with a 401.
      clearToken()
      navigate('/admin/login')
    } catch (e) {
      // Form validation errors surface inline; only toast on a real API error.
      const detail = e?.response?.data?.detail
      if (detail) {
        message.error(
          /[Cc]urrent password/.test(detail)
            ? t('adminUsers.currentPasswordWrong')
            : detail,
        )
      }
    }
  }

  const columns = [
    { title: t('adminUsers.username'), dataIndex: 'username', key: 'username' },
    {
      title: t('adminUsers.role'),
      key: 'role',
      render: (_, r) => (r.role_code ? <Tag color="blue">{r.role_code}</Tag> : <Tag>—</Tag>),
    },
    {
      title: t('adminUsers.enabled'),
      key: 'enabled',
      render: (_, r) =>
        r.enabled ? (
          <Tag color="green">{t('adminUsers.enabled')}</Tag>
        ) : (
          <Tag color="red">{t('adminUsers.disable')}</Tag>
        ),
    },
    ...(canManage
      ? [
          {
            title: t('common.action') || '操作',
            key: 'action',
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => openEdit(r)}>
                  {t('adminUsers.edit')}
                </Button>
                {r.role_code === 'viewer' && (
                  <Button
                    size="small"
                    danger
                    disabled={!isSuperAdmin}
                    title={isSuperAdmin ? '' : t('adminUsers.deleteNoPermission')}
                    onClick={() => openDelete(r)}
                  >
                    {t('adminUsers.delete')}
                  </Button>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ]

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 24,
        }}
      >
        <Title level={4} style={{ margin: 0 }}>
          {t('adminUsers.title')}
        </Title>
        <Space>
          <Button onClick={() => setPwOpen(true)}>
            {t('adminUsers.changeMyPassword')}
          </Button>
          {canManage && (
            <Button type="primary" onClick={openCreate}>
              {t('adminUsers.create')}
            </Button>
          )}
        </Space>
      </div>

      <Card styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={admins}
          loading={loading}
          pagination={false}
        />
      </Card>

      {/* Create admin */}
      <Modal
        title={t('adminUsers.create')}
        open={createOpen}
        onOk={submitCreate}
        onCancel={() => setCreateOpen(false)}
        okText={t('common.submit')}
        cancelText={t('common.cancel')}
        destroyOnClose
      >
        <Form form={createForm} layout="vertical">
          <Form.Item
            name="username"
            label={t('adminUsers.username')}
            rules={[{ required: true, message: t('adminUsers.username') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="password"
            label={t('adminUsers.password')}
            rules={[{ required: true, message: t('adminUsers.password') }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item name="role_code" label={t('adminUsers.assignRole')}>
            <Select options={roleOptions} allowClear placeholder="viewer" />
          </Form.Item>
          <Form.Item name="enabled" label={t('adminUsers.enabled')} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      {/* Edit admin */}
      <Modal
        title={t('adminUsers.edit')}
        open={editOpen}
        onOk={submitEdit}
        onCancel={() => setEditOpen(false)}
        okText={t('common.submit')}
        cancelText={t('common.cancel')}
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="enabled" label={t('adminUsers.enabled')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="role_code" label={t('adminUsers.assignRole')}>
            <Select options={roleOptions} allowClear placeholder="viewer" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Delete viewer admin (second confirmation) */}
      <Modal
        title={t('adminUsers.confirmDeleteTitle')}
        open={deleteOpen}
        onOk={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
        okText={t('common.submit')}
        cancelText={t('common.cancel')}
        okButtonProps={{ danger: true }}
        destroyOnClose
      >
        <p>{t('adminUsers.confirmDeleteContent')}</p>
        {deleteTarget && (
          <p>
            <strong>{deleteTarget.username}</strong>
          </p>
        )}
      </Modal>

      {/* Change my own password (self-service) */}
      <Modal
        title={t('adminUsers.changeMyPassword')}
        open={pwOpen}
        onOk={submitChangePassword}
        onCancel={() => setPwOpen(false)}
        okText={t('common.submit')}
        cancelText={t('common.cancel')}
        okButtonProps={{ danger: true }}
        destroyOnClose
      >
        <Form form={pwForm} layout="vertical">
          <Form.Item
            name="current_password"
            label={t('adminUsers.currentPassword')}
            rules={[{ required: true, message: t('adminUsers.currentPassword') }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item
            name="new_password"
            label={t('adminUsers.newPassword')}
            rules={[
              { required: true, message: t('adminUsers.newPassword') },
              { min: 6, message: t('adminUsers.passwordTooShort') },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirm_new_password"
            label={t('adminUsers.confirmNewPassword')}
            dependencies={['new_password']}
            rules={[
              { required: true, message: t('adminUsers.confirmNewPassword') },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('new_password') === value) {
                    return Promise.resolve()
                  }
                  return Promise.reject(new Error(t('adminUsers.confirmNewPassword')))
                },
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
