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
  Checkbox,
  message,
} from 'antd'
import {
  getRoles,
  createRole,
  updateRole,
  updateRolePermissions,
} from '../api'
import { useT } from '../i18n'
import { useAuthStore } from '../store/auth'

const { Title, Text } = Typography

// Catalog of every permission code (mirrors backend app/rbac.PERMISSIONS).
const PERMISSION_CODES = [
  { code: 'warranty:read', label: '查看保修登记' },
  { code: 'warranty:write', label: '新建/编辑保修登记' },
  { code: 'warranty:delete', label: '删除保修登记' },
  { code: 'warranty:export', label: '导出保修登记' },
  { code: 'audit:read', label: '查看审计日志' },
  { code: 'dashboard:read', label: '查看数据看板' },
  { code: 'form:read', label: '查看表单配置' },
  { code: 'form:write', label: '新建/修改表单字段与选项' },
  { code: 'role:read', label: '查看角色与权限' },
  { code: 'role:write', label: '管理角色与角色权限' },
  { code: 'admin:manage', label: '管理管理员账号' },
]

function permColor(code) {
  if (code.endsWith(':write') || code === 'admin:manage' || code === 'role:write')
    return 'volcano'
  if (code.endsWith(':export')) return 'purple'
  if (code.startsWith('audit') || code.startsWith('role')) return 'geekblue'
  if (code.startsWith('dashboard')) return 'green'
  return 'default'
}

export default function Roles() {
  const t = useT()
  const hasPerm = useAuthStore((state) => state.hasPerm)
  const canWrite = hasPerm('role:write')
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)

  // Modal state
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [permOpen, setPermOpen] = useState(false)
  const [editing, setEditing] = useState(null) // role being edited / perm-edited

  const [createForm] = Form.useForm()
  const [editForm] = Form.useForm()
  const [permChecked, setPermChecked] = useState([])

  const load = () => {
    setLoading(true)
    getRoles()
      .then((res) => setData(res || []))
      .catch(() => setData([]))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const openCreate = () => {
    createForm.resetFields()
    createForm.setFieldsValue({ permissions: [] })
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    const v = await createForm.validateFields()
    await createRole(v)
    message.success(t('roles.submittedPending'))
    setCreateOpen(false)
    load()
  }

  const openEdit = (role) => {
    setEditing(role)
    editForm.setFieldsValue({ name: role.name, description: role.description || '' })
    setEditOpen(true)
  }
  const submitEdit = async () => {
    const v = await editForm.validateFields()
    await updateRole(editing.id ?? 0, v)
    message.success(t('roles.submittedPending'))
    setEditOpen(false)
    load()
  }

  const openPerm = (role) => {
    setEditing(role)
    setPermChecked(role.permissions || [])
    setPermOpen(true)
  }
  const submitPerm = async () => {
    await updateRolePermissions(editing.id ?? 0, permChecked)
    message.success(t('roles.submittedPending'))
    setPermOpen(false)
    load()
  }

  const columns = [
    {
      title: t('roles.role'),
      key: 'role',
      width: 200,
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Text strong>{r.name}</Text>
          <Tag>{r.code}</Tag>
          {r.is_system && <Tag color="gold">system</Tag>}
        </Space>
      ),
    },
    {
      title: t('roles.description'),
      dataIndex: 'description',
      key: 'description',
      render: (v) => v || '-',
    },
    {
      title: t('roles.permissions'),
      dataIndex: 'permissions',
      key: 'permissions',
      render: (perms) => (
        <Space size={[4, 4]} wrap>
          {(perms || []).map((p) => (
            <Tag key={p} color={permColor(p)}>
              {p}
            </Tag>
          ))}
        </Space>
      ),
    },
    ...(canWrite
      ? [
          {
            title: t('common.action') || '操作',
            key: 'action',
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => openEdit(r)}>
                  {t('roles.edit')}
                </Button>
                <Button size="small" onClick={() => openPerm(r)}>
                  {t('roles.editPermissions')}
                </Button>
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
          {t('roles.title')}
        </Title>
        {canWrite && (
          <Button type="primary" onClick={openCreate}>
            {t('roles.create')}
          </Button>
        )}
      </div>

      <Card styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="code"
          columns={columns}
          dataSource={data}
          loading={loading}
          pagination={false}
        />
      </Card>

      {/* Create role */}
      <Modal
        title={t('roles.create')}
        open={createOpen}
        onOk={submitCreate}
        onCancel={() => setCreateOpen(false)}
        okText={t('common.submit') || 'Submit'}
        cancelText={t('common.cancel') || 'Cancel'}
        destroyOnClose
      >
        <Form form={createForm} layout="vertical">
          <Form.Item
            name="code"
            label={t('roles.code')}
            rules={[{ required: true, message: t('roles.code') }]}
          >
            <Input placeholder="e.g. editor" />
          </Form.Item>
          <Form.Item name="name" label={t('roles.name')}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label={t('roles.description')}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="permissions" label={t('roles.permissionMatrix')}>
            <Checkbox.Group>
              <Space direction="vertical">
                {PERMISSION_CODES.map((p) => (
                  <Checkbox key={p.code} value={p.code}>
                    <code>{p.code}</code> — {p.label}
                  </Checkbox>
                ))}
              </Space>
            </Checkbox.Group>
          </Form.Item>
        </Form>
      </Modal>

      {/* Edit role info */}
      <Modal
        title={t('roles.edit')}
        open={editOpen}
        onOk={submitEdit}
        onCancel={() => setEditOpen(false)}
        okText={t('common.submit') || 'Submit'}
        cancelText={t('common.cancel') || 'Cancel'}
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="name" label={t('roles.name')}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label={t('roles.description')}>
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Edit permissions */}
      <Modal
        title={t('roles.editPermissions')}
        open={permOpen}
        onOk={submitPerm}
        onCancel={() => setPermOpen(false)}
        okText={t('common.submit') || 'Submit'}
        cancelText={t('common.cancel') || 'Cancel'}
        width={520}
        destroyOnClose
      >
        <Checkbox.Group value={permChecked} onChange={setPermChecked}>
          <Space direction="vertical">
            {PERMISSION_CODES.map((p) => (
              <Checkbox key={p.code} value={p.code}>
                <code>{p.code}</code> — {p.label}
              </Checkbox>
            ))}
          </Space>
        </Checkbox.Group>
      </Modal>
    </div>
  )
}
