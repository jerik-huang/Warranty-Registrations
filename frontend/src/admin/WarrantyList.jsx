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
  Typography,
} from 'antd'
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { getWarranties, getFormFields } from '../api'

const { RangePicker } = DatePicker
const { Title } = Typography

export default function WarrantyList() {
  const navigate = useNavigate()

  // Data state
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)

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

  // Fetch filter options from admin form-fields API.
  // Uses the admin endpoint (instead of the public /api/form) so that
  // disabled fields/options are still available for filtering historical
  // records that may reference them.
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

  // Fetch warranty list
  const fetchData = useCallback(() => {
    setLoading(true)
    const params = {
      page,
      page_size: pageSize,
    }
    if (keyword) params.keyword = keyword
    if (platform) params.platform = platform
    if (product) params.product = product
    if (dateRange && dateRange[0]) {
      params.start_date = dateRange[0].format('YYYY-MM-DDT00:00:00')
    }
    if (dateRange && dateRange[1]) {
      params.end_date = dateRange[1].format('YYYY-MM-DDT23:59:59')
    }

    getWarranties(params)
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
  }, [page, pageSize, keyword, platform, product, dateRange])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Handle search
  const handleSearch = (value) => {
    setKeyword(value)
    setPage(1)
  }

  // Handle platform change
  const handlePlatformChange = (value) => {
    setPlatform(value || undefined)
    setPage(1)
  }

  // Handle product change
  const handleProductChange = (value) => {
    setProduct(value || undefined)
    setPage(1)
  }

  // Handle date range change
  const handleDateChange = (dates) => {
    setDateRange(dates)
    setPage(1)
  }

  // Handle reset
  const handleReset = () => {
    setKeywordInput('')
    setKeyword('')
    setPlatform(undefined)
    setProduct(undefined)
    setDateRange(null)
    setPage(1)
  }

  // Table columns
  const columns = [
    {
      title: 'Submitted At',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 180,
      render: (text) => (text ? dayjs(text).format('YYYY-MM-DD HH:mm:ss') : '-'),
      sorter: true,
    },
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      width: 120,
      ellipsis: true,
    },
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      width: 200,
      ellipsis: true,
    },
    {
      title: 'Phone',
      dataIndex: 'phone',
      key: 'phone',
      width: 140,
    },
    {
      title: 'Platform',
      dataIndex: 'platform_value',
      key: 'platform_value',
      width: 120,
    },
    {
      title: 'Product',
      dataIndex: 'product_value',
      key: 'product_value',
      width: 120,
    },
    {
      title: 'SN Code',
      dataIndex: 'sn_code',
      key: 'sn_code',
      width: 160,
    },
  ]

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>
        Warranty Registrations
      </Title>

      {/* Filters */}
      <Card style={{ marginBottom: 16 }} styles={{ body: { padding: '16px 24px' } }}>
        <Row gutter={[16, 12]}>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Input.Search
              placeholder="Search name, email, phone, SN..."
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onSearch={handleSearch}
              allowClear
              enterButton={<SearchOutlined />}
            />
          </Col>
          <Col xs={24} sm={12} md={6} lg={4}>
            <Select
              placeholder="Filter by Platform"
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
              placeholder="Filter by Product"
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
              Reset
            </Button>
          </Col>
        </Row>
      </Card>

      {/* Table */}
      <Card styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 1000 }}
          pagination={{
            current: page,
            pageSize: pageSize,
            total: total,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `Total ${total} records`,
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
