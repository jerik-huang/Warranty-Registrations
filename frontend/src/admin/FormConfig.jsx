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
import { useT } from '../i18n'

const { Title, Text } = Typography

const SELECT_TYPES = ['single_select', 'multi_select', 'search_select']

export default function FormConfig() {
  const t = useT()
  // Field type dropdown options (labels are language-aware).
  const FIELD_TYPES = [
    { value: 'text', label: t('fc.type.text') },
    { value: 'textarea', label: t('fc.type.textarea') },
    { value: 'email', label: t('fc.type.email') },
    { value: 'phone', label: t('fc.type.phone') },
    { value: 'single_select', label: t('fc.type.single') },
    { value: 'multi_select', label: t('fc.type.multi') },
    { value: 'search_select', label: t('fc.type.search') },
  ]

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
        if (sorted.length > 0 && !selectedFieldId) {
          setSelectedFieldId(sorted[0].id)
        }
      })
      .catch(() => {
        message.error(t('fc.failedLoad'))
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
      message.success(t('fc.created'))
      setAddFieldModalOpen(false)
      addFieldForm.resetFields()
      fetchFields()
    } catch (err) {
      if (err?.errorFields) return // validation error
      const detail =
        err?.response?.data?.detail || t('fc.failedCreate')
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
      message.success(t('fc.updated'))
      fetchFields()
    } catch (err) {
      if (err?.errorFields) return
      const detail =
        err?.response?.data?.detail || t('fc.failedUpdate')
      message.error(detail)
    } finally {
      setSavingField(false)
    }
  }

  // Handle toggle enabled
  const handleToggleEnabled = async (field, checked) => {
    try {
      await updateFormField(field.id, { enabled: checked })
      message.success(
        t('fc.enabledMsg', { state: checked ? t('fc.enabledState') : t('fc.disabledState') })
      )
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || t('fc.failedUpdate')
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
      await Promise.all([
        updateFormField(field.id, { sort_order: targetField.sort_order }),
        updateFormField(targetField.id, { sort_order: field.sort_order }),
      ])
      message.success(t('fc.orderUpdated'))
      fetchFields()
    } catch (err) {
      message.error(t('fc.failedOrder'))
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
      message.warning(t('fc.fillBoth'))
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
      message.success(t('fc.optionAdded'))
      setNewOptionValue('')
      setNewOptionLabel('')
      setAddOptionVisible(false)
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || t('fc.failedOption')
      message.error(detail)
    } finally {
      setOptionSaving(false)
    }
  }

  // Handle update option
  const handleUpdateOption = async (optionId, data) => {
    try {
      await updateFieldOption(optionId, data)
      message.success(t('fc.optionUpdated'))
      fetchFields()
    } catch (err) {
      const detail =
        err?.response?.data?.detail || t('fc.failedOption')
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
      message.success(t('fc.optionOrderUpdated'))
      fetchFields()
    } catch (err) {
      message.error(t('fc.failedOrder'))
    }
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  // Field list columns
  const fieldColumns = [
    {
      title: t('fc.label'),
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
      title: t('fc.type'),
      dataIndex: 'field_type',
      key: 'field_type',
      width: 120,
      render: (text) => {
        const ft = FIELD_TYPES.find((tp) => tp.value === text)
        return <Tag>{ft ? ft.label : text}</Tag>
      },
    },
    {
      title: t('fc.req'),
      dataIndex: 'required',
      key: 'required',
      width: 60,
      render: (val) =>
        val ? <Tag color="red">{t('common.yes')}</Tag> : <Tag>{t('common.no')}</Tag>,
    },
    {
      title: t('fc.on'),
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
      title: t('fc.order'),
      key: 'order',
      width: 80,
      render: (_, record, index) => (
        <Space size={0}>
          <Tooltip title={t('fc.moveUp')}>
            <Button
              type="text"
              size="small"
              icon={<ArrowUpOutlined />}
              disabled={index === 0 || sortLoading}
              onClick={() => handleMoveField(record, 'up')}
            />
          </Tooltip>
          <Tooltip title={t('fc.moveDown')}>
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
      title: t('fc.optionValue'),
      dataIndex: 'option_value',
      key: 'option_value',
      width: 150,
    },
    {
      title: t('fc.optionLabel'),
      dataIndex: 'option_label',
      key: 'option_label',
      render: (text, record) => (
        <Input
          value={text}
          size="small"
          onChange={(e) => {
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
      title: t('fc.optionOrder'),
      dataIndex: 'sort_order',
      key: 'sort_order',
      width: 80,
    },
    {
      title: t('fc.optionEnabled'),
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
      title: t('fc.optionSort'),
      key: 'sort',
      width: 80,
      render: (_, record) => {
        const options = [...(selectedField?.options || [])].sort(
          (a, b) => a.sort_order - b.sort_order
        )
        const index = options.findIndex((o) => o.id === record.id)
        return (
          <Space size={0}>
            <Tooltip title={t('fc.moveUp')}>
              <Button
                type="text"
                size="small"
                icon={<ArrowUpOutlined />}
                disabled={index === 0}
                onClick={() => handleMoveOption(record, 'up')}
              />
            </Tooltip>
            <Tooltip title={t('fc.moveDown')}>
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
          {t('fc.title')}
        </Title>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setAddFieldModalOpen(true)}
        >
          {t('fc.addField')}
        </Button>
      </Row>

      <Row gutter={16}>
        {/* Left: Field list */}
        <Col xs={24} lg={10}>
          <Card
            title={t('fc.formFields')}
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
                emptyText: <Empty description={t('fc.noFields')} />,
              }}
            />
          </Card>
        </Col>

        {/* Right: Field editor + options */}
        <Col xs={24} lg={14}>
          {selectedField ? (
            <Card
              title={`${t('fc.editField')}: ${selectedField.label}`}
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
                      label={t('fc.label')}
                      rules={[
                        { required: true, message: t('fc.labelReq') },
                      ]}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      name="field_type"
                      label={t('fc.type')}
                      rules={[
                        { required: true, message: t('fc.typeReq') },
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
                    <Form.Item name="required" label={t('fc.req')}>
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="enabled" label={t('fc.on')}>
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item
                      name="sort_order"
                      label={t('fc.order')}
                      rules={[
                        { required: true, message: t('fc.sortReq') },
                      ]}
                    >
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item name="placeholder" label={t('fc.placeholder')}>
                  <Input placeholder={t('fc.placeholder')} />
                </Form.Item>

                <Form.Item name="help_text" label={t('fc.helpText')}>
                  <Input.TextArea
                    rows={2}
                    placeholder={t('fc.helpText')}
                  />
                </Form.Item>

                <Form.Item style={{ marginBottom: 0 }}>
                  <Button
                    type="primary"
                    icon={<SaveOutlined />}
                    onClick={handleSaveField}
                    loading={savingField}
                  >
                    {t('fc.saveChanges')}
                  </Button>
                </Form.Item>
              </Form>

              {/* Options management for select types */}
              {SELECT_TYPES.includes(selectedField.field_type) && (
                <>
                  <Divider>{t('fc.optionsManagement')}</Divider>
                  <div style={{ marginBottom: 12 }}>
                    <Button
                      size="small"
                      type="dashed"
                      icon={<PlusOutlined />}
                      onClick={() => setAddOptionVisible(!addOptionVisible)}
                    >
                      {t('fc.addOption')}
                    </Button>
                  </div>

                  {/* Inline add option form */}
                  {addOptionVisible && (
                    <Card size="small" style={{ marginBottom: 12 }}>
                      <Row gutter={8}>
                        <Col span={8}>
                          <Input
                            placeholder={t('fc.optionValue')}
                            value={newOptionValue}
                            onChange={(e) =>
                              setNewOptionValue(e.target.value)
                            }
                            size="small"
                          />
                        </Col>
                        <Col span={10}>
                          <Input
                            placeholder={t('fc.optionLabel')}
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
                              {t('common.add')}
                            </Button>
                            <Button
                              size="small"
                              onClick={() => {
                                setAddOptionVisible(false)
                                setNewOptionValue('')
                                setNewOptionLabel('')
                              }}
                            >
                              {t('common.cancel')}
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
                        <Empty description={t('fc.noOptions')} />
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
                    {t('fc.selectOnlyNote')}
                  </Text>
                </>
              )}
            </Card>
          ) : (
            <Card>
              <Empty description={t('fc.noFields')} />
            </Card>
          )}
        </Col>
      </Row>

      {/* Add Field Modal */}
      <Modal
        title={t('fc.addField')}
        open={addFieldModalOpen}
        onOk={handleAddField}
        onCancel={() => {
          setAddFieldModalOpen(false)
          addFieldForm.resetFields()
        }}
        okText={t('common.create')}
        cancelText={t('common.cancel')}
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
            label={t('fc.fieldKey')}
            rules={[
              { required: true, message: t('fc.fieldKeyReq') },
              {
                pattern: /^[a-zA-Z_][a-zA-Z0-9_]*$/,
                message: t('fc.fieldKeyPattern'),
              },
            ]}
            extra={t('fc.fieldKeyExtra')}
          >
            <Input placeholder="e.g. customer_name" />
          </Form.Item>

          <Form.Item
            name="label"
            label={t('fc.label')}
            rules={[{ required: true, message: t('fc.labelReq') }]}
          >
            <Input placeholder="e.g. Customer Name" />
          </Form.Item>

          <Form.Item
            name="field_type"
            label={t('fc.type')}
            rules={[{ required: true, message: t('fc.typeReq') }]}
          >
            <Select options={FIELD_TYPES} />
          </Form.Item>

          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="required" label={t('fc.req')} valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="enabled" label={t('fc.on')} valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="sort_order"
                label={t('fc.order')}
                rules={[
                  { required: true, message: t('fc.sortReq') },
                ]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="placeholder" label={t('fc.placeholder')}>
            <Input placeholder={t('fc.placeholder')} />
          </Form.Item>

          <Form.Item name="help_text" label={t('fc.helpText')}>
            <Input.TextArea
              rows={2}
              placeholder={t('fc.helpText')}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
