import { useState, useEffect } from 'react'
import {
  Table,
  Card,
  Tag,
  Typography,
  Space,
  Button,
  Modal,
  Input,
  Select,
  message,
} from 'antd'
import { getApprovalRequests, approveRequest, rejectRequest } from '../api'
import { useT } from '../i18n'
import { useAuthStore } from '../store/auth'
import { useFormatTime } from '../utils/time'

const { Title, Text } = Typography

const statusColor = { pending: 'orange', approved: 'green', rejected: 'red' }

export default function ApprovalRequests() {
  const t = useT()
  const role = useAuthStore((state) => state.role)
  const isSuperAdmin = role === 'super_admin'
  const formatTime = useFormatTime()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('pending')

  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewApproving, setReviewApproving] = useState(false)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [note, setNote] = useState('')

  const load = () => {
    setLoading(true)
    getApprovalRequests(filter === 'all' ? undefined : filter)
      .then((res) => setItems(res || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }
  useEffect(load, [filter])

  const openReview = (rec, approving) => {
    setReviewTarget(rec)
    setReviewApproving(approving)
    setNote('')
    setReviewOpen(true)
  }

  const submitReview = async () => {
    if (!reviewTarget) return
    try {
      if (reviewApproving) {
        await approveRequest(reviewTarget.id, note)
        message.success(t('approval.approveSuccess'))
      } else {
        await rejectRequest(reviewTarget.id, note)
        message.success(t('approval.rejectSuccess'))
      }
      setReviewOpen(false)
      load()
    } catch (e) {
      message.error(e?.response?.data?.detail || e?.message || 'error')
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', key: 'id', width: 70 },
    {
      title: t('approval.summary'),
      dataIndex: 'summary',
      key: 'summary',
      render: (v) => <Text strong>{v}</Text>,
    },
    { title: t('approval.requester'), dataIndex: 'requester_name', key: 'requester_name' },
    {
      title: t('common.status'),
      dataIndex: 'status',
      key: 'status',
      render: (s) => <Tag color={statusColor[s] || 'default'}>{t(`common.${s}`)}</Tag>,
    },
    { title: t('approval.reviewer'), dataIndex: 'reviewer_name', key: 'reviewer_name', render: (v) => v || '-' },
    {
      title: t('approval.reviewedAt'),
      dataIndex: 'reviewed_at',
      key: 'reviewed_at',
      render: (v) => (v ? formatTime(v) : '-'),
    },
    {
      title: t('common.action') || '操作',
      key: 'action',
      render: (_, rec) =>
        rec.status === 'pending' && isSuperAdmin ? (
          <Space>
            <Button type="primary" size="small" onClick={() => openReview(rec, true)}>
              {t('approval.approve')}
            </Button>
            <Button danger size="small" onClick={() => openReview(rec, false)}>
              {t('approval.reject')}
            </Button>
          </Space>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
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
          {t('approval.title')}
        </Title>
        <Select
          value={filter}
          style={{ width: 160 }}
          onChange={setFilter}
          options={[
            { label: t('approval.filterPending'), value: 'pending' },
            { label: t('approval.filterAll'), value: 'all' },
          ]}
        />
      </div>

      {!isSuperAdmin && (
        <Text type="warning">{t('approval.onlySuperAdmin')}</Text>
      )}

      <Card styles={{ body: { padding: 0 } }} style={{ marginTop: 12 }}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={items}
          loading={loading}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: t('approval.noPending') }}
        />
      </Card>

      <Modal
        title={reviewApproving ? t('approval.approve') : t('approval.reject')}
        open={reviewOpen}
        onOk={submitReview}
        onCancel={() => setReviewOpen(false)}
        okText={reviewApproving ? t('approval.approve') : t('approval.reject')}
        cancelText={t('common.cancel')}
        okButtonProps={{ danger: !reviewApproving }}
      >
        <p>
          <Text type="secondary">{reviewTarget?.summary}</Text>
        </p>
        <Input.TextArea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('approval.note')}
        />
      </Modal>
    </div>
  )
}
