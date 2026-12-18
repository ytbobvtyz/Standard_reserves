import {
  Button,
  Card,
  DatePicker,
  Descriptions,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tabs,
  Timeline,
  Tooltip,
  Typography,
  message,
} from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import type { Dayjs } from 'dayjs'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../api/client'
import { ClientAutocomplete } from '../components/clients/ClientAutocomplete'
import { requestsApi } from '../api/requests'
import type {
  OverlappingRequestRef,
  RequestDetail,
  RequestHistoryEntry,
  RequestItemDetail,
  RequestItemHistoryEntry,
} from '../api/types'
import {
  OverlappingNormativesNotice,
  SendNormativeModal,
} from '../components/requests/OverlappingNormatives'
import { RequestItemsExcelActions } from '../components/requests/RequestItemsExcelActions'
import { ResumeRequestModal } from '../components/requests/ResumeRequestModal'
import { StatusBadge } from '../components/common/StatusBadge'
import { useAuthStore } from '../stores/auth'
import { hasLogisticsAccess } from '../utils/roles'
import {
  ACTIVE_EXPIRY_HINT,
  EXPIRY_HINT,
  expiryDecreaseError,
  maxExpiryDate,
  minExpiryDate,
} from '../utils/expiryDate'
import { formatDateTime, formatInitiator } from '../utils/format'
import {
  categoryLabel,
  distanceLabel,
  formatRequirementQty,
  requirementTooltip,
} from '../utils/requirement'
import { downloadBlob, filenameFromContentDisposition } from '../utils/download'
import { canDeleteByStatus, DELETE_CONFIRM } from '../utils/requestActions'

const TYPE_LABEL: Record<string, string> = {
  normative: 'Нормативный запас',
  one_time: 'Разовое перемещение',
}

const HISTORY_LABEL: Record<string, string> = {
  created: 'Создан',
  submitted: 'Отправлен на согласование',
  approve: 'Утвержден',
  reject: 'Отклонен',
  edit: 'Отредактирован',
  pp_reviewed: 'Рассмотрен ПП',
  economy_reviewed: 'Рассмотрен экономистом',
  executed: 'Исполнен',
  resume: 'Возобновлён',
  expired: 'Истёк',
}

const FIELD_LABEL: Record<string, string> = {
  quantity_requested: 'Запрошенное количество',
  quantity_approved: 'Утвержденное количество',
  rejected: 'Отказ',
  withdrawn: 'Позиция снята',
}

function formatHistoryValue(fieldName: string, value: number | null): string {
  if (fieldName === 'rejected') {
    return value === 1 ? 'Отказано' : 'В согласовании'
  }
  if (fieldName === 'withdrawn') {
    return value === 1 ? 'Снята' : 'В запросе'
  }
  if (value == null) {
    return '—'
  }
  return String(value)
}

function historyRowClass(row: RequestItemHistoryEntry): string {
  const role = row.changed_by.role
  if (role !== 'pp' && role !== 'economist') {
    return ''
  }
  if (row.field_name === 'rejected' && Number(row.new_value) === 1) {
    return 'history-row-rejected'
  }
  if (
    (row.field_name === 'quantity_approved' ||
      row.field_name === 'quantity_requested') &&
    row.old_value !== row.new_value
  ) {
    return 'history-row-quantity'
  }
  return ''
}

function historyTitle(entry: RequestHistoryEntry): string {
  const action = HISTORY_LABEL[entry.action] ?? entry.action
  return entry.user_name ? `${action} (${entry.user_name})` : action
}

export function RequestDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [request, setRequest] = useState<RequestDetail | null>(null)
  const [itemHistory, setItemHistory] = useState<RequestItemHistoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [expiryModalOpen, setExpiryModalOpen] = useState(false)
  const [expiryDraft, setExpiryDraft] = useState<Dayjs | null>(null)
  const [savingExpiry, setSavingExpiry] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [overlaps, setOverlaps] = useState<OverlappingRequestRef[]>([])
  const [sendOpen, setSendOpen] = useState(false)
  const [resumeOpen, setResumeOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    if (!id) {
      return
    }
    setLoading(true)
    try {
      const { data } = await requestsApi.get(id)
      setRequest(data.data)
      try {
        const historyResp = await requestsApi.getHistory(id)
        setItemHistory(historyResp.data.data)
      } catch {
        setItemHistory([])
      }
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось загрузить запрос'))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (
      !request ||
      request.request_type !== 'normative' ||
      !request.client_id ||
      request.items.length === 0
    ) {
      setOverlaps([])
      return
    }
    let cancelled = false
    void requestsApi
      .overlapping({
        client_id: request.client_id,
        exclude_request_id: request.id,
        items: request.items.map((item) => ({
          product_code: item.product.code,
          warehouse_code: item.warehouse.code,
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

  const canExport = user?.role === 'commercial' || hasLogisticsAccess(user?.role)

  const exportExcel = async () => {
    if (!id) {
      return
    }
    setExporting(true)
    try {
      const { data, headers } = await requestsApi.exportExcel([id])
      const filename =
        filenameFromContentDisposition(headers['content-disposition']) ??
        `requests_export_${new Date().toISOString().slice(0, 10)}.xlsx`
      downloadBlob(data, filename)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось выгрузить запрос'))
    } finally {
      setExporting(false)
    }
  }

  const isOwner = Boolean(request && user && request.initiator.id === user.id)
  const isDraft = request?.status === 'draft'
  const canDelete = Boolean(isOwner && request && canDeleteByStatus(request.status))
  const canChangeActiveExpiry =
    request?.request_type === 'normative' &&
    request.status === 'active' &&
    user?.role !== 'guest'
  const canEditExpiry =
    request?.request_type === 'normative' &&
    ((user?.role === 'pp' && request?.status === 'pp_approved') ||
      (user?.role === 'economist' && request?.status === 'economy_check'))

  const sendDraft = async (completePrevious: boolean) => {
    if (!id) {
      return
    }
    setSubmitting(true)
    try {
      await requestsApi.submit(id, completePrevious)
      message.success('Запрос отправлен на согласование')
      setSendOpen(false)
      await load()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось отправить запрос'))
    } finally {
      setSubmitting(false)
    }
  }

  const submit = async () => {
    if (
      request?.request_type === 'normative' &&
      request.client_id &&
      request.items.length > 0
    ) {
      try {
        const { data } = await requestsApi.overlapping({
          client_id: request.client_id,
          exclude_request_id: request.id,
          items: request.items.map((item) => ({
            product_code: item.product.code,
            warehouse_code: item.warehouse.code,
          })),
        })
        setOverlaps(data.data.requests)
        if (data.data.requests.length > 0) {
          setSendOpen(true)
          return
        }
      } catch (error) {
        message.error(getApiErrorMessage(error, 'Не удалось проверить нормативы'))
        return
      }
    }
    await sendDraft(false)
  }

  const remove = async () => {
    if (!id) {
      return
    }
    try {
      await requestsApi.remove(id)
      message.success('Запрос удален')
      navigate('/requests/my')
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось удалить запрос'))
    }
  }

  const openExpiryModal = () => {
    setExpiryDraft(request?.expiry_date ? dayjs(request.expiry_date) : dayjs())
    setExpiryModalOpen(true)
  }

  const saveExpiry = async () => {
    if (!id || !request || !expiryDraft) {
      return
    }
    const error = expiryDecreaseError(expiryDraft, request.expiry_date)
    if (error) {
      message.error(error)
      return
    }
    setSavingExpiry(true)
    try {
      await requestsApi.updateExpiry(id, expiryDraft.format('YYYY-MM-DD'))
      message.success('Срок действия обновлен')
      setExpiryModalOpen(false)
      await load()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось изменить дату'))
    } finally {
      setSavingExpiry(false)
    }
  }

  if (!request) {
    return (
      <Typography.Text type="secondary">
        {loading ? 'Загрузка...' : 'Запрос не найден'}
      </Typography.Text>
    )
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Space>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Запрос {request.id.slice(0, 8)}
          </Typography.Title>
          <StatusBadge status={request.status} />
        </Space>
        <Space>
          {canExport ? (
            <Button
              icon={<DownloadOutlined />}
              loading={exporting}
              onClick={() => void exportExcel()}
            >
              Выгрузить в Excel
            </Button>
          ) : null}
          {isOwner && isDraft ? (
            <Button
              type="primary"
              loading={submitting}
              onClick={() => void submit()}
            >
              Отправить на согласование
            </Button>
          ) : null}
          {canChangeActiveExpiry ? (
            <Button onClick={openExpiryModal}>Изменить дату</Button>
          ) : null}
          {request.can_resume ? (
            <Button onClick={() => setResumeOpen(true)}>Возобновить</Button>
          ) : null}
          {canDelete ? (
            <Popconfirm title={DELETE_CONFIRM} onConfirm={() => void remove()}>
              <Button danger>Удалить</Button>
            </Popconfirm>
          ) : null}
        </Space>
      </Space>
      {request.request_type === 'normative' &&
      (request.auto_complete_previous || overlaps.length > 0) ? (
        <OverlappingNormativesNotice
          mode={request.auto_complete_previous ? 'complete' : 'increase'}
          requests={overlaps}
        />
      ) : null}
      <Card loading={loading}>
        <Descriptions column={2} bordered size="small">
          <Descriptions.Item label="Тип">
            {TYPE_LABEL[request.request_type] ?? request.request_type}
          </Descriptions.Item>
          <Descriptions.Item label="Клиент">
            {isOwner && isDraft && request.client_id ? (
              <ClientAutocomplete
                selectGroup={request.request_type === 'normative'}
                value={request.client_id}
                onChange={(clientId) => {
                  if (!clientId || clientId === request.client_id || !id) {
                    return
                  }
                  void requestsApi
                    .update(id, { client_id: clientId })
                    .then(() => load())
                    .catch((error) => {
                      message.error(getApiErrorMessage(error, 'Не удалось сменить клиента'))
                    })
                }}
              />
            ) : (
              request.client_name
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Инициатор">
            {formatInitiator(
              request.initiator.full_name,
              request.department_name ?? request.initiator.department,
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Создан">
            {new Date(request.created_at).toLocaleString('ru-RU')}
          </Descriptions.Item>
          <Descriptions.Item label="Срок действия">
            {request.request_type === 'normative' ? (
              <Space direction="vertical" size={0}>
                <DatePicker
                  value={request.expiry_date ? dayjs(request.expiry_date) : null}
                  disabled={!canEditExpiry}
                  disabledDate={(current) =>
                    Boolean(
                      current &&
                        (current.isBefore(minExpiryDate(request.created_at), 'day') ||
                          current.isAfter(maxExpiryDate(request.created_at), 'day')),
                    )
                  }
                  format="DD.MM.YYYY"
                />
                <Typography.Text type="secondary">{EXPIRY_HINT}</Typography.Text>
                {canEditExpiry ? (
                  <Typography.Text type="secondary">
                    Изменить срок можно в окне согласования
                  </Typography.Text>
                ) : null}
              </Space>
            ) : (
              '—'
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Комментарий">
            {request.initiator_comment || '—'}
          </Descriptions.Item>
          {request.request_type === 'one_time' ? (
            <>
              <Descriptions.Item label="Номер разнарядки">
                {request.order_number || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Комментарий логиста">
                {request.executed_comment || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Дата исполнения">
                {formatDateTime(request.executed_at)}
              </Descriptions.Item>
            </>
          ) : null}
        </Descriptions>
      </Card>
      <Card
        title="Позиции"
        extra={
          isOwner && isDraft && request ? (
            <RequestItemsExcelActions
              requestType={request.request_type === 'one_time' ? 'one_time' : 'normative'}
              items={request.items.map((item) => ({
                product_code: item.product.code,
                warehouse_code: item.warehouse.code,
                quantity_requested: item.quantity_requested,
                unit: item.unit === 'т' ? 'т' : 'шт',
              }))}
              onApply={async (rows) => {
                if (!id) {
                  return
                }
                await requestsApi.update(id, {
                  items: rows.map((row) => ({
                    product_code: row.product_code,
                    warehouse_code: row.warehouse_code,
                    quantity_requested: row.quantity_requested,
                    unit: row.unit,
                  })),
                })
                await load()
              }}
            />
          ) : null
        }
      >
        <Table
          rowKey="id"
          pagination={false}
          dataSource={request.items}
          columns={[
            {
              title: 'Артикул',
              dataIndex: ['product', 'code'],
              width: 110,
            },
            { title: 'Название', dataIndex: ['product', 'name'] },
            { title: 'Склад', dataIndex: ['warehouse', 'name'] },
            { title: 'Количество', dataIndex: 'quantity_requested', width: 110 },
            {
              title: 'Утверждено',
              dataIndex: 'quantity_approved',
              width: 160,
              render: (value: number | null, item: RequestItemDetail) => {
                if (item.rejected) {
                  return 'Отказ'
                }
                if (value == null) {
                  return '—'
                }
                return `Утверждено: ${value}`
              },
            },
            { title: 'Ед.', dataIndex: 'unit', width: 70 },
            ...(request.request_type !== 'one_time'
              ? [
                  {
                    title: 'Категория',
                    width: 110,
                    render: (_: unknown, item: RequestItemDetail) =>
                      categoryLabel(item.product.category),
                  },
                  {
                    title: 'Удалённость',
                    width: 120,
                    render: (_: unknown, item: RequestItemDetail) =>
                      distanceLabel(item.long_distance ?? item.warehouse.long_distance),
                  },
                  {
                    title: 'Потребность',
                    width: 140,
                    render: (_: unknown, item: RequestItemDetail) => {
                      if (item.rejected) {
                        return 'Отказ'
                      }
                      const qty = item.quantity_approved ?? item.quantity_requested
                      const longDistance = item.long_distance ?? item.warehouse.long_distance
                      const value = item.requirement
                      return (
                        <Tooltip
                          title={requirementTooltip(
                            qty,
                            item.unit,
                            item.product.category,
                            longDistance,
                          )}
                        >
                          <span>
                            {formatRequirementQty(value ?? qty)} {item.unit}
                          </span>
                        </Tooltip>
                      )
                    },
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <Tabs
        items={[
          {
            key: 'approval-history',
            label: 'История согласования',
            children: (
              <Timeline
                items={(request.history ?? []).map((entry) => ({
                  children: (
                    <Space direction="vertical" size={0}>
                      <Typography.Text>
                        {new Date(entry.timestamp).toLocaleString('ru-RU')} —{' '}
                        {historyTitle(entry)}
                      </Typography.Text>
                      {entry.comment ? (
                        <Typography.Text type="secondary">{entry.comment}</Typography.Text>
                      ) : null}
                    </Space>
                  ),
                }))}
              />
            ),
          },
          {
            key: 'item-history',
            label: 'История изменений',
            children: (
              <Table
                rowKey={(row) => `${row.item_id}-${row.field_name}-${row.changed_at}`}
                pagination={false}
                dataSource={itemHistory}
                rowClassName={historyRowClass}
                locale={{ emptyText: 'Изменений позиций нет' }}
                columns={[
                  {
                    title: 'Позиция',
                    render: (_: unknown, row: RequestItemHistoryEntry) =>
                      `${row.product_code} ${row.product_name}, ${row.warehouse_name}`,
                  },
                  {
                    title: 'Поле',
                    dataIndex: 'field_name',
                    render: (value: string) => FIELD_LABEL[value] ?? value,
                  },
                  {
                    title: 'Было',
                    dataIndex: 'old_value',
                    width: 120,
                    render: (value: number | null, row: RequestItemHistoryEntry) =>
                      formatHistoryValue(row.field_name, value),
                  },
                  {
                    title: 'Стало',
                    dataIndex: 'new_value',
                    width: 120,
                    render: (value: number | null, row: RequestItemHistoryEntry) =>
                      formatHistoryValue(row.field_name, value),
                  },
                  {
                    title: 'Кто изменил',
                    dataIndex: ['changed_by', 'full_name'],
                  },
                  {
                    title: 'Когда',
                    dataIndex: 'changed_at',
                    render: (value: string) =>
                      new Date(value).toLocaleString('ru-RU'),
                  },
                  {
                    title: 'Комментарий',
                    dataIndex: 'comment',
                    render: (value: string | null) => value || '—',
                  },
                ]}
              />
            ),
          },
        ]}
      />
      <Modal
        title="Изменить дату"
        open={expiryModalOpen}
        onCancel={() => setExpiryModalOpen(false)}
        onOk={() => void saveExpiry()}
        okText="Сохранить"
        confirmLoading={savingExpiry}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <DatePicker
            style={{ width: '100%' }}
            value={expiryDraft}
            disabledDate={(current) =>
              Boolean(
                current &&
                  (current.isBefore(dayjs(), 'day') ||
                    (request.expiry_date &&
                      current.isAfter(dayjs(request.expiry_date), 'day'))),
              )
            }
            format="DD.MM.YYYY"
            onChange={(value) => setExpiryDraft(value)}
          />
          <Typography.Text type="secondary">{ACTIVE_EXPIRY_HINT}</Typography.Text>
        </Space>
      </Modal>
      <ResumeRequestModal
        request={resumeOpen ? request : null}
        onClose={() => setResumeOpen(false)}
        onDone={() => {
          setResumeOpen(false)
          void load()
        }}
      />
      <SendNormativeModal
        open={sendOpen}
        requests={overlaps}
        confirmLoading={submitting}
        onCancel={() => setSendOpen(false)}
        onSubmit={(completePrevious) => void sendDraft(completePrevious)}
      />
    </Space>
  )
}
