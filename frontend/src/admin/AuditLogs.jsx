import { useState, useEffect, useCallback } from 'react'
import {
  Table,
  Card,
  Input,
  DatePicker,
  Button,
  Row,
  Col,
  Tag,
  Typography,
  Space,
  Tabs,
} from 'antd'
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { getAuditLogs } from '../api'
import { useFormatTime } from '../utils/time'
import { useT } from '../i18n'

const { RangePicker } = DatePicker
const { Title, Text } = Typography

// Color-code an action by its category prefix for quick scanning.
function actionColor(action) {
  if (!action) return 'default'
  if (action.endsWith('.failed')) return 'red'
  if (action.startsWith('admin.login')) return 'green'
  if (action.startsWith('field')) return 'cyan'
  if (action.startsWith('option')) return 'geekblue'
  if (action.startsWith('warranty')) return 'purple'
  if (action.startsWith('role')) return 'orange'
  return 'default'
}

// An independent, self-contained log table for a single actor_type.
// Each instance keeps its own filter / pagination state and fetches its own
// data, so the "admin" and "user" views are fully separated.
function LogTable({ actorType }) {
  const t = useT()
  const [data, setData] = useState([])
  const formatTime = useFormatTime()
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const [actionInput, setActionInput] = useState('')
  const [action, setAction] = useState('')
  const [actorName, setActorName] = useState('')
  const [dateRange, setDateRange] = useState(null)

  const fetchData = useCallback(() => {
    setLoading(true)
    const params = { page, page_size: pageSize, actor_type: actorType }
    if (action) params.action = action
    if (actorName) params.actor_name = actorName
    if (dateRange && dateRange[0]) {
      params.start_date = dateRange[0].format('YYYY-MM-DDT00:00:00')
    }
    if (dateRange && dateRange[1]) {
      params.end_date = dateRange[1].format('YYYY-MM-DDT23:59:59')
    }

    getAuditLogs(params)
      .then((res) => {
        setData(res.items || [])
        setTotal(res.total || 0)
      })
      .catch(() => {
        setData([])
        setTotal(0)
      })
      .finally(() => setLoading(false))
  }, [page, pageSize, action, actorName, dateRange, actorType])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleActionSearch = (value) => {
    setAction(value.trim())
    setPage(1)
  }
  const handleActorName = (e) => {
    setActorName(e.target.value)
  }
  const handleDateChange = (dates) => {
    setDateRange(dates)
    setPage(1)
  }
  const handleReset = () => {
    setActionInput('')
    setAction('')
    setActorName('')
    setDateRange(null)
    setPage(1)
  }

  const columns = [
    {
      title: t('al.col.time'),
      dataIndex: 'created_at',
      key: 'created_at',
      width: 260,
      render: (val) => formatTime(val),
      sorter: true,
    },
    {
      title: t('al.col.actor'),
      key: 'actor',
      width: 160,
      render: (_, r) => <Text strong>{r.actor_name || '-'}</Text>,
    },
    {
      title: t('al.col.action'),
      dataIndex: 'action',
      key: 'action',
      width: 160,
      render: (a) => <Tag color={actionColor(a)}>{a}</Tag>,
    },
    {
      title: t('al.col.target'),
      key: 'target',
      width: 150,
      render: (_, r) =>
        r.target_type
          ? `${r.target_type}${r.target_id ? ' #' + r.target_id : ''}`
          : '-',
    },
    {
      title: t('al.col.summary'),
      dataIndex: 'summary',
      key: 'summary',
      ellipsis: true,
    },
    {
      title: t('al.col.ip'),
      dataIndex: 'ip',
      key: 'ip',
      width: 130,
    },
  ]

  return (
    <>
      <Card styles={{ body: { padding: '16px 24px' } }} style={{ marginBottom: 16 }}>
        <Row gutter={[16, 12]}>
          <Col xs={24} sm={12} md={8} lg={8}>
            <Input.Search
              placeholder={t('al.filterAction')}
              value={actionInput}
              onChange={(e) => setActionInput(e.target.value)}
              onSearch={handleActionSearch}
              allowClear
              enterButton={<SearchOutlined />}
            />
          </Col>
          <Col xs={24} sm={12} md={6} lg={5}>
            <Input
              placeholder={t('al.searchActor')}
              value={actorName}
              onChange={handleActorName}
              onPressEnter={() => {
                setPage(1)
                fetchData()
              }}
              allowClear
            />
          </Col>
          <Col xs={24} sm={12} md={8} lg={7}>
            <RangePicker
              style={{ width: '100%' }}
              value={dateRange}
              onChange={handleDateChange}
            />
          </Col>
          <Col xs={24} sm={12} md={4} lg={4}>
            <Button icon={<ReloadOutlined />} onClick={handleReset} block>
              {t('common.reset')}
            </Button>
          </Col>
        </Row>
      </Card>
      <Table
        columns={columns}
        dataSource={data}
        loading={loading}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (p, ps) => {
            setPage(p)
            setPageSize(ps)
          },
        }}
        rowKey="id"
        bordered
      />
    </>
  )
}

export default function AuditLogs() {
  const t = useT()
  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>
        {t('al.title')}
      </Title>

      <Tabs
        defaultActiveKey="admin"
        items={[
          {
            key: 'admin',
            label: t('al.tab.admin'),
            children: <LogTable actorType="admin" />,
          },
          {
            key: 'user',
            label: t('al.tab.user'),
            children: <LogTable actorType="user" />,
          },
        ]}
      />
    </div>
  )
}
