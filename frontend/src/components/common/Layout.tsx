import { Layout as AntLayout, Menu, Typography, Button, Space, Badge } from 'antd'
import {
  DashboardOutlined,
  FileTextOutlined,
  LineChartOutlined,
  CheckSquareOutlined,
  CarOutlined,
  DatabaseOutlined,
  KeyOutlined,
  LogoutOutlined,
  ShoppingOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../stores/auth'
import { hasLogisticsAccess } from '../../utils/roles'
import { ChangePasswordModal } from './ChangePasswordModal'
import { approvalsApi } from '../../api/approvals'

const { Header, Sider, Content } = AntLayout

export function AppLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [pendingApprovalCount, setPendingApprovalCount] = useState<number | null>(null)

  const path = location.pathname
  const selectedKey = path.startsWith('/requests/create')
    ? '/requests/create'
    : path.startsWith('/requests')
      ? '/requests/my'
      : path.startsWith('/approvals')
        ? path
        : path.startsWith('/logistics')
          ? path
          : path.startsWith('/references/products')
            ? '/references/products'
            : path.startsWith('/references/objects')
              ? '/references/objects'
              : path.startsWith('/references')
                ? path
                : path.startsWith('/admin')
                  ? path
                  : path.startsWith('/analytics')
                    ? '/analytics'
                    : path

  const canCreate = user?.role === 'commercial' || hasLogisticsAccess(user?.role)
  const showPP = user?.role === 'pp'
  const showEconomy = user?.role === 'economist'
  const showAdmin = hasLogisticsAccess(user?.role)
  const showAudit = user?.role === 'admin'

  useEffect(() => {
    let cancelled = false

    const loadPendingCount = async () => {
      if (user?.role !== 'pp' && user?.role !== 'economist') {
        setPendingApprovalCount(null)
        return
      }

      try {
        const response = user.role === 'pp'
          ? await approvalsApi.getPPPending({ page: 1, limit: 1 })
          : await approvalsApi.getEconomyPending({ page: 1, limit: 1 })
        if (!cancelled) {
          setPendingApprovalCount(response.data.meta?.total ?? response.data.data.length)
        }
      } catch {
        // The menu remains usable when the count cannot be loaded.
      }
    }

    void loadPendingCount()
    return () => {
      cancelled = true
    }
  }, [user?.role, location.pathname])

  const approvalLabel = (label: string) => (
    <Badge
      className="approval-count-badge"
      count={pendingApprovalCount ?? 0}
      overflowCount={999}
    >
      <span>{label}</span>
    </Badge>
  )

  const menuItems = [
    { key: '/dashboard', icon: <DashboardOutlined />, label: 'Дашборд' },
    { key: '/analytics', icon: <LineChartOutlined />, label: 'Аналитика' },
    { key: '/requests/my', icon: <FileTextOutlined />, label: 'Запросы' },
    ...(canCreate
      ? [
          {
            key: '/requests/create',
            icon: <FileTextOutlined />,
            label: 'Создать запрос',
          },
        ]
      : []),
    ...(showPP
      ? [
          {
            key: '/approvals/pp',
            icon: <CheckSquareOutlined />,
            label: approvalLabel('Согласование ПП'),
          },
        ]
      : []),
    ...(showEconomy
      ? [
          {
            key: '/approvals/economy',
            icon: <CheckSquareOutlined />,
            label: approvalLabel('Согласование экономиста'),
          },
        ]
      : []),
    { key: '/normatives', icon: <DatabaseOutlined />, label: 'Нормативы' },
    {
      key: '/logistics/dashboard',
      icon: <CarOutlined />,
      label: 'Логистика',
    },
    {
      key: '/logistics/production-aging',
      icon: <CarOutlined />,
      label: 'Сроки производства',
    },
    {
      key: '/logistics/one-time',
      icon: <CarOutlined />,
      label: 'Разовые перемещения',
    },
    {
      key: '/actual-shipments',
      icon: <ShoppingOutlined />,
      label: 'Продажи',
    },
    {
      key: '/references/products',
      icon: <DatabaseOutlined />,
      label: 'Продукты',
    },
    {
      key: '/references/objects',
      icon: <DatabaseOutlined />,
      label: 'Объекты',
    },
    {
      key: '/references/clients',
      icon: <DatabaseOutlined />,
      label: 'Клиенты',
    },
    ...(showAdmin
      ? [
          {
            key: 'admin',
            icon: <TeamOutlined />,
            label: 'Администрирование',
            children: [
              { key: '/admin/users', label: 'Пользователи' },
              { key: '/admin/departments', label: 'Подразделения' },
              { key: '/admin/params', label: 'Параметры' },
              { key: '/admin/balance-history', label: 'История доступных остатков' },
              ...(showAudit
                ? [{ key: '/admin/audit', label: 'Журнал действий' }]
                : []),
            ],
          },
        ]
      : []),
  ]

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      <Sider breakpoint="lg" collapsedWidth={64}>
        <div
          style={{
            color: '#fff',
            padding: '16px',
            fontWeight: 600,
            fontSize: 16,
          }}
        >
          Standart Reserve
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          defaultOpenKeys={showAdmin ? ['admin'] : []}
          onClick={({ key }) => {
            if (key.startsWith('/')) {
              navigate(key)
            }
          }}
          items={menuItems}
        />
      </Sider>
      <AntLayout>
        <Header
          style={{
            background: '#fff',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            padding: '0 24px',
          }}
        >
          <Space>
            <Typography.Text>{user?.full_name ?? 'Гость'}</Typography.Text>
            <Button
              icon={<KeyOutlined />}
              onClick={() => setChangePasswordOpen(true)}
            >
              Сменить пароль
            </Button>
            <Button
              icon={<LogoutOutlined />}
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              Выйти
            </Button>
          </Space>
        </Header>
        <Content style={{ margin: 24, background: '#fff', padding: 24 }}>
          <Outlet />
        </Content>
      </AntLayout>
      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </AntLayout>
  )
}
