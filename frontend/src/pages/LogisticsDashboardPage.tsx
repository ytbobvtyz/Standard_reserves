import {
  Alert,
  Button,
  Checkbox,
  Collapse,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import { DownloadOutlined, SendOutlined, UploadOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '../api/client'
import { logisticsApi } from '../api/logistics'
import { referencesApi } from '../api/references'
import { ClientAutocomplete } from '../components/clients/ClientAutocomplete'
import type {
  BalanceSyncInfo,
  DeficitItem,
  FilterMode,
  GeneratedOrder,
  ObjectListItem,
  Unit,
  WarehouseDeficit,
} from '../api/types'
import { BalanceUploadModal } from '../components/logistics/BalanceUploadModal'
import { DeficitIndicator } from '../components/logistics/DeficitIndicator'
import { FilterToggle } from '../components/logistics/FilterToggle'
import { OrderPreviewModal } from '../components/logistics/OrderPreviewModal'
import { UnitToggle } from '../components/logistics/UnitToggle'
import { useAuthStore } from '../stores/auth'
import { hasLogisticsAccess } from '../utils/roles'
import { downloadBlob, filenameFromContentDisposition } from '../utils/download'
import { formatShortName } from '../utils/format'
import { categoryFactor, formatFactor, type CoefficientParams } from '../utils/requirement'
import { todayStamp } from '../utils/b2b'
import { collectedHintText, collectionTone, movementHintText, noReadyHintText, productionTone, readyHintText, shipmentTone } from '../utils/movementHint'

function formatQty(value: number, unit: Unit): string {
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: unit === 'т' ? 6 : 2,
  }).format(value)
}

function QuantityCell({ value, unit }: { value: number; unit: Unit }) {
  return (
    <span style={value < 0 ? { color: '#cf1322', fontWeight: 600 } : undefined}>
      {formatQty(value, unit)}
    </span>
  )
}

type QuantityColumn =
  | 'normative_quantity'
  | 'requirement'
  | 'available'
  | 'no_ready'
  | 'ready'
  | 'collected'
  | 'on_way'
  | 'plan'
  | 'deficit'

type SortOrder = 'ascend' | 'descend'

interface WarehouseSort {
  column: QuantityColumn
  order: SortOrder
}

const MAIN_SORT_COLUMNS = new Set<QuantityColumn>([
  'normative_quantity',
  'requirement',
  'deficit',
])

function isQuantityColumn(value: string): value is QuantityColumn {
  return (
    value === 'normative_quantity' ||
    value === 'requirement' ||
    value === 'available' ||
    value === 'no_ready' ||
    value === 'ready' ||
    value === 'collected' ||
    value === 'on_way' ||
    value === 'plan' ||
    value === 'deficit'
  )
}

function groupSortValue(members: DeficitItem[], column: QuantityColumn): number {
  if (MAIN_SORT_COLUMNS.has(column)) {
    const main = members.find(isGroupMain) ?? members[0]
    return main?.[column] ?? 0
  }
  return members.reduce((total, item) => total + (item[column] ?? 0), 0)
}

function sortGroups(
  groups: DeficitItem[][],
  sort: WarehouseSort,
): DeficitItem[][] {
  const direction = sort.order === 'ascend' ? 1 : -1
  return [...groups].sort((left, right) => {
    const delta = groupSortValue(left, sort.column) - groupSortValue(right, sort.column)
    if (delta !== 0) {
      return delta * direction
    }
    return (left[0]?.group_index ?? 0) - (right[0]?.group_index ?? 0)
  })
}

function movementClass(edge: 'start' | 'middle' | 'end'): string {
  const names = ['logistics-movement-cell']
  if (edge === 'start') {
    names.push('logistics-movement-start')
  }
  if (edge === 'end') {
    names.push('logistics-movement-end')
  }
  return names.join(' ')
}

function movementColumn(
  title: string,
  dataIndex: 'no_ready' | 'ready' | 'collected' | 'on_way',
  unit: Unit,
  edge: 'start' | 'middle' | 'end',
  sort: WarehouseSort | undefined,
): ColumnsType<DeficitItem>[number] {
  const edgeClass = movementClass(edge)
  const width = {
    no_ready: '7.75%',
    ready: '7.75%',
    collected: '6.03%',
    on_way: '4.63%',
  }[dataIndex]
  return {
    title,
    key: dataIndex,
    dataIndex,
    width,
    className: edgeClass,
    onHeaderCell: () => ({
      className: `${edgeClass} logistics-movement-header`,
    }),
    onCell: () => ({ className: edgeClass }),
    sorter: () => 0,
    sortOrder: sort?.column === dataIndex ? sort.order : null,
    render: (value: number | null | undefined, record) => {
      const amount = value ?? 0
      const lines = (record.movements ?? []).filter((line) => line.stage === dataIndex)
      const tone =
        dataIndex === 'no_ready'
          ? productionTone(amount, lines)
          : dataIndex === 'ready'
            ? shipmentTone(amount, lines)
            : dataIndex === 'collected'
              ? collectionTone(amount, lines)
              : null
      const cell = tone ? (
        <Tag color={tone}>{formatQty(amount, unit)}</Tag>
      ) : (
        <QuantityCell value={amount} unit={unit} />
      )
      if (dataIndex === 'on_way' || lines.length === 0) {
        return cell
      }
      const hint =
        dataIndex === 'no_ready'
          ? noReadyHintText(lines)
          : dataIndex === 'ready'
            ? readyHintText(lines)
            : dataIndex === 'collected'
              ? collectedHintText(lines)
              : movementHintText(lines, unit, record.weight_kg ?? 0)
      return (
        <Tooltip title={<span style={{ whiteSpace: 'pre-line' }}>{hint}</span>}>
          {cell}
        </Tooltip>
      )
    },
  }
}

function StickyTableFrame({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) {
      return
    }
    const apply = () => {
      const row = root.querySelector('thead > tr:first-child')
      if (!(row instanceof HTMLElement)) {
        return
      }
      root.style.setProperty(
        '--logistics-sticky-header-offset',
        `${row.getBoundingClientRect().height}px`,
      )
    }
    apply()
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(apply)
    observer.observe(root)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className="logistics-sticky-table-frame">
      {children}
    </div>
  )
}

function sumItems(
  items: DeficitItem[],
  field: 'normative_quantity' | 'requirement' | 'available' | 'plan',
): number {
  return items.reduce((total, item) => total + (item[field] ?? 0), 0)
}

const KG_IN_TON = 1000
const LONG_DISTANCE_NOTICE =
  'Ввиду удалённого расположения склада, пополнение возможно по железной дороге — срок доставки около 1 месяца от даты готовности продукции на производственной площадке, в связи с чем нормативы увеличены'

function requirementHint(
  category: string,
  longDistance: boolean,
  coeffs: CoefficientParams,
): string {
  const cat = (category || 'A').trim().toUpperCase()
  const parts = [`категория ${cat} (×${formatFactor(categoryFactor(cat, coeffs))})`]
  if (longDistance) {
    parts.push(`удалённый склад (×${formatFactor(coeffs.remote_warehouse)})`)
  }
  return `Потребность = норматив × ${parts.join(' × ')}`
}

function quantize(value: number, unit: Unit): number {
  const factor = unit === 'т' ? 1_000_000 : 100
  return Math.round(value * factor) / factor
}

function fromPieces(quantityPcs: number, unit: Unit, weightKg: number): number {
  if (unit === 'шт') {
    return quantize(quantityPcs, unit)
  }
  if (weightKg <= 0) {
    return 0
  }
  return quantize((quantityPcs * weightKg) / KG_IN_TON, unit)
}

function convertItem(item: DeficitItem, unit: Unit): DeficitItem {
  const weightKg = item.weight_kg ?? 0
  return {
    ...item,
    unit,
    normative_quantity: fromPieces(item.normative_quantity, unit, weightKg),
    requirement: fromPieces(item.requirement ?? 0, unit, weightKg),
    available: fromPieces(item.available, unit, weightKg),
    no_ready: fromPieces(item.no_ready ?? 0, unit, weightKg),
    ready: fromPieces(item.ready ?? 0, unit, weightKg),
    collected: fromPieces(item.collected ?? 0, unit, weightKg),
    on_way: fromPieces(item.on_way ?? 0, unit, weightKg),
    plan: fromPieces(item.plan, unit, weightKg),
    deficit: fromPieces(item.deficit, unit, weightKg),
  }
}

function isGroupMain(item: DeficitItem): boolean {
  return item.is_group_main !== false
}

function itemGroupKey(item: DeficitItem): string {
  return item.group_key || String(item.product_code)
}

function groupItems(items: DeficitItem[]): DeficitItem[][] {
  const groups = new Map<string, DeficitItem[]>()
  const order: string[] = []
  for (const item of items) {
    const key = itemGroupKey(item)
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)!.push(item)
  }
  return order.map((key) => {
    const members = groups.get(key)!
    return [...members].sort((left, right) => {
      if (isGroupMain(left) !== isGroupMain(right)) {
        return isGroupMain(left) ? -1 : 1
      }
      return left.product_code - right.product_code
    })
  })
}

function matchesFilter(members: DeficitItem[], filterMode: FilterMode): boolean {
  const main = members.find(isGroupMain) ?? members[0]
  if (filterMode === 'deficit_only') {
    return (main?.deficit ?? 0) > 0
  }
  if (filterMode === 'with_normatives') {
    return (main?.normative_quantity ?? 0) > 0
  }
  return true
}

function warehouseMetrics(items: DeficitItem[]) {
  const positive = items.filter((item) => item.deficit > 0)
  return {
    total_deficit: positive.reduce((total, item) => total + item.deficit, 0),
    deficit_count: positive.length,
  }
}

function matchesSearch(item: DeficitItem, search: string): boolean {
  if (!search) {
    return true
  }
  const term = search.trim().toLowerCase()
  return (
    String(item.product_code).includes(term) ||
    item.product_name.toLowerCase().includes(term)
  )
}

function groupMatchesSearch(members: DeficitItem[], search: string): boolean {
  return members.some((item) => matchesSearch(item, search))
}

function hiddenGroupMetric() {
  return (
    <Typography.Text type="secondary" aria-label="общее для группы">
      —
    </Typography.Text>
  )
}

function formatSyncAt(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function LogisticsDashboardPage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const canManage = hasLogisticsAccess(user?.role)
  const [unit, setUnit] = useState<Unit>('т')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [warehouseCode, setWarehouseCode] = useState<number | undefined>()
  const [clientId, setClientId] = useState<string | undefined>()
  const [search, setSearch] = useState('')
  const [warehouses, setWarehouses] = useState<ObjectListItem[]>([])
  const [coeffs, setCoeffs] = useState<CoefficientParams>({
    category_a: 1,
    category_b: 1.5,
    category_c: 2,
    remote_warehouse: 1.5,
  })
  const [items, setItems] = useState<WarehouseDeficit[]>([])
  const [loading, setLoading] = useState(true)
  const [activeKeys, setActiveKeys] = useState<string[]>([])
  const [generating, setGenerating] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportingB2B, setExportingB2B] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [orders, setOrders] = useState<GeneratedOrder[]>([])
  const [confirmedOrders, setConfirmedOrders] = useState<GeneratedOrder[]>([])
  const [selectedWarehouseCodes, setSelectedWarehouseCodes] = useState<number[]>([])
  const [syncInfo, setSyncInfo] = useState<BalanceSyncInfo | null>(null)
  const [warehouseSort, setWarehouseSort] = useState<Record<number, WarehouseSort>>({})
  const hasRowsRef = useRef(false)

  const load = useCallback(async () => {
    if (!hasRowsRef.current) {
      setLoading(true)
    }
    try {
      const [{ data }, syncResponse] = await Promise.all([
        logisticsApi.getDashboard({
          unit: 'шт',
          filter_mode: 'all',
          ...(clientId ? { client_id: clientId } : {}),
        }),
        logisticsApi.getSyncInfo(),
      ])
      setItems(data.data)
      setSyncInfo(syncResponse.data.data)
      hasRowsRef.current = true
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось загрузить дашборд'))
    } finally {
      setLoading(false)
    }
  }, [clientId])

  useEffect(() => {
    void load()
  }, [load])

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
      })
      .catch(() => undefined)
  }, [])

  const visibleWarehouses = useMemo(() => {
    return items
      .filter(
        (warehouse) =>
          warehouseCode == null || warehouse.warehouse_code === warehouseCode,
      )
      .map((warehouse) => {
        const groups = groupItems(warehouse.deficit_items)
          .filter(
            (members) =>
              matchesFilter(members, filterMode) &&
              groupMatchesSearch(members, search),
          )
          .map((members) => members.map((item) => convertItem(item, unit)))
        const sort = warehouseSort[warehouse.warehouse_code]
        const deficitItems = (sort ? sortGroups(groups, sort) : groups).flat()
        return {
          ...warehouse,
          deficit_items: deficitItems,
          ...warehouseMetrics(deficitItems),
        }
      })
      .filter((warehouse) => warehouse.deficit_items.length > 0)
  }, [items, warehouseCode, filterMode, search, unit, warehouseSort])

  const visibleWarehouseCodes = useMemo(
    () => visibleWarehouses.map((item) => item.warehouse_code),
    [visibleWarehouses],
  )

  const totals = useMemo(() => {
    const rows = visibleWarehouses.flatMap((warehouse) => warehouse.deficit_items)
    const positive = rows.filter((item) => item.deficit > 0)
    return {
      normative: sumItems(rows, 'normative_quantity'),
      requirement: sumItems(rows, 'requirement'),
      available: sumItems(rows, 'available'),
      plan: sumItems(rows, 'plan'),
      deficit: positive.reduce((total, item) => total + item.deficit, 0),
      deficitWarehouses: visibleWarehouses.filter((item) => item.total_deficit > 0)
        .length,
      deficitProducts: new Set(positive.map((item) => item.product_code)).size,
    }
  }, [visibleWarehouses])

  useEffect(() => {
    setSelectedWarehouseCodes((current) =>
      current.filter((code) => visibleWarehouseCodes.includes(code)),
    )
    setActiveKeys((current) =>
      current.filter((key) =>
        visibleWarehouseCodes.includes(Number(key)),
      ),
    )
  }, [visibleWarehouseCodes])

  const itemColumns = (
    longDistance: boolean,
    sort: WarehouseSort | undefined,
  ): ColumnsType<DeficitItem> => {
    const sortable = (field: QuantityColumn) => ({
      key: field,
      sorter: () => 0,
      sortOrder: sort?.column === field ? sort.order : null,
    })
    return [
    { title: 'Артикул', dataIndex: 'product_code', width: '4.76%' },
    { title: 'Название', dataIndex: 'product_name', width: '7.87%' },
    {
      title: 'Категория',
      dataIndex: 'category',
      width: '5.4%',
      render: (value: string) => value || '—',
    },
    {
      title: 'Норматив',
      dataIndex: 'normative_quantity',
      width: '6.48%',
      ...sortable('normative_quantity'),
      render: (value: number, record) =>
        record.hide_group_metrics ? hiddenGroupMetric() : formatQty(value, unit),
    },
    {
      title: 'Потребность',
      dataIndex: 'requirement',
      width: '7.56%',
      ...sortable('requirement'),
      render: (value: number, record) =>
        record.hide_group_metrics ? (
          hiddenGroupMetric()
        ) : (
          <Tooltip title={requirementHint(record.category, longDistance, coeffs)}>
            <span>{formatQty(value, unit)}</span>
          </Tooltip>
        ),
    },
    {
      title: 'Доступно',
      dataIndex: 'available',
      width: '6.29%',
      ...sortable('available'),
      render: (value: number) => <QuantityCell value={value} unit={unit} />,
    },
    {
      title: 'Перемещения',
      key: 'movements',
      className: 'logistics-movement-header logistics-movement-start logistics-movement-end',
      onHeaderCell: () => ({
        className:
          'logistics-movement-header logistics-movement-start logistics-movement-end',
      }),
      children: [
        movementColumn('не произведено', 'no_ready', unit, 'start', sort),
        movementColumn('произведено', 'ready', unit, 'middle', sort),
        movementColumn('собрано в ТС', 'collected', unit, 'middle', sort),
        movementColumn('в пути', 'on_way', unit, 'end', sort),
      ],
    },
    {
      title: 'Доступно + Запланировано',
      dataIndex: 'plan',
      width: '9.27%',
      ...sortable('plan'),
      render: (value: number) => <QuantityCell value={value} unit={unit} />,
    },
    {
      title: 'Дефицит',
      dataIndex: 'deficit',
      width: '6.22%',
      ...sortable('deficit'),
      render: (value: number, record) =>
        record.hide_group_metrics ? (
          hiddenGroupMetric()
        ) : (
          <DeficitIndicator deficit={value} status={record.status} unit={record.unit} />
        ),
    },
    {
      title: 'Ед',
      width: '2.67%',
      render: (_, record) => record.stock_unit || record.unit,
    },
    { title: 'Клиент', dataIndex: 'client_name', width: '10.54%' },
    {
      title: 'Завод',
      dataIndex: 'default_plant_name',
      width: '6.78%',
      ellipsis: { showTitle: false },
      onCell: () => ({ className: 'logistics-plant-cell' }),
      render: (value: string | null | undefined) => {
        if (!value) {
          return '—'
        }
        return (
          <Tooltip title={value}>
            <span className="logistics-plant-label">{value}</span>
          </Tooltip>
        )
      },
    },
    ]
  }

  const applyWarehouseSort = (
    warehouseCodeValue: number,
    sorter: { columnKey?: unknown; field?: unknown; order?: SortOrder | null } | null,
  ) => {
    const column = String(sorter?.columnKey ?? sorter?.field ?? '')
    if (!sorter?.order || !isQuantityColumn(column)) {
      setWarehouseSort((current) => {
        if (!(warehouseCodeValue in current)) {
          return current
        }
        const next = { ...current }
        delete next[warehouseCodeValue]
        return next
      })
      return
    }
    setWarehouseSort((current) => ({
      ...current,
      [warehouseCodeValue]: { column, order: sorter.order as SortOrder },
    }))
  }

  const generateForWarehouses = async (codes: number[]) => {
    if (codes.length === 0) {
      message.info('Нет складов с дефицитом для формирования заказов')
      return
    }
    setGenerating(true)
    try {
      const { data } = await logisticsApi.generateOrdersBulk({
        warehouse_codes: codes,
      })
      const collected = data.data.orders
      if (collected.length === 0) {
        message.info('Нет позиций с дефицитом')
        return
      }
      setOrders(collected)
      setModalOpen(true)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось сформировать заказы'))
    } finally {
      setGenerating(false)
    }
  }

  const handleExport = async (codes?: number[]) => {
    setExporting(true)
    try {
      const warehouse =
        codes?.length === 1 ? codes[0] : warehouseCode
      const { data } = await logisticsApi.exportOrders({
        unit,
        warehouse_code: warehouse,
      })
      downloadBlob(data, 'orders.xlsx')
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось выгрузить Excel'))
    } finally {
      setExporting(false)
    }
  }

  const handleExportB2B = async (selected: GeneratedOrder[]) => {
    if (selected.length === 0) {
      return
    }
    setExportingB2B(true)
    try {
      const response = await logisticsApi.exportB2B({
        routes: selected.map((order) => ({
          plant_code: order.plant_code,
          plant_name: order.plant_name,
          warehouse_code: order.warehouse_code,
          warehouse_name: order.warehouse_name,
          items: order.items.map((item) => ({
            product_code: item.product_code,
            product_name: item.product_name,
            deficit: item.deficit,
            unit: item.unit,
          })),
        })),
      })
      const filename =
        filenameFromContentDisposition(
          response.headers['content-disposition'] as string | undefined,
        ) ?? `b2b_orders_${todayStamp()}.zip`
      downloadBlob(response.data, filename)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось выгрузить разнарядки B2B'))
    } finally {
      setExportingB2B(false)
    }
  }

  const allVisibleSelected =
    visibleWarehouseCodes.length > 0 &&
    visibleWarehouseCodes.every((code) => selectedWarehouseCodes.includes(code))
  const someVisibleSelected = selectedWarehouseCodes.some((code) =>
    visibleWarehouseCodes.includes(code),
  )

  const toggleWarehouse = (code: number, checked: boolean) => {
    setSelectedWarehouseCodes((current) =>
      checked
        ? current.includes(code)
          ? current
          : [...current, code]
        : current.filter((item) => item !== code),
    )
  }

  const toggleAllVisible = (checked: boolean) => {
    setSelectedWarehouseCodes(checked ? [...visibleWarehouseCodes] : [])
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Tabs
        activeKey="normative"
        onChange={(key) => {
          if (key === 'one-time') {
            navigate('/logistics/one-time')
          }
        }}
        items={[
          { key: 'normative', label: 'Нормативы' },
          { key: 'one-time', label: 'Разовые перемещения' },
        ]}
      />
      <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
        <Space wrap>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Дашборд логиста
          </Typography.Title>
          {canManage ? (
            <Button
              icon={<UploadOutlined aria-hidden />}
              onClick={() => setUploadOpen(true)}
            >
              Загрузить актуальные остатки
            </Button>
          ) : null}
        </Space>
        <Space direction="vertical" size={0} align="end">
          <Typography.Text type="secondary">
            Дефицит: {formatQty(totals.deficit, unit)} {unit} · склады:{' '}
            {totals.deficitWarehouses} · позиции: {totals.deficitProducts}
          </Typography.Text>
          <Typography.Text type="secondary">
            Всего норматив: {formatQty(totals.normative, unit)} {unit}
            {' · '}Всего потребность: {formatQty(totals.requirement, unit)} {unit}
            {' · '}Всего доступно:{' '}
            <QuantityCell value={totals.available} unit={unit} /> {unit}
            {' · '}Всего доступно + запланировано:{' '}
            <QuantityCell value={totals.plan} unit={unit} /> {unit}
          </Typography.Text>
        </Space>
      </Space>
      <Space direction="vertical" size={0}>
        {syncInfo?.last_balances_sync_at ? (
          <>
            <Typography.Text>
              📦 Актуальные остатки обновлены:{' '}
              {formatSyncAt(syncInfo.last_balances_sync_at)}
            </Typography.Text>
            <Typography.Text>
              👤 Кто:{' '}
              {syncInfo.last_balances_sync_by
                ? `${formatShortName(syncInfo.last_balances_sync_by.full_name)} (${syncInfo.last_balances_sync_by.role})`
                : 'не указан'}
            </Typography.Text>
          </>
        ) : (
          <Typography.Text type="secondary">
            Актуальные остатки ещё не загружались
          </Typography.Text>
        )}
      </Space>
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        <UnitToggle value={unit} onChange={setUnit} />
        <FilterToggle value={filterMode} onChange={setFilterMode} />
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="Поиск по артикулу или названию"
            style={{ width: 320 }}
            onSearch={setSearch}
          />
          <Select
            allowClear
            placeholder="Склад"
            style={{ width: 240 }}
            value={warehouseCode}
            onChange={(value) => setWarehouseCode(value)}
            options={warehouses.map((item) => ({
              value: item.code,
              label: `${item.code} · ${item.name}`,
            }))}
          />
          <div data-testid="client-filter" style={{ minWidth: 260 }}>
            <ClientAutocomplete
              value={clientId}
              onChange={setClientId}
              ariaLabel="Клиент"
            />
          </div>
        </Space>
      </Space>
      {loading && items.length === 0 ? (
        <Spin />
      ) : visibleWarehouses.length === 0 ? (
        <Empty description="Складов с выбранным фильтром не найдено" />
      ) : (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          {canManage ? (
            <Checkbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected && !allVisibleSelected}
              disabled={visibleWarehouseCodes.length === 0}
              onChange={(event) => toggleAllVisible(event.target.checked)}
            >
              Выбрать все склады
            </Checkbox>
          ) : null}
          <Collapse
            className="logistics-warehouse-collapse"
            activeKey={activeKeys}
            onChange={(keys) =>
              setActiveKeys(
                Array.isArray(keys) ? keys.map(String) : [String(keys)],
              )
            }
            items={visibleWarehouses.map((warehouse) => {
              const warehouseKey = String(warehouse.warehouse_code)
              const isOpen = activeKeys.includes(warehouseKey)
              const totalNormative = sumItems(
                warehouse.deficit_items,
                'normative_quantity',
              )
              const totalRequirement = sumItems(warehouse.deficit_items, 'requirement')
              const totalAvailable = sumItems(warehouse.deficit_items, 'available')
              const totalPlan = sumItems(warehouse.deficit_items, 'plan')
              return {
                key: warehouseKey,
                label: (
                  <Space wrap align="start">
                    {canManage ? (
                      <Checkbox
                        aria-label={`Выбрать ${warehouse.warehouse_name}`}
                        checked={selectedWarehouseCodes.includes(
                          warehouse.warehouse_code,
                        )}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) =>
                          toggleWarehouse(
                            warehouse.warehouse_code,
                            event.target.checked,
                          )
                        }
                      />
                    ) : null}
                    <DeficitIndicator
                      deficit={warehouse.total_deficit}
                      status={warehouse.total_deficit > 0 ? 'warning' : 'ok'}
                      unit={unit}
                    />
                    <Space direction="vertical" size={0}>
                      <Space size={8}>
                        <Typography.Text strong>
                          {warehouse.warehouse_name}
                        </Typography.Text>
                        {warehouse.long_distance ? (
                          <Tag color="blue">Удалённый</Tag>
                        ) : null}
                      </Space>
                      <Typography.Text type="secondary">
                        дефицит: {warehouse.deficit_count} позиций,{' '}
                        {formatQty(warehouse.total_deficit, unit)} {unit}
                        {' · '}норматив: {formatQty(totalNormative, unit)} {unit}
                        {' · '}потребность: {formatQty(totalRequirement, unit)} {unit}
                        {' · '}доступно:{' '}
                        <QuantityCell value={totalAvailable} unit={unit} /> {unit}
                        {' · '}доступно + запланировано:{' '}
                        <QuantityCell value={totalPlan} unit={unit} /> {unit}
                      </Typography.Text>
                    </Space>
                  </Space>
                ),
                children: isOpen ? (
                  <Space direction="vertical" size="small" style={{ width: '100%' }}>
                    {warehouse.long_distance ? (
                      <Alert
                        type="info"
                        showIcon
                        message="Удалённый склад"
                        description={
                          warehouse.long_distance_message || LONG_DISTANCE_NOTICE
                        }
                      />
                    ) : null}
                    <StickyTableFrame>
                      <Table
                        className="logistics-deficit-table"
                        rowKey={(item) => `${item.product_code}-${item.client_name}`}
                        pagination={false}
                        tableLayout="fixed"
                        style={{ width: '100%' }}
                        size="small"
                        columns={itemColumns(
                          Boolean(warehouse.long_distance),
                          warehouseSort[warehouse.warehouse_code],
                        )}
                        onChange={(_pagination, _filters, sorter) => {
                          const current = Array.isArray(sorter) ? sorter[0] : sorter
                          applyWarehouseSort(warehouse.warehouse_code, current ?? null)
                        }}
                        dataSource={warehouse.deficit_items}
                        rowClassName={(item) => {
                          const stripe =
                            (item.group_index ?? 0) % 2 === 0
                              ? 'logistics-group-even'
                              : 'logistics-group-odd'
                          const start =
                            item.is_group_main !== false ? ' logistics-group-start' : ''
                          return `${stripe}${start}`
                        }}
                      />
                    </StickyTableFrame>
                  </Space>
                ) : null,
              }
            })}
          />
        </Space>
      )}
      {canManage ? (
        <Space wrap>
          <Button
            type="primary"
            icon={<SendOutlined />}
            loading={generating}
            disabled={selectedWarehouseCodes.length === 0}
            onClick={() => void generateForWarehouses(selectedWarehouseCodes)}
          >
            Сформировать заказы на выбранные склады
          </Button>
          <Button
            icon={<SendOutlined />}
            loading={generating}
            disabled={visibleWarehouseCodes.length === 0}
            onClick={() => void generateForWarehouses(visibleWarehouseCodes)}
          >
            Сформировать заказы на все склады
          </Button>
        </Space>
      ) : null}
      {canManage && confirmedOrders.length > 0 ? (
        <Space direction="vertical">
          <Typography.Text>
            Сформировано: {confirmedOrders.length} заказ(ов)
          </Typography.Text>
          <Button
            icon={<DownloadOutlined />}
            loading={exporting}
            onClick={() => void handleExport()}
          >
            Скачать Excel
          </Button>
        </Space>
      ) : null}
      <OrderPreviewModal
        open={modalOpen}
        routes={orders}
        exporting={exportingB2B}
        onClose={() => setModalOpen(false)}
        onConfirm={() => {
          setConfirmedOrders(orders)
          setModalOpen(false)
          message.success('Заказы подтверждены')
        }}
        onExportB2B={(selected) => {
          void handleExportB2B(selected)
        }}
      />
      <BalanceUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={load}
      />
    </Space>
  )
}
