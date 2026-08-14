import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Table,
  Card,
  Input,
  Select,
  DatePicker,
  Button,
  Row,
  Col,
  Space,
  Typography,
  message,
  Popconfirm,
} from 'antd'
import { SearchOutlined, ReloadOutlined, DownloadOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { getWarranties, getFormFields, exportWarranties, deleteWarranty } from '../api'
import { useFormatTime } from '../utils/time'
import { useAuthStore } from '../store/auth'
import { useT } from '../i18n'

const { RangePicker } = DatePicker
const { Title } = Typography

export default function WarrantyList() {
  const navigate = useNavigate()
  const t = useT()
  const hasPerm = useAuthStore((state) => state.hasPerm)
  const canExport = hasPerm('warranty:export')
  const canWrite = hasPerm('warranty:write')
  const canDelete = hasPerm('warranty:delete')
  const formatTime = useFormatTime()

  // Data state
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)

  // Filter state
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [platform, setPlatform] = useState(undefined)
  const [product, setProduct] = useState(undefined)
  const [dateRange, setDateRange] = useState(null)

  // Filter options (from form config)
  const [platformOptions, setPlatformOptions] = useState([])
  const [productOptions, setProductOptions] = useState([])

  useEffect(() => {
    getFormFields()
      .then((fields) => {
        const platformField = fields.find((f) => f.field_key === 'platform')
        const productField = fields.find((f) => f.field_key === 'product')
        if (platformField) {
          setPlatformOptions(platformField.options || [])
        }
        if (productField) {
          setProductOptions(productField.options || [])
        }
      })
      .catch(() => {
        // Silently fail; filters just won't have dropdown options
      })
  }, [])

  // Build the active filter params (shared by list fetch and export).
  const buildParams = useCallback(() => {
    const params = {}
    if (keyword) params.keyword = keyword
    if (platform) params.platform = platform
    if (product) params.product = product
    if (dateRange && dateRange[0]) {
      params.start_date = dateRange[0].format('YYYY-MM-DDT00:00:00')
    }
    if (dateRange && dateRange[1]) {
      params.end_date = dateRange[1].format('YYYY-MM-DDT23:59:59')
    }
    return params
  }, [keyword, platform, product, dateRange])

  // Fetch warranty list
  const fetchData = useCallback(() => {
    setLoading(true)
    getWarranties({ page, page_size: pageSize, ...buildParams() })
      .then((res) => {
        setData(res.items || [])
        setTotal(res.total || 0)
      })
      .catch(() => {
        setData([])
        setTotal(0)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [page, pageSize, buildParams])

  // Handle export (CSV / XLSX)
  const handleExport = (format) => {
    if (!canExport) return
    setExportLoading(true)
    exportWarranties(buildParams(), format)
      .then(() => {
        message.success(t('wl.exportSuccess', { fmt: format.toUpperCase() }))
      })
      .catch(() => {
        message.error(t('wl.exportFailed'))
      })
      .finally(() => {
        setExportLoading(false)
      })
  }

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Handle search
  const handleSearch = (value) => {
    setKeyword(value)
    setPage(1)
  }

  const handlePlatformChange = (value) => {
    setPlatform(value || undefined)
    setPage(1)
  }

  const handleProductChange = (value) => {
    setProduct(value || undefined)
    setPage(1)
  }

  const handleDateChange = (dates) => {
    setDateRange(dates)
    setPage(1)
  }

  const handleReset = () => {
    setKeywordInput('')
    setKeyword('')
    setPlatform(undefined)
    setProduct(undefined)
    setDateRange(null)
    setPage(1)
  }

  const handleDelete = async (id) => {
    try {
      await deleteWarranty(id)
      message.success(t('wl.deleted'))
      fetchData()
    } catch (err) {
      const detail = err?.response?.data?.detail
      message.error(typeof detail === 'string' ? detail : t('wl.noPermission'))
    }
  }

  // Table columns
  const columns = [
    {
      title: t('wl.col.submittedAt'),
      dataIndex: 'created_at',
      key: 'created_at',
      width: 260,
      render: (text) => formatTime(text),
      sorter: true,
    },
    {
      title: t('wl.col.name'),
      dataIndex: 'name',
      key: 'name',
      width: 120,
      ellipsis: true,
    },
    {
      title: t('wl.col.email'),
      dataIndex: 'email',
      key: 'email',
      width: 200,
      ellipsis: true,
    },
    {
      title: t('wl.col.phone'),
      dataIndex: 'phone',
      key: 'phone',
      width: 140,
    },
    {
      title: t('wl.col.platform'),
      dataIndex: 'platform_value',
      key: 'platform_value',
      width: 120,
    },
    {
      title: t('wl.col.product'),
      dataIndex: 'product_value',
      key: 'product_value',
      width: 120,
    },
    {
      title: t('wl.col.sn'),
      dataIndex: 'sn_code',
      key: 'sn_code',
      width: 160,
    },
    (canWrite || canDelete) && {
      title: t('wl.col.actions'),
      key: 'actions',
      width: 150,
      fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          {canWrite && (
            <Button
              type="link"
              size="small"
              onClick={() => navigate(`/admin/warranties/${record.id}`)}
            >
              {t('common.edit')}
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title={t('wl.deleteConfirm')}
              okText={t('common.delete')}
              cancelText={t('common.cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDelete(record.id)}
            >
              <Button type="link" size="small" danger>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ].filter(Boolean)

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
        <Title level={4} style={{ margin: 0 }}>
          {t('wl.title')}
        </Title>
        {canWrite && (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate('/admin/warranties/new')}
          >
            {t('wl.newRegistration')}
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card style={{ marginBottom: 16 }} styles={{ body: { padding: '16px 24px' } }}>
        <Row gutter={[16, 12]}>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Input.Search
              placeholder={t('wl.searchPlaceholder')}
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onSearch={handleSearch}
              allowClear
              enterButton={<SearchOutlined />}
            />
          </Col>
          <Col xs={24} sm={12} md={6} lg={4}>
            <Select
              placeholder={t('wl.filterPlatform')}
              value={platform}
              onChange={handlePlatformChange}
              allowClear
              style={{ width: '100%' }}
              options={platformOptions.map((opt) => ({
                value: opt.option_value,
                label: opt.option_label,
              }))}
            />
          </Col>
          <Col xs={24} sm={12} md={6} lg={4}>
            <Select
              placeholder={t('wl.filterProduct')}
              value={product}
              onChange={handleProductChange}
              allowClear
              style={{ width: '100%' }}
              options={productOptions.map((opt) => ({
                value: opt.option_value,
                label: opt.option_label,
              }))}
            />
          </Col>
          <Col xs={24} sm={12} md={8} lg={6}>
            <RangePicker
              style={{ width: '100%' }}
              value={dateRange}
              onChange={handleDateChange}
            />
          </Col>
          <Col xs={24} sm={12} md={4} lg={4}>
            <Button
              icon={<ReloadOutlined />}
              onClick={handleReset}
              block
            >
              {t('common.reset')}
            </Button>
          </Col>
          {canExport && (
            <Col xs={24} sm={24} md={8} lg={6}>
              <Space wrap>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() => handleExport('csv')}
                  loading={exportLoading}
                >
                  {t('wl.exportCsv')}
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() => handleExport('xlsx')}
                  loading={exportLoading}
                >
                  {t('wl.exportExcel')}
                </Button>
              </Space>
            </Col>
          )}
        </Row>
      </Card>

      {/* Table */}
      <Card styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 1100 }}
          pagination={{
            current: page,
            pageSize: pageSize,
            total: total,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => t('common.total', { n: total }),
            onChange: (p, ps) => {
              setPage(p)
              setPageSize(ps)
            },
          }}
          onRow={(record) => ({
            onClick: () => navigate(`/admin/warranties/${record.id}`),
            style: { cursor: 'pointer' },
          })}
        />
      </Card>
    </div>
  )
}
