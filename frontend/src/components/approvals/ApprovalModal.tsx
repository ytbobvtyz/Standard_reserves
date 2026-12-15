import { Button, DatePicker, Input, InputNumber, Modal, Space, Table, Tag, Tooltip, Typography, message } from 'antd'
import type { Dayjs } from 'dayjs'
import dayjs from 'dayjs'
import { useEffect, useMemo, useState } from 'react'
import { referencesApi } from '../../api/references'
import { requestsApi } from '../../api/requests'
import type { OverlappingRequestRef } from '../../api/types'
import { OverlappingNormativesNotice } from '../requests/OverlappingNormatives'
import type {
  ApprovalAction,
  ApprovalActionPayload,
  ApprovalPendingItem,
  ApprovalPendingRequest,
  RequestType,
} from '../../api/types'
import {
  ECONOMY_EXPIRY_HINT,
  EXPIRY_ERROR,
  EXPIRY_HINT,
  EXPIRY_TOO_SOON,
  expiryDecreaseError,
  isExpiryDecreaseInvalid,
  isExpiryTooFar,
  isExpiryTooSoon,
  maxExpiryDate,
  minExpiryDate,
} from '../../utils/expiryDate'
import { formatRequestPallets } from '../../utils/pallet'
import { formatQuantity } from '../../utils/quantity'
import {
  DEFAULT_COVERAGE_THRESHOLDS,
  compareCoverageRows,
  coverageContext,
  coverageLevel,
  coverageMonths,
  coverageSummary,
  formatCoverage,
  groupSales,
  needsReview,
  stockAfterApproval,
  type CoverageThresholds,
} from '../../utils/coverage'
import { formatAvailable, relatedProductsTooltip } from '../../utils/relatedSales'
import { categoryLabel } from '../../utils/requirement'

const TYPE_LABEL: Record<RequestType, string> = {
  normative: 'Норматив',
  one_time: 'Разовое',
}

function clientMonthlySales(record: EditableItem): number | null {
  return groupSales(record.avg_sales_client_total, record.coverage?.monthly_sales)
}

function warehouseMonthlySales(record: EditableItem): number | null {
  return groupSales(
    record.avg_sales_product_warehouse_total,
    record.coverage?.warehouse_monthly_sales,
  )
}

function showsCurrentNormative(request: ApprovalPendingRequest): boolean {
  return request.request_type === 'normative' && !request.auto_complete_previous
}

function hasRelatedClientSales(record: EditableItem): boolean {
  return (record.avg_sales_client_related ?? 0) > 0
}

function hasRelatedWarehouseSales(record: EditableItem): boolean {
  return (record.avg_sales_product_warehouse_related ?? 0) > 0
}

function hasRelatedAvailable(record: EditableItem): boolean {
  if ((record.available_related ?? 0) !== 0) {
    return true
  }
  return (record.related_products ?? []).some((item) => (item.available ?? 0) !== 0)
}

interface EditableItem extends ApprovalPendingItem {
  quantity_approved_input: number
  rejected: boolean
}

interface ApprovalModalProps {
  request: ApprovalPendingRequest | null
  submitting: boolean
  stage?: 'pp' | 'economy'
  onCancel: () => void
  onSubmit: (payload: ApprovalActionPayload) => Promise<void> | void
}

export function ApprovalModal({
  request,
  submitting,
  stage = 'pp',
  onCancel,
  onSubmit,
}: ApprovalModalProps) {
  const [editableItems, setEditableItems] = useState<EditableItem[]>([])
  const [comment, setComment] = useState('')
  const [expiryDate, setExpiryDate] = useState<Dayjs | null>(null)
  const [overlaps, setOverlaps] = useState<OverlappingRequestRef[]>([])
  const [thresholds, setThresholds] = useState<CoverageThresholds>(
    DEFAULT_COVERAGE_THRESHOLDS,
  )

  useEffect(() => {
    let cancelled = false
    void referencesApi
      .getParams()
      .then(({ data }) => {
        if (cancelled) {
          return
        }
        setThresholds({
          highMonths: Number(data.data.coverage_high_months),
          lowMonths: Number(data.data.coverage_low_months),
        })
      })
      .catch(() => {
        if (!cancelled) {
          setThresholds(DEFAULT_COVERAGE_THRESHOLDS)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!request) {
      setEditableItems([])
      setComment('')
      setExpiryDate(null)
      setOverlaps([])
      return
    }
    setComment('')
    setExpiryDate(request.expiry_date ? dayjs(request.expiry_date) : null)
    setEditableItems(
      request.items.map((item) => ({
        ...item,
        quantity_approved_input: item.quantity_approved ?? item.quantity_requested,
        rejected: Boolean(item.rejected),
      })),
    )
    if (request.request_type !== 'normative' || !request.client_id) {
      setOverlaps([])
      return
    }
    let cancelled = false
    void requestsApi
      .overlapping({
        client_id: request.client_id,
        exclude_request_id: request.id,
        items: request.items.map((item) => ({
          product_code: item.product_code,
          warehouse_code: item.warehouse_code,
        })),
      })
      .then(({ data }) => {
        if (!cancelled) {
          setOverlaps(data.data.requests)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOverlaps([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [request])

  const isNormative = request?.request_type === 'normative'
  const isEconomy = stage === 'economy'
  const maxDate = maxExpiryDate(request?.created_at)
  const minDate = minExpiryDate(request?.created_at)
  const currentExpiry = request?.expiry_date

  const rowOrder = useMemo(() => {
    if (!request) {
      return []
    }
    const monthsOf = (item: ApprovalPendingItem) =>
      coverageMonths(
        stockAfterApproval({
          requestType: request.request_type,
          autoComplete: Boolean(request.auto_complete_previous),
          quantity: item.quantity_approved ?? item.quantity_requested,
          existingNz: item.coverage?.existing_nz ?? null,
        }),
        groupSales(item.avg_sales_client_total, item.coverage?.monthly_sales),
      )
    return [...request.items]
      .sort((left, right) =>
        compareCoverageRows(monthsOf(left), monthsOf(right), thresholds),
      )
      .map((item) => `${item.product_code}-${item.warehouse_code}`)
  }, [request, thresholds])

  const orderedItems = useMemo(() => {
    const byKey = new Map(
      editableItems.map((item) => [
        `${item.product_code}-${item.warehouse_code}`,
        item,
      ]),
    )
    const seen = new Set(rowOrder)
    return [
      ...rowOrder
        .map((key) => byKey.get(key))
        .filter((item): item is EditableItem => item != null),
      ...editableItems.filter(
        (item) => !seen.has(`${item.product_code}-${item.warehouse_code}`),
      ),
    ]
  }, [editableItems, rowOrder])

  const submitAction = async (action: ApprovalAction) => {
    if (!request) {
      return
    }
    if (action === 'reject' && !comment.trim()) {
      message.error('Комментарий обязателен при отказе')
      return
    }
    if (action === 'approve') {
      const kept = editableItems.filter((item) => !item.rejected)
      if (kept.some((item) => item.quantity_approved_input <= 0)) {
        message.error('Утвержденное количество должно быть больше 0')
        return
      }
      if (editableItems.some((item) => item.rejected) && !comment.trim()) {
        message.error('Комментарий обязателен при отказе позиции')
        return
      }
      if (isNormative && isExpiryTooSoon(expiryDate, request.created_at)) {
        message.error(EXPIRY_TOO_SOON)
        return
      }
      if (isNormative && isEconomy && isExpiryDecreaseInvalid(expiryDate, currentExpiry)) {
        message.error(expiryDecreaseError(expiryDate, currentExpiry) ?? EXPIRY_ERROR)
        return
      }
      if (isNormative && !isEconomy && isExpiryTooFar(expiryDate, request.created_at)) {
        message.error(EXPIRY_ERROR)
        return
      }
    }

    const itemsPayload = editableItems.map((item) => ({
      product_code: item.product_code,
      warehouse_code: item.warehouse_code,
      quantity_approved: item.quantity_approved_input,
      rejected: item.rejected,
    }))
    const payload: ApprovalActionPayload =
      action === 'reject'
        ? { action, comment: comment.trim() || undefined }
        : {
            action,
            comment: comment.trim() || undefined,
            items: itemsPayload,
            expiry_date:
              isNormative && expiryDate ? expiryDate.format('YYYY-MM-DD') : undefined,
          }

    await onSubmit(payload)
  }

  const reviewCount = request
    ? orderedItems.filter((item) =>
        !item.rejected &&
        needsReview(
          coverageMonths(
            stockAfterApproval({
              requestType: request.request_type,
              autoComplete: Boolean(request.auto_complete_previous),
              quantity: item.quantity_approved_input,
              existingNz: item.coverage?.existing_nz ?? null,
            }),
            groupSales(item.avg_sales_client_total, item.coverage?.monthly_sales),
          ),
          thresholds,
        ),
      ).length
    : 0

  return (
    <Modal
      className="approval-modal"
      title={
        request
          ? `Согласование запроса №${request.id.slice(0, 8)}`
          : 'Согласование запроса'
      }
      open={Boolean(request)}
      onCancel={onCancel}
      width="min(1280px, calc(100vw - 32px))"
      style={{ top: 12, paddingBottom: 12 }}
      styles={{
        body: {
          maxHeight: 'calc(100vh - 168px)',
          overflowY: 'auto',
        },
      }}
      footer={
        <Space>
          <Button danger loading={submitting} onClick={() => void submitAction('reject')}>
            Отказать
          </Button>
          <Button
            type="primary"
            loading={submitting}
            onClick={() => void submitAction('approve')}
          >
            Утвердить
          </Button>
        </Space>
      }
    >
      {request ? (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          {request.resumed ? (
            <Space direction="vertical" size={0}>
              <Typography.Text strong>Повторное согласование</Typography.Text>
              {request.rejection_comment ? (
                <Typography.Text>Отказ: {request.rejection_comment}</Typography.Text>
              ) : null}
              {request.resume_comment ? (
                <Typography.Text>
                  Комментарий инициатора: {request.resume_comment}
                </Typography.Text>
              ) : null}
            </Space>
          ) : null}
          <Typography.Text>
            Клиент: <Typography.Text strong>{request.client_name}</Typography.Text>
            {' · '}
            Тип: {TYPE_LABEL[request.request_type] ?? request.request_type}
          </Typography.Text>
          {isNormative && (request.auto_complete_previous || overlaps.length > 0) ? (
            <OverlappingNormativesNotice
              mode={request.auto_complete_previous ? 'complete' : 'increase'}
              requests={overlaps}
            />
          ) : null}
          {isNormative ? (
            <div>
              <Typography.Text>Срок действия</Typography.Text>
              <DatePicker
                style={{ width: '100%', marginTop: 4 }}
                value={expiryDate}
                disabledDate={(current) => {
                  if (!current) {
                    return false
                  }
                  if (current.isBefore(minDate, 'day')) {
                    return true
                  }
                  if (isEconomy) {
                    return (
                      current.isBefore(dayjs(), 'day') ||
                      Boolean(
                        currentExpiry && current.isAfter(dayjs(currentExpiry), 'day'),
                      )
                    )
                  }
                  return current.isAfter(maxDate, 'day')
                }}
                onChange={(value) => setExpiryDate(value)}
              />
              <Typography.Text type="secondary">
                {isEconomy ? ECONOMY_EXPIRY_HINT : EXPIRY_HINT}
              </Typography.Text>
              {isEconomy && isExpiryDecreaseInvalid(expiryDate, currentExpiry) ? (
                <Typography.Text type="danger" style={{ display: 'block' }}>
                  {expiryDecreaseError(expiryDate, currentExpiry)}
                </Typography.Text>
              ) : null}
              {isExpiryTooSoon(expiryDate, request.created_at) ? (
                <Typography.Text type="danger" style={{ display: 'block' }}>
                  {EXPIRY_TOO_SOON}
                </Typography.Text>
              ) : null}
              {!isEconomy && isExpiryTooFar(expiryDate, request.created_at) ? (
                <Typography.Text type="danger" style={{ display: 'block' }}>
                  {EXPIRY_ERROR}
                </Typography.Text>
              ) : null}
            </div>
          ) : null}
          <Typography.Text type={reviewCount > 0 ? 'danger' : 'secondary'}>
            {coverageSummary(reviewCount, orderedItems.length)}
          </Typography.Text>
          <Table
            className="approval-modal-table"
            rowKey={(item) => `${item.product_code}-${item.warehouse_code}`}
            pagination={false}
            size="small"
            tableLayout="fixed"
            scroll={{ x: 'max-content' }}
            dataSource={orderedItems}
            columns={[
              { title: 'Артикул', dataIndex: 'product_code', width: 64 },
              { title: 'Название', dataIndex: 'product_name', ellipsis: true },
              { title: 'Склад', dataIndex: 'warehouse_name', width: 88, ellipsis: true },
              { title: 'Запрос', dataIndex: 'quantity_requested', width: 64 },
              {
                title: 'Кол-во',
                dataIndex: 'quantity_approved_input',
                width: 84,
                render: (_value, record) => (
                  <InputNumber
                    size="small"
                    style={{ width: '100%' }}
                    min={record.unit === 'т' ? 0.000001 : 0.01}
                    precision={record.unit === 'т' ? 6 : undefined}
                    disabled={record.rejected}
                    value={record.quantity_approved_input}
                    onChange={(value) => {
                      setEditableItems((current) =>
                        current.map((item) =>
                          item.product_code === record.product_code &&
                          item.warehouse_code === record.warehouse_code
                            ? {
                                ...item,
                                quantity_approved_input: Number(value ?? 0),
                              }
                            : item,
                        ),
                      )
                    }}
                  />
                ),
              },
              { title: 'Ед', dataIndex: 'unit', width: 36 },
              {
                title: 'Кол-во паллет',
                width: 88,
                render: (_: unknown, record: EditableItem) =>
                  formatRequestPallets(
                    record.quantity_approved_input,
                    record.pallet_qty,
                    record.unit,
                    record.weight_kg,
                  ),
              },
              ...(isNormative
                ? [
                    {
                      title: 'Кат.',
                      width: 44,
                      render: (_: unknown, record: EditableItem) => (
                        <Tooltip title={categoryLabel(record.category)}>
                          <span>{record.category?.trim() || '—'}</span>
                        </Tooltip>
                      ),
                    },
                  ]
                : []),
              {
                title: 'Реализация клиенту',
                width: 112,
                onCell: (record: EditableItem) =>
                  hasRelatedClientSales(record)
                    ? { className: 'approval-related-sales' }
                    : {},
                render: (_: unknown, record: EditableItem) => (
                  <Tooltip
                    title={
                      <span style={{ whiteSpace: 'pre-line' }}>
                        {relatedProductsTooltip(
                          record.related_products,
                          'avg_sales',
                          record.unit,
                        )}
                      </span>
                    }
                  >
                    <span className="approval-sales-value">
                      {formatQuantity(clientMonthlySales(record), record.unit)}
                    </span>
                  </Tooltip>
                ),
              },
              {
                title: 'Реализация всего',
                width: 108,
                onCell: (record: EditableItem) =>
                  hasRelatedWarehouseSales(record)
                    ? { className: 'approval-related-sales' }
                    : {},
                render: (_: unknown, record: EditableItem) => (
                  <Tooltip
                    title={
                      <span style={{ whiteSpace: 'pre-line' }}>
                        {relatedProductsTooltip(
                          record.related_products,
                          'avg_sales_warehouse',
                          record.unit,
                        )}
                      </span>
                    }
                  >
                    <span className="approval-sales-value">
                      {formatQuantity(warehouseMonthlySales(record), record.unit)}
                    </span>
                  </Tooltip>
                ),
              },
              {
                title: 'Текущий НЗ',
                width: 96,
                render: (_: unknown, record: EditableItem) =>
                  request && showsCurrentNormative(request)
                    ? formatQuantity(record.coverage?.existing_nz, record.unit)
                    : '—',
              },
              {
                title: 'Доступно',
                width: 96,
                onCell: (record: EditableItem) =>
                  hasRelatedAvailable(record)
                    ? { className: 'approval-related-sales' }
                    : {},
                render: (_: unknown, record: EditableItem) => {
                  const available = record.available_total ?? 0
                  return (
                    <Tooltip
                      title={
                        <span style={{ whiteSpace: 'pre-line' }}>
                          {relatedProductsTooltip(
                            record.related_products,
                            'available',
                            record.unit,
                          )}
                        </span>
                      }
                    >
                      <span
                        className="approval-sales-value"
                        style={
                          available < 0
                            ? { color: '#cf1322', fontWeight: 600 }
                            : undefined
                        }
                      >
                        {formatAvailable(available, record.unit)}
                      </span>
                    </Tooltip>
                  )
                },
              },
              {
                title: 'Покрытие',
                width: 96,
                render: (_: unknown, record: EditableItem) => {
                  if (!request) {
                    return null
                  }
                  if (record.rejected) {
                    return <Tag color="error">Отказ</Tag>
                  }
                  const stock = stockAfterApproval({
                    requestType: request.request_type,
                    autoComplete: Boolean(request.auto_complete_previous),
                    quantity: record.quantity_approved_input,
                    existingNz: record.coverage?.existing_nz ?? null,
                  })
                  const sales = groupSales(
                    record.avg_sales_client_total,
                    record.coverage?.monthly_sales,
                  )
                  const months = coverageMonths(stock, sales)
                  const level = coverageLevel(months, thresholds)
                  const groupNote =
                    (record.related_products?.length ?? 0) > 0
                      ? ' Учтены связанные артикулы.'
                      : ''
                  const lines = [
                    sales == null || sales <= 0
                      ? 'Реализации клиента по этому артикулу со склада нет.'
                      : `Реализация ${formatQuantity(sales, record.unit)} ${record.unit}/мес.${groupNote}`,
                  ]
                  if (request.request_type === 'one_time') {
                    lines.push(
                      `Перемещение ${formatQuantity(record.quantity_approved_input, record.unit)} ${record.unit}.`,
                    )
                  } else if (!request.auto_complete_previous) {
                    lines.push(
                      `Действующий норматив ${formatQuantity(record.coverage?.existing_nz, record.unit)} ${record.unit}. После утверждения ${formatQuantity(stock, record.unit)} ${record.unit}.`,
                    )
                  } else {
                    lines.push(
                      `После утверждения ${formatQuantity(stock, record.unit)} ${record.unit}.`,
                    )
                  }
                  const extra = coverageContext({
                    stock,
                    monthlySales: sales,
                    warehouseMonthlySales: groupSales(
                      record.avg_sales_product_warehouse_total,
                      record.coverage?.warehouse_monthly_sales,
                    ),
                    productMonthlySales: groupSales(
                      record.avg_sales_product_all_warehouses_total,
                      record.coverage?.product_monthly_sales,
                    ),
                    thresholds,
                  })
                  if (extra) {
                    lines.push(extra)
                  }
                  if (record.sibling_nz != null && record.sibling_nz > 0) {
                    lines.push(
                      `У других карточек группы ещё действует норматив ${formatQuantity(record.sibling_nz, record.unit)} ${record.unit}.`,
                    )
                  }
                  const label = formatCoverage(months)
                  const marked = level === 'high' || level === 'low' || level === 'none'
                  return (
                    <Space direction="vertical" size={0}>
                      <Tooltip title={lines.join(' ')}>
                        {marked ? (
                          <Tag color={level === 'high' ? 'success' : 'error'}>{label}</Tag>
                        ) : (
                          <span>{label}</span>
                        )}
                      </Tooltip>
                      {record.sibling_nz != null && record.sibling_nz > 0 ? (
                        <Typography.Text type="warning" style={{ fontSize: 12 }}>
                          Ещё {formatQuantity(record.sibling_nz, record.unit)} {record.unit} у
                          других карточек группы
                        </Typography.Text>
                      ) : null}
                    </Space>
                  )
                },
              },
              {
                width: 72,
                render: (_: unknown, record: EditableItem) => (
                  <Button
                    type="link"
                    size="small"
                    danger={!record.rejected}
                    style={{ padding: 0 }}
                    onClick={() => {
                      setEditableItems((current) =>
                        current.map((item) =>
                          item.product_code === record.product_code &&
                          item.warehouse_code === record.warehouse_code
                            ? { ...item, rejected: !item.rejected }
                            : item,
                        ),
                      )
                    }}
                  >
                    {record.rejected ? 'Вернуть' : 'Отказ'}
                  </Button>
                ),
              },
            ]}
          />
          <Input.TextArea
            rows={2}
            placeholder="Комментарий"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </Space>
      ) : null}
    </Modal>
  )
}
