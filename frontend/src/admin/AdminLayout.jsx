import { useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, theme, Button, Space } from 'antd'
import {
  FileTextOutlined,
  SettingOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons'
import { useAuthStore } from '../store/auth'
import { adminLogout } from '../api'

const { Header, Sider, Content } = Layout

export default function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const clearToken = useAuthStore((state) => state.clearToken)

  const {
    token: { colorBgContainer },
  } = theme.useToken()

  // Determine active menu key from current path
  const getSelectedKey = () => {
    if (location.pathname.startsWith('/admin/warranties')) return 'warranties'
    if (location.pathname.startsWith('/admin/form-config')) return 'form-config'
    return 'warranties'
  }

  const handleLogout = async () => {
    try {
      await adminLogout()
    } catch (err) {
      // Ignore errors, proceed with local logout
    }
    clearToken()
    navigate('/admin/login')
  }

  const menuItems = [
    {
      key: 'warranties',
      icon: <FileTextOutlined />,
      label: 'Warranty List',
      onClick: () => navigate('/admin/warranties'),
    },
    {
      key: 'form-config',
      icon: <SettingOutlined />,
      label: 'Form Config',
      onClick: () => navigate('/admin/form-config'),
    },
  ]

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        theme="dark"
        width={220}
      >
        <div
          style={{
            height: 56,
            margin: 8,
            borderRadius: 6,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: collapsed ? 14 : 16,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          {collapsed ? 'Admin' : 'Warranty Admin'}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[getSelectedKey()]}
          items={menuItems}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            padding: '0 16px',
            background: colorBgContainer,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Button
            type="text"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ fontSize: 16, width: 48, height: 48 }}
          />
          <Space>
            <Button
              type="primary"
              danger
              icon={<LogoutOutlined />}
              onClick={handleLogout}
            >
              Logout
            </Button>
          </Space>
        </Header>
        <Content
          style={{
            margin: 16,
            padding: 24,
            background: colorBgContainer,
            borderRadius: 8,
            minHeight: 280,
            overflow: 'auto',
          }}
        >
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
