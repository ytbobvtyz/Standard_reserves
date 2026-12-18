import {
  Alert,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Tooltip,
  Typography,
  message,
} from 'antd'
import type { FormListFieldData } from 'antd'
import { MinusCircleOutlined, PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons'
import { type Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '../api/client'
import { referencesApi } from '../api/references'
import { requestsApi } from '../api/requests'
import type {
  ClientListItem,
  ObjectListItem,
  OptimalCalculateData,
  OverlappingRequestRef,
  RequestCreatePayload,
  RequestType,
} from '../api/types'
import { ClientAutocomplete } from '../components/clients/ClientAutocomplete'
import {
  ClientFormModal,
  createClientFromForm,
  type ClientFormValues,
} from '../components/clients/ClientFormModal'
import { OptimalStockModal } from '../components/requests/OptimalStockModal'
import { RequestItemsExcelActions } from '../components/requests/RequestItemsExcelActions'
import { SendNormativeModal } from '../components/requests/OverlappingNormatives'
import { ProductAutocomplete } from '../components/requests/ProductAutocomplete'
import { useAuthStore } from '../stores/auth'
import { hasLogisticsAccess } from '../utils/roles'
import {
  DEFAULT_EXPIRY_HINT,
  EXPIRY_ERROR,
  EXPIRY_TOO_SOON,
  defaultExpiryDate,
  isExpiryTooFar,
  isExpiryTooSoon,
  maxExpiryDate,
  minExpiryDate,
} from '../utils/expiryDate'
import { formatInitiator } from '../utils/format'
import { kgToRequestQuantity } from '../utils/optimalStock'
import { ceilToPallet, formatRequestPallets } from '../utils/pallet'
import {
  calculateRequirement,
  categoryLabel,
  DEFAULT_COEFFICIENTS,
  distanceLabel,
  formatRequirementQty,
  requirementTooltip,
  type CoefficientParams,
} from '../utils/requirement'

export const PALLET_NORM_HINT =
  'В настоящее время запросы на нормативный запас/разовое перемещение принимаются только кратно поддонной норме'

export const MONTHLY_QUANTITY_HINT =
  'Необходимо указать месячную реализацию для вашего клиента. Логистика будет автоматически восполнять норматив до заданного уровня по мере реализации'

interface ItemFormValue {
  product_code?: number
  product_name?: string
  warehouse_code?: number
  quantity_requested?: number
  pallet_qty?: number | null
  weight_kg?: number | null
  unit?: 'шт' | 'т'
  category?: string
}

interface FormValues {
  request_type: RequestType
  client_id: string
  expiry_date?: Dayjs
  comment?: string
  items: ItemFormValue[]
}

const ITEM_GRID =
  'minmax(560px, 3.4fr) minmax(180px, 1.2fr) 200px 80px 90px 110px 120px 150px 28px'
const ITEM_GRID_ONE_TIME =
  'minmax(560px, 3.4fr) minmax(180px, 1.2fr) 110px 80px 90px 28px'

function RequestItemRow({
  field,
  warehouses,
  canRemove,
  isOneTime,
  coeffs,
  palletMultiple,
  onRemove,
}: {
  field: FormListFieldData
  warehouses: ObjectListItem[]
  canRemove: boolean
  isOneTime: boolean
  coeffs: CoefficientParams
  palletMultiple: boolean
  onRemove: () => void
}) {
  const form = Form.useFormInstance<FormValues>()
  const category = Form.useWatch(['items', field.name, 'category'], form)
  const quantity = Form.useWatch(['items', field.name, 'quantity_requested'], form)
  const unit = Form.useWatch(['items', field.name, 'unit'], form) ?? 'т'
  const palletQty = Form.useWatch(['items', field.name, 'pallet_qty'], form) as
    | number
    | null
    | undefined
  const weightKg = Form.useWatch(['items', field.name, 'weight_kg'], form) as
    | number
    | null
    | undefined
  const warehouseCode = Form.useWatch(['items', field.name, 'warehouse_code'], form)
  const warehouse = warehouses.find((item) => item.code === warehouseCode)
  const longDistance = warehouse == null ? undefined : Boolean(warehouse.long_distance)
  const requirement = calculateRequirement(quantity, category, longDistance, coeffs)

  const roundCurrent = (nextUnit?: 'шт' | 'т') => {
    if (!palletMultiple) {
      return
    }
    const current = form.getFieldValue([
      'items',
      field.name,
      'quantity_requested',
    ]) as number | undefined
    if (current == null) {
      return
    }
    const palletQty = form.getFieldValue(['items', field.name, 'pallet_qty']) as
      | number
      | null
      | undefined
    const weightKg = form.getFieldValue(['items', field.name, 'weight_kg']) as
      | number
      | null
      | undefined
    const activeUnit =
      nextUnit ??
      ((form.getFieldValue(['items', field.name, 'unit']) as 'шт' | 'т' | undefined) ??
        'т')
    form.setFieldValue(
      ['items', field.name, 'quantity_requested'],
      ceilToPallet(current, palletQty, activeUnit, weightKg),
    )
  }

  return (
    <>
      <div style={{ display: 'none' }}>
        <Form.Item name={[field.name, 'product_name']}>
          <Input />
        </Form.Item>
        <Form.Item name={[field.name, 'category']}>
          <Input />
        </Form.Item>
        <Form.Item name={[field.name, 'pallet_qty']}>
          <InputNumber />
        </Form.Item>
        <Form.Item name={[field.name, 'weight_kg']}>
          <InputNumber />
        </Form.Item>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isOneTime ? ITEM_GRID_ONE_TIME : ITEM_GRID,
          gap: 8,
          alignItems: 'start',
          marginBottom: 8,
          minWidth: isOneTime ? 1050 : 1510,
        }}
      >
        <Form.Item
          name={[field.name, 'product_code']}
          rules={[{ required: true, message: 'Выберите продукт' }]}
          style={{ marginBottom: 0 }}
        >
        <ProductAutocomplete
          includeAnalogs
          onChange={(_code, product) => {
            form.setFieldValue(['items', field.name, 'product_name'], product?.name)
            form.setFieldValue(['items', field.name, 'category'], product?.category)
            form.setFieldValue(
              ['items', field.name, 'pallet_qty'],
              product?.pallet_qty ?? 1,
            )
            form.setFieldValue(['items', field.name, 'weight_kg'], product?.weight_kg)
            roundCurrent()
          }}
        />
      </Form.Item>
      <Form.Item
        name={[field.name, 'warehouse_code']}
        rules={[{ required: true, message: 'Выберите склад' }]}
        style={{ marginBottom: 0 }}
      >
        <Select
          placeholder="Склад"
          options={warehouses.map((item) => ({
            value: item.code,
            label: `${item.name} (${item.city})`,
          }))}
        />
      </Form.Item>
      <Form.Item
        name={[field.name, 'quantity_requested']}
        rules={[{ required: true, message: 'Укажите количество' }]}
        style={{ marginBottom: 0 }}
      >
        <InputNumber
          min={unit === 'т' ? 0.000001 : 0.01}
          precision={unit === 'т' ? 6 : 2}
          placeholder="Кол-во"
          style={{ width: '100%' }}
          onBlur={() => roundCurrent()}
        />
      </Form.Item>
      <Form.Item name={[field.name, 'unit']} style={{ marginBottom: 0 }}>
        <Select
          options={[
            { value: 'шт', label: 'шт' },
            { value: 'т', label: 'т' },
          ]}
          onChange={(nextUnit) => roundCurrent(nextUnit)}
        />
      </Form.Item>
      <Typography.Text style={{ paddingTop: 5 }}>
        {quantity == null
          ? '—'
          : formatRequestPallets(Number(quantity), palletQty, unit, weightKg)}
      </Typography.Text>
      {!isOneTime ? (
        <>
          <Typography.Text style={{ paddingTop: 5 }}>{categoryLabel(category, coeffs)}</Typography.Text>
          <Typography.Text style={{ paddingTop: 5 }}>
            {warehouseCode == null ? '—' : distanceLabel(Boolean(longDistance), coeffs)}
          </Typography.Text>
          {requirement == null || !unit ? (
            <Typography.Text type="secondary" style={{ paddingTop: 5 }}>
              —
            </Typography.Text>
          ) : (
            <Tooltip title={requirementTooltip(quantity ?? 0, unit, category, Boolean(longDistance), coeffs)}>
              <Typography.Text style={{ paddingTop: 5 }}>
                {formatRequirementQty(requirement)} {unit}
              </Typography.Text>
            </Tooltip>
          )}
        </>
      ) : null}
      {canRemove ? (
        <MinusCircleOutlined style={{ marginTop: 8 }} onClick={onRemove} />
      ) : (
        <span />
      )}
      </div>
    </>
  )
}

export function CreateRequestPage() {
  const [form] = Form.useForm<FormValues>()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [warehouses, setWarehouses] = useState<ObjectListItem[]>([])
  const [coeffs, setCoeffs] = useState<CoefficientParams>(DEFAULT_COEFFICIENTS)
  const [palletMultiple, setPalletMultiple] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [clientModalOpen, setClientModalOpen] = useState(false)
  const [creatingClient, setCreatingClient] = useState(false)
  const [pinnedClient, setPinnedClient] = useState<ClientListItem | null>(null)
  const [optimalOpen, setOptimalOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [sendOverlaps, setSendOverlaps] = useState<OverlappingRequestRef[]>([])
  const [optimalLoading, setOptimalLoading] = useState(false)
  const [optimalResult, setOptimalResult] = useState<OptimalCalculateData | null>(null)
  const requestType = Form.useWatch('request_type', form)
  const watchedItems = Form.useWatch('items', form)
  const isOneTime = requestType === 'one_time'
  const isLogistics = hasLogisticsAccess(user?.role)
  const overwriteLabels = (optimalResult?.items ?? [])
    .filter((row) =>
      watchedItems?.some(
        (item) =>
          Number(item?.product_code) === row.product_code &&
          Number(item?.warehouse_code) === row.warehouse_code,
      ),
    )
    .map((row) => `${row.product_code} ${row.product_name} — ${row.warehouse_name}`)

  useEffect(() => {
    void referencesApi
      .getObjects({ type: 'warehouse', is_active: true, limit: 100 })
      .then(({ data }) => setWarehouses(data.data))
      .catch((error) => {
        message.error(getApiErrorMessage(error, 'Не удалось загрузить склады'))
      })
    void referencesApi
      .getParams()
      .then(({ data }) => {
        setCoeffs({
          category_a: Number(data.data.category_a),
          category_b: Number(data.data.category_b),
          category_c: Number(data.data.category_c),
          remote_warehouse: Number(data.data.remote_warehouse),
        })
        setPalletMultiple(Boolean(data.data.pallet_multiple))
      })
      .catch(() => {
        setCoeffs(DEFAULT_COEFFICIENTS)
        setPalletMultiple(false)
      })
  }, [])

  const buildPayload = (values: FormValues): RequestCreatePayload => ({
    request_type: values.request_type,
    client_id: values.client_id,
    expiry_date:
      values.request_type === 'normative'
        ? values.expiry_date?.format('YYYY-MM-DD')
        : undefined,
    comment: values.comment,
    auto_complete_previous: false,
    items: values.items.map((item) => ({
      product_code: Number(item.product_code),
      warehouse_code: Number(item.warehouse_code),
      quantity_requested: palletMultiple
        ? ceilToPallet(
            Number(item.quantity_requested),
            item.pallet_qty,
            item.unit ?? 'т',
            item.weight_kg,
          )
        : Number(item.quantity_requested),
      unit: item.unit ?? 'т',
    })),
  })

  const openOptimal = async () => {
    const client = form.getFieldValue('client_id') as string | undefined
    if (!client) {
      message.warning('Сначала выберите клиента')
      return
    }
    setOptimalOpen(true)
    setOptimalLoading(true)
    setOptimalResult(null)
    try {
      const { data } = await requestsApi.calculateOptimal({
        client_id: client,
        items: [],
      })
      setOptimalResult(data.data)
    } catch (error) {
      setOptimalOpen(false)
      message.error(getApiErrorMessage(error, 'Не удалось рассчитать запас'))
    } finally {
      setOptimalLoading(false)
    }
  }

  const applyOptimal = () => {
    if (!optimalResult) {
      return
    }
    const current = (form.getFieldValue('items') ?? []) as ItemFormValue[]
    const filled = current.filter(
      (item) => item?.product_code && item?.warehouse_code,
    )
    const partial = current.filter(
      (item) =>
        (item?.product_code || item?.warehouse_code || item?.quantity_requested) &&
        !(item?.product_code && item?.warehouse_code),
    )
    const used = new Set<string>()
    let skippedConversion = false
    const next: ItemFormValue[] = filled.map((item) => {
      const calculated = optimalResult.items.find(
        (row) =>
          row.product_code === Number(item.product_code) &&
          row.warehouse_code === Number(item.warehouse_code),
      )
      if (!calculated) {
        return item
      }
      used.add(`${calculated.product_code}:${calculated.warehouse_code}`)
      const unit = item.unit ?? 'т'
      const converted = kgToRequestQuantity(
        calculated.calculated_quantity,
        unit,
        calculated.weight_kg,
      )
      if (converted == null) {
        skippedConversion = true
        return item
      }
      return {
        ...item,
        product_name: calculated.product_name,
        category: calculated.category,
        pallet_qty: calculated.pallet_qty,
        weight_kg: calculated.weight_kg,
        quantity_requested: palletMultiple
          ? ceilToPallet(converted, calculated.pallet_qty, unit, calculated.weight_kg)
          : converted,
      }
    })
    for (const calculated of optimalResult.items) {
      const key = `${calculated.product_code}:${calculated.warehouse_code}`
      if (used.has(key)) {
        continue
      }
      const unit = 'т' as const
      const converted = kgToRequestQuantity(
        calculated.calculated_quantity,
        unit,
        calculated.weight_kg,
      )
      if (converted == null) {
        skippedConversion = true
        continue
      }
      next.push({
        product_code: calculated.product_code,
        product_name: calculated.product_name,
        warehouse_code: calculated.warehouse_code,
        category: calculated.category,
        pallet_qty: calculated.pallet_qty,
        weight_kg: calculated.weight_kg,
        unit,
        quantity_requested: palletMultiple
          ? ceilToPallet(converted, calculated.pallet_qty, unit, calculated.weight_kg)
          : converted,
      })
    }
    const rows = [...next, ...partial]
    form.setFieldsValue({ items: rows.length > 0 ? rows : [{}] })
    if (skippedConversion) {
      message.warning(
        'Для части позиций нет веса единицы — количество в штуках не заменено',
      )
    }
    setOptimalOpen(false)
  }

  const saveRequest = async (
    values: FormValues,
    send: boolean,
    completePrevious: boolean,
  ) => {
    const { data } = await requestsApi.create(buildPayload(values))
    const requestId = data.data.id
    if (send) {
      await requestsApi.submit(requestId, completePrevious)
      message.success('Запрос отправлен на согласование')
    } else {
      message.success('Черновик сохранен')
    }
    navigate(`/requests/${requestId}`)
  }

  const submit = async (send: boolean) => {
    try {
      const values = await form.validateFields()
      if (send && values.request_type === 'normative' && values.client_id) {
        setSubmitting(true)
        const positions = (values.items ?? []).filter(
          (item) => item?.product_code && item?.warehouse_code,
        )
        const { data } = await requestsApi.overlapping({
          client_id: values.client_id,
          items: positions.map((item) => ({
            product_code: Number(item.product_code),
            warehouse_code: Number(item.warehouse_code),
          })),
        })
        if (data.data.requests.length > 0) {
          setSendOverlaps(data.data.requests)
          setSendOpen(true)
          setSubmitting(false)
          return
        }
      }
      setSubmitting(true)
      await saveRequest(values, send, false)
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return
      }
      message.error(getApiErrorMessage(error, 'Не удалось сохранить запрос'))
    } finally {
      setSubmitting(false)
    }
  }

  const confirmSend = async (completePrevious: boolean) => {
    try {
      const values = await form.validateFields()
      setSubmitting(true)
      await saveRequest(values, true, completePrevious)
      setSendOpen(false)
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return
      }
      message.error(getApiErrorMessage(error, 'Не удалось сохранить запрос'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={3}>Создать запрос</Typography.Title>
      <Card>
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            request_type: isLogistics ? 'one_time' : 'normative',
            expiry_date: defaultExpiryDate(),
            items: [{ unit: 'т' }],
          }}
        >
          <Form.Item
            name="request_type"
            label="Тип запроса"
            rules={[{ required: true, message: 'Выберите тип' }]}
          >
            <Radio.Group disabled={isLogistics}>
              <Radio.Button value="normative">Нормативный</Radio.Button>
              <Radio.Button value="one_time">Разовое перемещение</Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Form.Item label="Клиент" required>
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item
                name="client_id"
                noStyle
                rules={[{ required: true, message: 'Укажите клиента' }]}
              >
                <ClientAutocomplete
                  pinned={pinnedClient}
                  selectGroup={requestType === 'normative'}
                />
              </Form.Item>
              <Button
                onClick={() => setClientModalOpen(true)}
                disabled={!user?.department && !user?.department_id}
              >
                Создать клиента
              </Button>
            </Space.Compact>
          </Form.Item>
          {user ? (
            <Form.Item label="Инициатор">
              <Typography.Text>
                {formatInitiator(user.full_name, user.department)}
              </Typography.Text>
            </Form.Item>
          ) : null}
          {requestType === 'normative' ? (
            <Form.Item
              name="expiry_date"
              label="Срок действия"
              extra={DEFAULT_EXPIRY_HINT}
              rules={[
                { required: true, message: 'Укажите срок действия' },
                {
                  validator: async (_, value: Dayjs | undefined) => {
                    if (isExpiryTooSoon(value)) {
                      return Promise.reject(new Error(EXPIRY_TOO_SOON))
                    }
                    if (isExpiryTooFar(value)) {
                      return Promise.reject(new Error(EXPIRY_ERROR))
                    }
                  },
                },
              ]}
            >
              <DatePicker
                style={{ width: '100%' }}
                disabledDate={(current) =>
                  Boolean(
                    current &&
                      (current.isBefore(minExpiryDate(), 'day') ||
                        current.isAfter(maxExpiryDate(), 'day')),
                  )
                }
              />
            </Form.Item>
          ) : null}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              marginBottom: 8,
            }}
          >
            <Typography.Title level={5} style={{ margin: 0 }}>
              Позиции
            </Typography.Title>
            <Space wrap>
              <RequestItemsExcelActions
                requestType={requestType === 'one_time' ? 'one_time' : 'normative'}
                items={(watchedItems ?? [])
                  .filter((item) => item?.product_code != null)
                  .map((item) => ({
                    product_code: Number(item.product_code),
                    warehouse_code:
                      item.warehouse_code == null ? null : Number(item.warehouse_code),
                    quantity_requested:
                      item.quantity_requested == null
                        ? null
                        : Number(item.quantity_requested),
                    unit: item.unit ?? null,
                  }))}
                onApply={(rows) => {
                  form.setFieldsValue({
                    items: rows.map((row) => ({
                      product_code: row.product_code,
                      product_name: row.product_name,
                      warehouse_code: row.warehouse_code,
                      quantity_requested: row.quantity_requested,
                      unit: row.unit,
                      category: row.category,
                      pallet_qty: row.pallet_qty,
                      weight_kg: row.weight_kg,
                    })),
                  })
                }}
              />
              {!isOneTime ? (
                <Button loading={optimalLoading} onClick={() => void openOptimal()}>
                  🪄 Рассчитать оптимальный запас
                </Button>
              ) : null}
            </Space>
          </div>
          {palletMultiple ? (
            <Alert
              type="info"
              showIcon
              message={PALLET_NORM_HINT}
              style={{ marginBottom: 12 }}
            />
          ) : null}
          <Form.List
            name="items"
            rules={[
              {
                validator: async (_, items: ItemFormValue[]) => {
                  if (!items || items.length < 1) {
                    return Promise.reject(new Error('Добавьте хотя бы одну позицию'))
                  }
                },
              },
            ]}
          >
            {(fields, { add, remove }) => (
              <div style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isOneTime ? ITEM_GRID_ONE_TIME : ITEM_GRID,
                    gap: 8,
                    marginBottom: 8,
                    fontWeight: 600,
                    minWidth: isOneTime ? 1050 : 1510,
                  }}
                >
                  <span>Артикул</span>
                  <span>Склад</span>
                  {isOneTime ? (
                    <span>Кол-во</span>
                  ) : (
                    <span>
                      Количество в месяц{' '}
                      <Tooltip title={MONTHLY_QUANTITY_HINT}>
                        <QuestionCircleOutlined aria-label="Что такое количество в месяц" />
                      </Tooltip>
                    </span>
                  )}
                  <span>Ед</span>
                  <span>Паллет</span>
                  {!isOneTime ? (
                    <>
                      <span>Категория</span>
                      <span>Удалённость</span>
                      <span>Потребность</span>
                    </>
                  ) : null}
                  <span />
                </div>
                {fields.map((field) => (
                  <RequestItemRow
                    key={field.key}
                    field={field}
                    warehouses={warehouses}
                    canRemove={fields.length > 1}
                    isOneTime={isOneTime}
                    coeffs={coeffs}
                    palletMultiple={palletMultiple}
                    onRemove={() => remove(field.name)}
                  />
                ))}
                <Button
                  type="dashed"
                  onClick={() => add({ unit: 'т' })}
                  icon={<PlusOutlined />}
                  style={{ marginBottom: 16 }}
                >
                  Добавить позицию
                </Button>
              </div>
            )}
          </Form.List>
          <Form.Item name="comment" label="Комментарий">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space>
            <Button onClick={() => navigate('/requests/my')}>Отмена</Button>
            <Button loading={submitting} onClick={() => void submit(false)}>
              Сохранить черновик
            </Button>
            <Button
              type="primary"
              loading={submitting}
              onClick={() => void submit(true)}
            >
              Отправить
            </Button>
          </Space>
        </Form>
      </Card>
      <OptimalStockModal
        open={optimalOpen}
        loading={optimalLoading}
        result={optimalResult}
        overwriteLabels={overwriteLabels}
        onCancel={() => setOptimalOpen(false)}
        onApply={applyOptimal}
      />
      <SendNormativeModal
        open={sendOpen}
        requests={sendOverlaps}
        confirmLoading={submitting}
        onCancel={() => setSendOpen(false)}
        onSubmit={(completePrevious) => void confirmSend(completePrevious)}
      />
      <ClientFormModal
        open={clientModalOpen}
        mode="create-request"
        departmentName={user?.department}
        canCreate={Boolean(user?.department || user?.department_id)}
        confirmLoading={creatingClient}
        onCancel={() => setClientModalOpen(false)}
        onSubmit={async (values: ClientFormValues) => {
          setCreatingClient(true)
          try {
            const created = await createClientFromForm(values, 'create-request')
            setPinnedClient(created)
            form.setFieldValue('client_id', created.id)
            setClientModalOpen(false)
            message.success('Клиент создан')
          } catch (error) {
            message.error(
              error instanceof Error ? error.message : 'Не удалось создать клиента',
            )
          } finally {
            setCreatingClient(false)
          }
        }}
      />
    </Space>
  )
}
