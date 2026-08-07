import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Card, Form, Input, Button, message, Typography } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { adminLogin } from '../api'
import { useAuthStore } from '../store/auth'

const { Title, Text } = Typography

export default function AdminLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const [loading, setLoading] = useState(false)
  const setToken = useAuthStore((state) => state.setToken)

  // Get the page to redirect to after login
  const from = location.state?.from?.pathname || '/admin/warranties'

  const onFinish = async (values) => {
    setLoading(true)
    try {
      const data = await adminLogin(values.username, values.password)
      setToken(data.access_token)
      message.success('Login successful')
      navigate(from, { replace: true })
    } catch (err) {
      // FastAPI validation errors return `detail` as an ARRAY of
      // {loc, msg, type}. Passing that straight to message.error() crashes
      // React ("Objects are not valid as a React child"), so normalize it
      // into a readable string first.
      const raw = err?.response?.data?.detail
      let detail = 'Login failed. Please check your credentials.'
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
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <Title level={3} style={{ marginBottom: 8 }}>
            Admin Login
          </Title>
          <Text type="secondary">
            Sign in to the warranty registration admin panel
          </Text>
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
            label="Username"
            rules={[
              { required: true, message: 'Please enter your username' },
            ]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="Enter username"
            />
          </Form.Item>

          <Form.Item
            name="password"
            label="Password"
            rules={[
              { required: true, message: 'Please enter your password' },
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Enter password"
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0 }}>
            <Button
              type="primary"
              htmlType="submit"
              block
              loading={loading}
            >
              Sign In
            </Button>
          </Form.Item>
        </Form>

        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Default credentials: admin / admin123
          </Text>
        </div>
      </Card>
    </div>
  )
}
