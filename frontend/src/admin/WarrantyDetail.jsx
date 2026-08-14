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
  Modal,
  Popconfirm,
  Space,
  Form,
} from 'antd'
import { ArrowLeftOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons'
import { getWarrantyDetail, updateWarranty, deleteWarranty, getPublicForm } from '../api'
import { useFormatTime } from '../utils/time'
import { useAuthStore } from '../store/auth'
import { useT } from '../i18n'
import WarrantyFormItems from '../components/WarrantyFormItems'

const { Title } = Typography

// Dedicated columns whose values are also mirrored in answers_json.
const KNOWN_KEYS = ['name', 'email', 'phone', 'platform', 'product', 'sn_code']
const KEY_TO_COL = {
  name: 'name',
  email: 'email',
  phone: 'phone',
  platform: 'platform_value',
  product: 'product_value',
  sn_code: 'sn_code',
}

export default function WarrantyDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const t = useT()
  const formatTime = useFormatTime()
  const hasPerm = useAuthStore((state) => state.hasPerm)
  const canWrite = hasPerm('warranty:write')
  const canDelete = hasPerm('warranty:delete')

  const [form] = Form.useForm()
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [editOpen, setEditOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editFields, setEditFields] = useState([])
  const [configFields, setConfigFields] = useState([])

  // Load the form schema so the edit modal can render the same controls
  // (Select dropdowns, validation) as the create page.
  useEffect(() => {
    getPublicForm()
      .then((data) =>
        setConfigFields([...data].sort((a, b) => a.sort_order - b.sort_order))
      )
      .catch(() => {})
  }, [])

  const load = () => {
    setLoading(true)
    getWarrantyDetail(id)
      .then((data) => setDetail(data))
      .catch(() => message.error(t('wd.loadFailed')))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          {t('common.backToList')}
        </Button>
        <Empty description={t('wd.notFound')} />
      </div>
    )
  }

  const answers = Array.isArray(detail.answers_json)
    ? detail.answers_json
    : []

  const openEdit = () => {
    const cfgByKey = Object.fromEntries(
      configFields.map((f) => [f.field_key, f])
    )
    const merged = []
    const init = {}
    const seen = new Set()

    answers.forEach((a) => {
      const cfg = cfgByKey[a.key]
      if (cfg) {
        merged.push(cfg)
        let v = a.value
        if (cfg.field_type === 'multi_select' && typeof v === 'string') {
          v = v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        }
        init[cfg.field_key] = v
        seen.add(cfg.field_key)
      } else {
        // Unknown / custom answer – keep editable as a text field.
        merged.push({
          field_key: a.key,
          label: a.label || a.key,
          field_type: 'text',
          required: false,
        })
        init[a.key] = a.value
      }
    })

    // Include configured fields that have no current value yet.
    configFields.forEach((f) => {
      if (!seen.has(f.field_key)) merged.push(f)
    })

    setEditFields(merged)
    form.setFieldsValue(init)
    setEditOpen(true)
  }

  const buildDisplayValue = (field, value) => {
    if (field.field_type === 'single_select') {
      const opt = (field.options || []).find(
        (o) => String(o.option_value) === String(value)
      )
      return opt ? opt.option_label : String(value ?? '')
    }
    if (field.field_type === 'multi_select') {
      const arr = Array.isArray(value) ? value : []
      return arr
        .map((x) => {
          const opt = (field.options || []).find(
            (o) => String(o.option_value) === String(x)
          )
          return opt ? opt.option_label : String(x)
        })
        .join(', ')
    }
    return value == null ? '' : String(value)
  }

  const handleSave = async () => {
    let vals
    try {
      vals = await form.validateFields()
    } catch {
      return
    }

    setSaving(true)
    try {
      const newAnswers = editFields.map((f) => {
        const v = vals[f.field_key]
        return {
          key: f.field_key,
          label: f.label,
          value: v ?? '',
          displayValue: buildDisplayValue(f, v),
        }
      })

      const body = { answers_json: newAnswers }
      // Mirror known keys into the dedicated columns.
      for (const k of KNOWN_KEYS) {
        if (k in vals && vals[k] !== undefined) {
          body[KEY_TO_COL[k]] = vals[k]
        }
      }

      await updateWarranty(id, body)
      message.success(t('wd.updated'))
      setEditOpen(false)
      load()
    } catch (err) {
      const detailErr = err?.response?.data?.detail
      message.error(typeof detailErr === 'string' ? detailErr : t('common.failed'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      await deleteWarranty(id)
      message.success(t('wd.deleted'))
      navigate('/admin/warranties')
    } catch (err) {
      const detailErr = err?.response?.data?.detail
      message.error(typeof detailErr === 'string' ? detailErr : t('common.failed'))
    }
  }

  const answerColumns = [
    {
      title: t('wd.col.field'),
      dataIndex: 'label',
      key: 'label',
      width: 200,
    },
    {
      title: t('wd.col.value'),
      dataIndex: 'displayValue',
      key: 'displayValue',
      render: (text, record) => {
        if (text !== null && text !== undefined && text !== '') return text
        if (Array.isArray(record.value)) {
          return record.value.join(', ')
        }
        return record.value != null ? String(record.value) : '-'
      },
    },
  ]

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <Button
          type="link"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/admin/warranties')}
          style={{ paddingLeft: 0 }}
        >
          {t('common.backToList')}
        </Button>
        <Space>
          {canWrite && (
            <Button type="primary" icon={<EditOutlined />} onClick={openEdit}>
              {t('wd.edit')}
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title={t('wd.deleteConfirm')}
              okText={t('common.delete')}
              cancelText={t('common.cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={handleDelete}
            >
              <Button danger icon={<DeleteOutlined />}>
                {t('wd.delete')}
              </Button>
            </Popconfirm>
          )}
        </Space>
      </div>

      <Title level={4} style={{ marginBottom: 24 }}>
        {t('wd.title')} #{detail.id}
      </Title>

      <Card title={t('wd.basicInfo')} style={{ marginBottom: 16 }}>
        <Descriptions bordered column={{ xs: 1, sm: 2 }} size="middle">
          <Descriptions.Item label={t('wd.id')}>{detail.id}</Descriptions.Item>
          <Descriptions.Item label={t('wd.submittedAt')}>
            {formatTime(detail.created_at)}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.name')}>
            {detail.name || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.email')}>
            {detail.email || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.phone')}>
            {detail.phone || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.sn')}>
            {detail.sn_code || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.platform')}>
            {detail.platform_value || '-'}
          </Descriptions.Item>
          <Descriptions.Item label={t('wd.product')}>
            {detail.product_value || '-'}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card title={t('wd.allFields')}>
        <Table
          rowKey={(record, index) => `${record.key}-${index}`}
          columns={answerColumns}
          dataSource={answers}
          pagination={false}
          size="middle"
          locale={{
            emptyText: <Empty description={t('wd.noAdditional')} />,
          }}
        />
      </Card>

      {/* Edit modal */}
      <Modal
        title={t('wd.editModalTitle')}
        open={editOpen}
        onOk={handleSave}
        confirmLoading={saving}
        okText={t('wd.saveChanges')}
        cancelText={t('common.cancel')}
        onCancel={() => setEditOpen(false)}
        width={560}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: 8 }}
        >
          <WarrantyFormItems fields={editFields} />
        </Form>
      </Modal>
    </div>
  )
}
