import { useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, theme, Button, Space } from 'antd'
import {
  FileTextOutlined,
  SettingOutlined,
  HistoryOutlined,
  SafetyOutlined,
  TeamOutlined,
  CheckCircleOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons'
import { useAuthStore } from '../store/auth'
import { adminLogout } from '../api'
import TzSelector from '../components/TzSelector'
import LangSwitcher from '../components/LangSwitcher'
import { useT } from '../i18n'

const { Header, Sider, Content } = Layout

export default function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const [collapsed, setCollapsed] = useState(false)
  const clearToken = useAuthStore((state) => state.clearToken)
  const hasPerm = useAuthStore((state) => state.hasPerm)
  const role = useAuthStore((state) => state.role)

  const {
    token: { colorBgContainer },
  } = theme.useToken()

  // Determine active menu key from current path
  const getSelectedKey = () => {
    if (location.pathname.startsWith('/admin/warranties')) return 'warranties'
    if (location.pathname.startsWith('/admin/form-config')) return 'form-config'
    if (location.pathname.startsWith('/admin/audit-logs')) return 'audit-logs'
    if (location.pathname.startsWith('/admin/roles')) return 'roles'
    if (location.pathname.startsWith('/admin/admins')) return 'admins'
    if (location.pathname.startsWith('/admin/approval-requests')) return 'approvals'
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

  // Build menu items, hiding entries the current admin lacks permission for.
  const menuItems = [
    {
      key: 'warranties',
      icon: <FileTextOutlined />,
      label: t('admin.menu.warranties'),
      onClick: () => navigate('/admin/warranties'),
    },
    hasPerm('form:write') && {
      key: 'form-config',
      icon: <SettingOutlined />,
      label: t('admin.menu.formConfig'),
      onClick: () => navigate('/admin/form-config'),
    },
    hasPerm('audit:read') && {
      key: 'audit-logs',
      icon: <HistoryOutlined />,
      label: t('admin.menu.auditLogs'),
      onClick: () => navigate('/admin/audit-logs'),
    },
    // Unified "Access & Admin" entry with a secondary (sub) menu.
    // Visible only when the admin has at least one of the child permissions.
    (hasPerm('role:read') || hasPerm('admin:manage') || role === 'super_admin') && {
      key: 'access-control',
      icon: <SafetyOutlined />,
      label: t('admin.menu.accessControl'),
      children: [
        hasPerm('role:read') && {
          key: 'roles',
          icon: <SafetyOutlined />,
          label: t('admin.menu.roles'),
          onClick: () => navigate('/admin/roles'),
        },
        hasPerm('admin:manage') && {
          key: 'admins',
          icon: <TeamOutlined />,
          label: t('admin.menu.admins'),
          onClick: () => navigate('/admin/admins'),
        },
        role === 'super_admin' && {
          key: 'approvals',
          icon: <CheckCircleOutlined />,
          label: t('admin.menu.approvals'),
          onClick: () => navigate('/admin/approval-requests'),
        },
      ].filter(Boolean),
    },
  ].filter(Boolean)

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
          {collapsed ? t('admin.collapsedTitle') : t('admin.title')}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[getSelectedKey()]}
          defaultOpenKeys={['access-control']}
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
            <LangSwitcher width={130} />
            <TzSelector />
            <Button
              type="primary"
              danger
              icon={<LogoutOutlined />}
              onClick={handleLogout}
            >
              {t('common.logout')}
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
