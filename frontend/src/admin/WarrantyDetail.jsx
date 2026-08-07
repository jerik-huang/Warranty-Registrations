import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Card,
  Descriptions,
  Button,
  Spin,
  Typography,
  Table,
  Empty,
  message,
} from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { getWarrantyDetail } from '../api'

const { Title } = Typography

export default function WarrantyDetail() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    getWarrantyDetail(id)
      .then((data) => {
        setDetail(data)
      })
      .catch(() => {
        message.error('Failed to load warranty detail')
      })
      .finally(() => {
        setLoading(false)
      })
  }, [id])

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0' }}>
        <Spin size="large" />
      </div>
    )
  }

  if (!detail) {
    return (
      <div>
        <Button
          type="link"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/admin/warranties')}
          style={{ paddingLeft: 0, marginBottom: 16 }}
        >
          Back to List
        </Button>
        <Empty description="Record not found" />
      </div>
    )
  }

  // Parse answers_json - it's already parsed by the backend into a list of objects
  const answers = Array.isArray(detail.answers_json)
    ? detail.answers_json
    : []

  // Answers table columns
  const answerColumns = [
    {
      title: 'Field',
      dataIndex: 'label',
      key: 'label',
      width: 200,
    },
    {
      title: 'Value',
      dataIndex: 'displayValue',
      key: 'displayValue',
      render: (text, record) => {
        if (text !== null && text !== undefined && text !== '') return text
        // Fallback to raw value
        if (Array.isArray(record.value)) {
          return record.value.join(', ')
        }
        return record.value != null ? String(record.value) : '-'
      },
    },
  ]

  return (
    <div>
      {/* Back button */}
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate('/admin/warranties')}
        style={{ paddingLeft: 0, marginBottom: 16 }}
      >
        Back to List
      </Button>

      <Title level={4} style={{ marginBottom: 24 }}>
        Warranty Registration #{detail.id}
      </Title>

      {/* Basic info */}
      <Card title="Basic Information" style={{ marginBottom: 16 }}>
        <Descriptions bordered column={{ xs: 1, sm: 2 }} size="middle">
          <Descriptions.Item label="ID">{detail.id}</Descriptions.Item>
          <Descriptions.Item label="Submitted At">
            {detail.created_at
              ? dayjs(detail.created_at).format('YYYY-MM-DD HH:mm:ss')
              : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Name">
            {detail.name || '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Email">
            {detail.email || '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Phone">
            {detail.phone || '-'}
          </Descriptions.Item>
          <Descriptions.Item label="SN Code">
            {detail.sn_code || '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Platform">
            {detail.platform_value || '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Product">
            {detail.product_value || '-'}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {/* Full answers */}
      <Card title="All Submitted Fields">
        <Table
          rowKey={(record, index) => `${record.key}-${index}`}
          columns={answerColumns}
          dataSource={answers}
          pagination={false}
          size="middle"
          locale={{
            emptyText: <Empty description="No additional fields" />,
          }}
        />
      </Card>
    </div>
  )
}
