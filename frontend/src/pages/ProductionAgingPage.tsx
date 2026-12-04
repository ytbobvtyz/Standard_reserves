import { Button, Select, Space, Table, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { DownloadOutlined } from '@ant-design/icons'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getApiErrorMessage } from '../api/client'
import { logisticsApi } from '../api/logistics'
import { referencesApi } from '../api/references'
import type {
  ObjectListItem,
  ProductionAgingFilter,
  ProductionAgingItem,
  ProductionAgingLevel,
  ProductionAgingSummary,
} from '../api/types'
import { useAuthStore } from '../stores/auth'
import { downloadBlob, filenameFromContentDisposition } from '../utils/download'
import { formatMovementDate, movementRowsLabel } from '../utils/movementHint'
import { hasLogisticsAccess } from '../utils/roles'

const LEVEL_LABEL: Record<ProductionAgingLevel, string> = {
  overdue: 'дольше срока',
  warning: 'скоро срок',
  ok: 'в сроке',
  unknown: 'нет даты',
}

const LEVEL_COLOR: Record<ProductionAgingLevel, string> = {
  overdue: 'red',
  warning: 'gold',
  ok: 'green',
  unknown: 'default',
}

function formatTons(kg: number): string {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(kg / 1000)
}

export function ProductionAgingPage() {
  const user = useAuthStore((state) => state.user)
  const canExport = hasLogisticsAccess(user?.role)
  const [searchParams, setSearchParams] = useSearchParams()
  const [warehouses, setWarehouses] = useState<ObjectListItem[]>([])
  const [loadingPoints, setLoadingPoints] = useState<string[]>([])
  const [items, setItems] = useState<ProductionAgingItem[]>([])
  const [summary, setSummary] = useState<ProductionAgingSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const warehouseCode = searchParams.get('warehouse_code')
  const category = searchParams.get('category')
  const loadingPoint = searchParams.get('loading_point') || undefined
  const level = (searchParams.get('level') || 'attention') as ProductionAgingFilter

  const setFilter = (key: string, value?: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) {
      next.set(key, value)
    } else {
      next.delete(key)
    }
    setSearchParams(next)
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await logisticsApi.getProductionAging({
        warehouse_code: warehouseCode ? Number(warehouseCode) : undefined,
        category: category === 'A' || category === 'B' || category === 'C' ? category : undefined,
        loading_point: loadingPoint,
        level,
      })
      setItems(data.data.items)
      setSummary(data.data.summary)
      setLoadingPoints(data.data.loading_points)
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Не удалось загрузить сроки производства'))
    } finally {
      setLoading(false)
    }
  }, [warehouseCode, category, loadingPoint, level])

  useEffect(() => {
    void referencesApi
      .getObjects({ type: 'warehouse', is_active: true, limit: 200 })
      .then((response) => setWarehouses(response.data.data))
      .catch(() => setWarehouses([]))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const exportExcel = async () => {
    setExporting(true)
    try {
      const response = await logisticsApi.exportProductionAging({
        warehouse_code: warehouseCode ? Number(warehouseCode) : undefined,
        category: category === 'A' || category === 'B' || category === 'C' ? category : undefined,
        loading_point: loadingPoint,
        level,
      })
      const filename =
        filenameFromContentDisposition(response.headers['content-disposition']) ||
        'production-aging.xlsx'
      downloadBlob(response.data, filename)
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Не удалось скачать Excel'))
    } finally {
      setExporting(false)
    }
  }

  const columns: ColumnsType<ProductionAgingItem> = [
    { title: 'Пункт отгрузки', dataIndex: 'loading_point', render: (value) => value || '—' },
    { title: 'Склад', dataIndex: 'warehouse_name' },
    { title: 'Артикул', dataIndex: 'product_code' },
    { title: 'Название', dataIndex: 'product_name' },
    { title: 'Кат.', dataIndex: 'category', width: 70 },
    {
      title: 'Разнарядка',
      dataIndex: 'trade_document',
      render: (value: string | null, record) =>
        value ? (record.line_no ? `${value} / ${record.line_no}` : value) : '—',
    },
    {
      title: 'Дата выдачи',
      dataIndex: 'required_date',
      render: (value: string | null) => formatMovementDate(value),
    },
    {
      title: 'Дней',
      dataIndex: 'age_days',
      render: (value: number | null) => (value == null ? '—' : value),
    },
    { title: 'Норма', dataIndex: 'target_days' },
    {
      title: 'Статус',
      dataIndex: 'level',
      render: (value: ProductionAgingLevel) => (
        <Tag color={LEVEL_COLOR[value]}>{LEVEL_LABEL[value]}</Tag>
      ),
    },
    {
      title: 'Количество, т',
      dataIndex: 'quantity_kg',
      align: 'right',
      render: (value: number) => formatTons(value),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={3}>Сроки производства</Typography.Title>
      <Typography.Paragraph type="secondary">
        Строки разнарядки, которые ещё не произведены. Возраст считается от даты
        выдачи до сегодня. Жёлтый цвет — с 80% нормы, красный — со следующего дня
        после нормы.
        {summary
          ? ` Сейчас дольше срока ${movementRowsLabel(summary.overdue_lines)} (${formatTons(summary.overdue_tons * 1000)} т), скоро срок ${movementRowsLabel(summary.warning_lines)} (${formatTons(summary.warning_tons * 1000)} т).`
          : ''}
      </Typography.Paragraph>
      <Space wrap>
        <Select
          allowClear
          placeholder="Склад"
          style={{ minWidth: 200 }}
          value={warehouseCode ? Number(warehouseCode) : undefined}
          onChange={(value) => setFilter('warehouse_code', value == null ? undefined : String(value))}
          options={warehouses.map((item) => ({ value: item.code, label: item.name }))}
        />
        <Select
          allowClear
          placeholder="Пункт отгрузки"
          style={{ minWidth: 180 }}
          value={loadingPoint}
          onChange={(value) => setFilter('loading_point', value)}
          options={loadingPoints.map((point) => ({ value: point, label: point }))}
        />
        <Select
          allowClear
          placeholder="Категория"
          style={{ width: 140 }}
          value={category || undefined}
          onChange={(value) => setFilter('category', value)}
          options={[
            { value: 'A', label: 'A' },
            { value: 'B', label: 'B' },
            { value: 'C', label: 'C' },
          ]}
        />
        <Select
          style={{ width: 180 }}
          value={level}
          onChange={(value) => setFilter('level', value)}
          options={[
            { value: 'attention', label: 'Нужно внимание' },
            { value: 'overdue', label: 'Дольше срока' },
            { value: 'warning', label: 'Скоро срок' },
            { value: 'all', label: 'Все открытые' },
          ]}
        />
        {canExport ? (
          <Button icon={<DownloadOutlined />} loading={exporting} onClick={() => void exportExcel()}>
            Скачать Excel
          </Button>
        ) : null}
      </Space>
      <Table
        rowKey={(record) =>
          [
            record.warehouse_code,
            record.product_code,
            record.trade_document,
            record.line_no,
            record.required_date,
            record.quantity_kg,
          ].join('-')
        }
        loading={loading}
        columns={columns}
        dataSource={items}
        pagination={{ pageSize: 50, showSizeChanger: false }}
      />
    </Space>
  )
}
