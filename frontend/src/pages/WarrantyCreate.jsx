import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, Form, Button, Typography, message, Space } from 'antd'
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons'
import { getPublicForm, createWarranty } from '../api'
import { useT } from '../i18n'
import WarrantyFormItems from '../components/WarrantyFormItems'

const { Title } = Typography

export default function WarrantyCreate() {
  const navigate = useNavigate()
  const t = useT()
  const [form] = Form.useForm()
  const [fields, setFields] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setLoading(true)
    getPublicForm()
      .then((data) =>
        setFields([...data].sort((a, b) => a.sort_order - b.sort_order))
      )
      .catch(() => message.error(t('wc.formLoadError')))
      .finally(() => setLoading(false))
  }, [t])

  const handleFinish = async (values) => {
    setSubmitting(true)
    try {
      const res = await createWarranty(values)
      message.success(t('wc.success'))
      navigate(`/admin/warranties/${res.id}`)
    } catch (err) {
      const detail = err?.response?.data?.detail
      if (typeof detail === 'string') {
        message.error(detail)
      } else {
        message.error(t('wc.submitFailed'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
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
      </div>

      <Title level={4} style={{ marginBottom: 16 }}>
        {t('wc.title')}
      </Title>

      <Card loading={loading}>
        <Form
          form={form}
          layout="vertical"
          onFinish={handleFinish}
          requiredMark={false}
          style={{ maxWidth: 720 }}
        >
          <WarrantyFormItems fields={fields} />

          <Form.Item style={{ marginTop: 8 }}>
            <Space>
              <Button
                type="primary"
                htmlType="submit"
                icon={<SaveOutlined />}
                loading={submitting}
              >
                {t('wc.submit')}
              </Button>
              <Button onClick={() => navigate('/admin/warranties')}>
                {t('common.cancel')}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>
    </div>
  )
}
