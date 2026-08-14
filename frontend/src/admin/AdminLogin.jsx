import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Card, Form, Input, Button, message, Typography } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { adminLogin } from '../api'
import { useAuthStore } from '../store/auth'
import { useT } from '../i18n'
import LangSwitcher from '../components/LangSwitcher'

const { Title, Text } = Typography

export default function AdminLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const [loading, setLoading] = useState(false)
  const setToken = useAuthStore((state) => state.setToken)

  // Get the page to redirect to after login
  const from = location.state?.from?.pathname || '/admin/warranties'

  const onFinish = async (values) => {
    setLoading(true)
    try {
      const data = await adminLogin(values.username, values.password)
      setToken(data.access_token, data.role, data.permissions || [])
      message.success(t('admin.login.success'))
      navigate(from, { replace: true })
    } catch (err) {
      const raw = err?.response?.data?.detail
      let detail = t('admin.login.failed')
      if (typeof raw === 'string') {
        detail = raw
      } else if (Array.isArray(raw)) {
        detail = raw
          .map((item) => (item && (item.msg || item.type)) || '')
          .filter(Boolean)
          .join('; ')
      } else if (raw && typeof raw === 'object') {
        detail = raw.msg || raw.message || JSON.stringify(raw)
      }
      message.error(detail)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f0f2f5',
        padding: '16px',
      }}
    >
      <Card
        style={{
          width: '100%',
          maxWidth: 400,
          boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
        }}
        styles={{ body: { padding: '32px 24px' } }}
      >
        <div
          style={{
            textAlign: 'center',
            marginBottom: 24,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
        >
          <div>
            <Title level={3} style={{ marginBottom: 8 }}>
              {t('admin.login.title')}
            </Title>
            <Text type="secondary">{t('admin.login.subtitle')}</Text>
          </div>
          <LangSwitcher width={120} />
        </div>

        <Form
          name="admin_login"
          onFinish={onFinish}
          autoComplete="off"
          size="large"
          layout="vertical"
        >
          <Form.Item
            name="username"
            label={t('admin.login.username')}
            rules={[
              { required: true, message: t('admin.login.usernameReq') },
            ]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder={t('admin.login.username')}
            />
          </Form.Item>

          <Form.Item
            name="password"
            label={t('admin.login.password')}
            rules={[
              { required: true, message: t('admin.login.passwordReq') },
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder={t('admin.login.password')}
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0 }}>
            <Button
              type="primary"
              htmlType="submit"
              block
              loading={loading}
            >
              {t('admin.login.signIn')}
            </Button>
          </Form.Item>
        </Form>

        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {t('admin.login.defaultCreds')}
          </Text>
        </div>
      </Card>
    </div>
  )
}
