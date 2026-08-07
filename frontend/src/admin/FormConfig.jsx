import { useState, useEffect, useCallback } from 'react'
import {
  Row,
  Col,
  Card,
  Table,
  Button,
  Space,
  Tag,
  Switch,
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  Typography,
  message,
  Divider,
  Empty,
  Tooltip,
} from 'antd'
import {
  PlusOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  SaveOutlined,
} from '@ant-design/icons'
import {
  getFormFields,
  createFormField,
  updateFormField,
  createFieldOption,
  updateFieldOption,
} from '../api'

const { Title, Text } = Typography

const FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'textarea', label: 'Textarea' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'single_select', label: 'Single Select' },
  { value: 'multi_select', label: 'Multi Select' },
]

const SELECT_TYPES = ['single_select', 'multi_select']

export default function FormConfig() {
  // Fields state
  const [fields, setFields] = useState([])
  const [loading, setLoading] = useState(false)
  const [selectedFieldId, setSelectedFieldId] = useState(null)

  // Add field modal state
  const [addFieldModalOpen, setAddFieldModalOpen] = useState(false)
  const [addFieldForm] = Form.useForm()

  // Field edit form state
  const [editForm] = Form.useForm()
  const [savingField, setSavingField] = useState(false)

  // Options state
  const [addOptionVisible, setAddOptionVisible] = useState(false)
  const [newOptionValue, setNewOptionValue] = useState('')
  const [newOptionLabel, setNewOptionLabel] = useState('')
  const [optionSaving, setOptionSaving] = useState(false)

  // Sorting state
  const [sortLoading, setSortLoading] = useState(false)

  // Fetch all fields
  const fetchFields = useCallback(() => {
    setLoading(true)
    getFormFields()
      .then((data) => {
        const sorted = [...data].sort((a, b) => a.sort_order - b.sort_order)
        setFields(sorted)
        // Auto-select first field if nothing selected
        if (sorted.length > 0 && !selectedFieldId) {
          setSelectedFieldId(sorted[0].id)
        }
      })
      .catch(() => {
        message.error('Failed to load form fields')
      })
      .finally(() => {
        setLoading(false)
      })
  }, [selectedFieldId])

  useEffect(() => {
    fetchFields()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Get currently selected field object
  const selectedField = fields.find((f) => f.id === selectedFieldId)

  // Update edit form when selected field changes
  useEffect(() => {
    if (selectedField) {
      editForm.setFieldsValue({
        label: selectedField.label,
        field_type: selectedField.field_type,
        required: selectedField.required,
        enabled: selectedField.enabled,
        sort_order: selectedField.sort_order,
        placeholder: selectedField.placeholder,
        help_text: selectedField.help_text,
      })
    }
  }, [selectedField, editForm])

  // -----------------------------------------------------------------------
  // Field CRUD
  // -----------------------------------------------------------------------

  // Handle add field
  const handleAddField = async () => {
    try {
      const values = await addFieldForm.validateFields()
      await createFormField({
        ...values,
        required: values.required || false,
        enabled: values.enabled !== undefined ? values.enabled : true,
        sort_order: values.sort_order || 0,
      })
      message.success('Field created successfully')
      setAddFieldModalOpen(false)
      addFieldForm.resetFields()
      fetchFields()
    } catch (err) {
      if (err?.errorFields) return // validation error
      const detail =
        err?.response?.data?.detail || 'Failed to create field'
      message.error(detail)
    }
  }

  // Handle save field (edit)
  const handleSaveField = async () => {
    try {
      const values = await editForm.validateFields()
      setSavingField(true)
      await updateFormField(selectedFieldId, {
        label: values.label,
        field_type: values.field_type,
        required: values.required,
        enabled: values.enabled,
        sort_order: values.sort_order,
        placeholder: values.placeholder || null,
        help_text: values.help_text || null,
      })
      message.success('Field updated successfully')
      fetchFields()
    } catch (err) {
      if (err?.errorFields) return
      const detail =
        err?.response?.data?.detail || 'Failed to update field'
      message.error(detail)
    } finally {
      setSavingField(false)
    }
  }

  // Handle toggle enabled
  const handleToggleEnabled = async (field, checked) => {
    try {
      await updateFormField(field.id, { enabled: checked })
      message.success(`Field ${checked ? 'enabled' : 'disabled'}`)
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || 'Failed to update field'
      message.error(detail)
    }
  }

  // Handle move field up/down
  const handleMoveField = async (field, direction) => {
    const currentIndex = fields.findIndex((f) => f.id === field.id)
    const targetIndex =
      direction === 'up' ? currentIndex - 1 : currentIndex + 1

    if (targetIndex < 0 || targetIndex >= fields.length) return

    const targetField = fields[targetIndex]
    setSortLoading(true)

    try {
      // Swap sort_order values
      await Promise.all([
        updateFormField(field.id, { sort_order: targetField.sort_order }),
        updateFormField(targetField.id, { sort_order: field.sort_order }),
      ])
      message.success('Order updated')
      fetchFields()
    } catch (err) {
      message.error('Failed to update order')
    } finally {
      setSortLoading(false)
    }
  }

  // -----------------------------------------------------------------------
  // Option CRUD
  // -----------------------------------------------------------------------

  // Handle add option
  const handleAddOption = async () => {
    if (!newOptionValue.trim() || !newOptionLabel.trim()) {
      message.warning('Please fill in both option value and label')
      return
    }
    setOptionSaving(true)
    try {
      await createFieldOption(selectedFieldId, {
        option_value: newOptionValue.trim(),
        option_label: newOptionLabel.trim(),
        enabled: true,
        sort_order: (selectedField?.options?.length || 0) + 1,
      })
      message.success('Option added successfully')
      setNewOptionValue('')
      setNewOptionLabel('')
      setAddOptionVisible(false)
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || 'Failed to add option'
      message.error(detail)
    } finally {
      setOptionSaving(false)
    }
  }

  // Handle update option
  const handleUpdateOption = async (optionId, data) => {
    try {
      await updateFieldOption(optionId, data)
      message.success('Option updated')
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || 'Failed to update option'
      message.error(detail)
    }
  }

  // Handle move option up/down
  const handleMoveOption = async (option, direction) => {
    const options = [...(selectedField?.options || [])].sort(
      (a, b) => a.sort_order - b.sort_order
    )
    const currentIndex = options.findIndex((o) => o.id === option.id)
    const targetIndex =
      direction === 'up' ? currentIndex - 1 : currentIndex + 1

    if (targetIndex < 0 || targetIndex >= options.length) return

    const targetOption = options[targetIndex]

    try {
      await Promise.all([
        updateFieldOption(option.id, { sort_order: targetOption.sort_order }),
        updateFieldOption(targetOption.id, { sort_order: option.sort_order }),
      ])
      message.success('Option order updated')
      fetchFields()
    } catch (err) {
      message.error('Failed to update option order')
    }
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  // Field list columns
  const fieldColumns = [
    {
      title: 'Label',
      dataIndex: 'label',
      key: 'label',
      ellipsis: true,
      render: (text, record) => (
        <Space direction="vertical" size={0}>
          <Text strong={record.id === selectedFieldId}>{text}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {record.field_key}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'field_type',
      key: 'field_type',
      width: 120,
      render: (text) => {
        const ft = FIELD_TYPES.find((t) => t.value === text)
        return <Tag>{ft ? ft.label : text}</Tag>
      },
    },
    {
      title: 'Req',
      dataIndex: 'required',
      key: 'required',
      width: 60,
      render: (val) =>
        val ? <Tag color="red">Yes</Tag> : <Tag>No</Tag>,
    },
    {
      title: 'On',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 60,
      render: (val, record) => (
        <Switch
          size="small"
          checked={val}
          onChange={(checked) => handleToggleEnabled(record, checked)}
        />
      ),
    },
    {
      title: 'Order',
      key: 'order',
      width: 80,
      render: (_, record, index) => (
        <Space size={0}>
          <Tooltip title="Move up">
            <Button
              type="text"
              size="small"
              icon={<ArrowUpOutlined />}
              disabled={index === 0 || sortLoading}
              onClick={() => handleMoveField(record, 'up')}
            />
          </Tooltip>
          <Tooltip title="Move down">
            <Button
              type="text"
              size="small"
              icon={<ArrowDownOutlined />}
              disabled={index === fields.length - 1 || sortLoading}
              onClick={() => handleMoveField(record, 'down')}
            />
          </Tooltip>
        </Space>
      ),
    },
  ]

  // Option table columns
  const optionColumns = [
    {
      title: 'Value',
      dataIndex: 'option_value',
      key: 'option_value',
      width: 150,
    },
    {
      title: 'Label',
      dataIndex: 'option_label',
      key: 'option_label',
      render: (text, record) => (
        <Input
          value={text}
          size="small"
          onChange={(e) => {
            // Update local state for immediate feedback
            setFields((prev) =>
              prev.map((f) => {
                if (f.id !== selectedFieldId) return f
                return {
                  ...f,
                  options: f.options.map((o) =>
                    o.id === record.id
                      ? { ...o, option_label: e.target.value }
                      : o
                  ),
                }
              })
            )
          }}
          onPressEnter={(e) => e.target.blur()}
          onBlur={(e) => {
            handleUpdateOption(record.id, {
              option_label: e.target.value,
            })
          }}
        />
      ),
    },
    {
      title: 'Order',
      dataIndex: 'sort_order',
      key: 'sort_order',
      width: 80,
    },
    {
      title: 'Enabled',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 80,
      render: (val, record) => (
        <Switch
          size="small"
          checked={val}
          onChange={(checked) =>
            handleUpdateOption(record.id, { enabled: checked })
          }
        />
      ),
    },
    {
      title: 'Sort',
      key: 'sort',
      width: 80,
      render: (_, record) => {
        const options = [...(selectedField?.options || [])].sort(
          (a, b) => a.sort_order - b.sort_order
        )
        const index = options.findIndex((o) => o.id === record.id)
        return (
          <Space size={0}>
            <Tooltip title="Move up">
              <Button
                type="text"
                size="small"
                icon={<ArrowUpOutlined />}
                disabled={index === 0}
                onClick={() => handleMoveOption(record, 'up')}
              />
            </Tooltip>
            <Tooltip title="Move down">
              <Button
                type="text"
                size="small"
                icon={<ArrowDownOutlined />}
                disabled={index === options.length - 1}
                onClick={() => handleMoveOption(record, 'down')}
              />
            </Tooltip>
          </Space>
        )
      },
    },
  ]

  // Sorted options for display
  const sortedOptions = selectedField?.options
    ? [...selectedField.options].sort((a, b) => a.sort_order - b.sort_order)
    : []

  return (
    <div>
      <Row
        justify="space-between"
        align="middle"
        style={{ marginBottom: 16 }}
      >
        <Title level={4} style={{ margin: 0 }}>
          Form Configuration
        </Title>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setAddFieldModalOpen(true)}
        >
          Add Field
        </Button>
      </Row>

      <Row gutter={16}>
        {/* Left: Field list */}
        <Col xs={24} lg={10}>
          <Card
            title="Form Fields"
            size="small"
            styles={{ body: { padding: 0 } }}
          >
            <Table
              rowKey="id"
              columns={fieldColumns}
              dataSource={fields}
              loading={loading}
              pagination={false}
              size="small"
              scroll={{ y: 500 }}
              rowClassName={(record) =>
                record.id === selectedFieldId
                  ? 'ant-table-row-selected'
                  : ''
              }
              onRow={(record) => ({
                onClick: () => setSelectedFieldId(record.id),
                style: { cursor: 'pointer' },
              })}
              locale={{
                emptyText: <Empty description="No fields configured" />,
              }}
            />
          </Card>
        </Col>

        {/* Right: Field editor + options */}
        <Col xs={24} lg={14}>
          {selectedField ? (
            <Card
              title={`Edit Field: ${selectedField.label}`}
              size="small"
            >
              <Form
                form={editForm}
                layout="vertical"
                size="small"
              >
                <Row gutter={12}>
                  <Col span={12}>
                    <Form.Item
                      name="label"
                      label="Label"
                      rules={[
                        { required: true, message: 'Label is required' },
                      ]}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      name="field_type"
                      label="Field Type"
                      rules={[
                        { required: true, message: 'Type is required' },
                      ]}
                    >
                      <Select
                        options={FIELD_TYPES}
                        disabled
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item name="required" label="Required">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="enabled" label="Enabled">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item
                      name="sort_order"
                      label="Sort Order"
                      rules={[
                        { required: true, message: 'Sort order is required' },
                      ]}
                    >
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item name="placeholder" label="Placeholder">
                  <Input placeholder="Enter placeholder text" />
                </Form.Item>

                <Form.Item name="help_text" label="Help Text">
                  <Input.TextArea
                    rows={2}
                    placeholder="Enter help text shown below the field"
                  />
                </Form.Item>

                <Form.Item style={{ marginBottom: 0 }}>
                  <Button
                    type="primary"
                    icon={<SaveOutlined />}
                    onClick={handleSaveField}
                    loading={savingField}
                  >
                    Save Changes
                  </Button>
                </Form.Item>
              </Form>

              {/* Options management for select types */}
              {SELECT_TYPES.includes(selectedField.field_type) && (
                <>
                  <Divider>Options Management</Divider>
                  <div style={{ marginBottom: 12 }}>
                    <Button
                      size="small"
                      type="dashed"
                      icon={<PlusOutlined />}
                      onClick={() => setAddOptionVisible(!addOptionVisible)}
                    >
                      Add Option
                    </Button>
                  </div>

                  {/* Inline add option form */}
                  {addOptionVisible && (
                    <Card size="small" style={{ marginBottom: 12 }}>
                      <Row gutter={8}>
                        <Col span={8}>
                          <Input
                            placeholder="Option Value"
                            value={newOptionValue}
                            onChange={(e) =>
                              setNewOptionValue(e.target.value)
                            }
                            size="small"
                          />
                        </Col>
                        <Col span={10}>
                          <Input
                            placeholder="Option Label"
                            value={newOptionLabel}
                            onChange={(e) =>
                              setNewOptionLabel(e.target.value)
                            }
                            size="small"
                          />
                        </Col>
                        <Col span={6}>
                          <Space>
                            <Button
                              size="small"
                              type="primary"
                              onClick={handleAddOption}
                              loading={optionSaving}
                            >
                              Add
                            </Button>
                            <Button
                              size="small"
                              onClick={() => {
                                setAddOptionVisible(false)
                                setNewOptionValue('')
                                setNewOptionLabel('')
                              }}
                            >
                              Cancel
                            </Button>
                          </Space>
                        </Col>
                      </Row>
                    </Card>
                  )}

                  <Table
                    rowKey="id"
                    columns={optionColumns}
                    dataSource={sortedOptions}
                    pagination={false}
                    size="small"
                    scroll={{ y: 300 }}
                    locale={{
                      emptyText: (
                        <Empty description="No options yet" />
                      ),
                    }}
                  />
                </>
              )}

              {/* Info for non-select types */}
              {!SELECT_TYPES.includes(selectedField.field_type) && (
                <>
                  <Divider />
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Options management is only available for select-type fields
                    (single_select, multi_select).
                  </Text>
                </>
              )}
            </Card>
          ) : (
            <Card>
              <Empty description="Select a field from the left to edit" />
            </Card>
          )}
        </Col>
      </Row>

      {/* Add Field Modal */}
      <Modal
        title="Add New Field"
        open={addFieldModalOpen}
        onOk={handleAddField}
        onCancel={() => {
          setAddFieldModalOpen(false)
          addFieldForm.resetFields()
        }}
        okText="Create"
        cancelText="Cancel"
      >
        <Form
          form={addFieldForm}
          layout="vertical"
          initialValues={{
            required: false,
            enabled: true,
            sort_order: 0,
            field_type: 'text',
          }}
        >
          <Form.Item
            name="field_key"
            label="Field Key"
            rules={[
              { required: true, message: 'Field key is required' },
              {
                pattern: /^[a-zA-Z_][a-zA-Z0-9_]*$/,
                message:
                  'Use only letters, numbers, and underscores (must start with letter or underscore)',
              },
            ]}
            extra="Unique identifier, e.g. name, email, product"
          >
            <Input placeholder="e.g. customer_name" />
          </Form.Item>

          <Form.Item
            name="label"
            label="Label"
            rules={[{ required: true, message: 'Label is required' }]}
          >
            <Input placeholder="e.g. Customer Name" />
          </Form.Item>

          <Form.Item
            name="field_type"
            label="Field Type"
            rules={[{ required: true, message: 'Type is required' }]}
          >
            <Select options={FIELD_TYPES} />
          </Form.Item>

          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="required" label="Required" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="enabled" label="Enabled" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="sort_order"
                label="Sort Order"
                rules={[
                  { required: true, message: 'Sort order is required' },
                ]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="placeholder" label="Placeholder">
            <Input placeholder="Enter placeholder text" />
          </Form.Item>

          <Form.Item name="help_text" label="Help Text">
            <Input.TextArea
              rows={2}
              placeholder="Enter help text shown below the field"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
