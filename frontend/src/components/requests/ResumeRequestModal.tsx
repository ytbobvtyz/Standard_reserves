import { Checkbox, Input, InputNumber, Modal, Space, Table, Typography, message } from 'antd'
import { useEffect, useState } from 'react'
import { getApiErrorMessage } from '../../api/client'
import { referencesApi } from '../../api/references'
import { requestsApi } from '../../api/requests'
import type { RequestDetail, RequestItemDetail } from '../../api/types'
import { isExactPalletMultiple } from '../../utils/pallet'

interface ResumeLine {
  key: string
  productCode: number
  warehouseCode: number
  label: string
  warehouseName: string
  unit: RequestItemDetail['unit']
  ceiling: number
  quantity: number
  palletQty: number | null
  weightKg: number
  removed: boolean
}

function ceilingOf(item: RequestItemDetail): number {
  return item.quantity_approved ?? item.quantity_requested
}

function linesFrom(request: RequestDetail): ResumeLine[] {
  return request.items.map((item) => ({
    key: item.id,
    productCode: item.product.code,
    warehouseCode: item.warehouse.code,
    label: `${item.product.code} ${item.product.name}`,
    warehouseName: item.warehouse.name,
    unit: item.unit,
    ceiling: ceilingOf(item),
    quantity: ceilingOf(item),
    palletQty: item.product.pallet_qty ?? null,
    weightKg: item.product.weight_kg,
    removed: false,
  }))
}

interface ResumeRequestModalProps {
  request: RequestDetail | null
  onClose: () => void
  onDone: () => void
}

export function ResumeRequestModal({ request, onClose, onDone }: ResumeRequestModalProps) {
  const [comment, setComment] = useState('')
  const [lines, setLines] = useState<ResumeLine[]>([])
  const [palletMultiple, setPalletMultiple] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!request) {
      return
    }
    setComment('')
    setLines(linesFrom(request))
    void referencesApi
      .getParams()
      .then((response) => setPalletMultiple(response.data.data.pallet_multiple))
      .catch(() => setPalletMultiple(false))
  }, [request])

  const updateLine = (key: string, patch: Partial<ResumeLine>) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )
  }

  const lineError = (line: ResumeLine): string | null => {
    if (line.removed) {
      return null
    }
    if (!(line.quantity > 0) || line.quantity > line.ceiling) {
      return 'Количество можно только уменьшить'
    }
    if (
      palletMultiple &&
      line.quantity !== line.ceiling &&
      !isExactPalletMultiple(line.quantity, line.palletQty, line.unit, line.weightKg)
    ) {
      return 'Количество должно быть кратно поддону'
    }
    return null
  }

  const submit = async () => {
    if (!request) {
      return
    }
    if (!comment.trim()) {
      message.error('Комментарий обязателен при возобновлении')
      return
    }
    const kept = lines.filter((line) => !line.removed)
    if (kept.length === 0) {
      message.error('Должна остаться хотя бы одна позиция')
      return
    }
    const invalid = lines.map(lineError).find((error) => error)
    if (invalid) {
      message.error(invalid)
      return
    }
    setSubmitting(true)
    try {
      await requestsApi.resume(request.id, {
        comment: comment.trim(),
        items: kept.map((line) => ({
          product_code: line.productCode,
          warehouse_code: line.warehouseCode,
          quantity: line.quantity,
        })),
      })
      message.success('Запрос отправлен на согласование')
      onDone()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось возобновить запрос'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="Возобновить запрос"
      open={Boolean(request)}
      onCancel={onClose}
      okText="Отправить"
      confirmLoading={submitting}
      onOk={() => void submit()}
      width={760}
      destroyOnHidden
    >
      {request ? (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text>
            Срок действия: {request.expiry_date ?? '—'}
          </Typography.Text>
          <Table
            size="small"
            pagination={false}
            rowKey="key"
            dataSource={lines}
            columns={[
              { title: 'Позиция', dataIndex: 'label' },
              { title: 'Склад', dataIndex: 'warehouseName' },
              {
                title: 'Было',
                dataIndex: 'ceiling',
                width: 90,
              },
              {
                title: 'Количество',
                width: 140,
                render: (_, line) => (
                  <InputNumber
                    min={0}
                    max={line.ceiling}
                    value={line.quantity}
                    disabled={line.removed}
                    style={{ width: '100%' }}
                    onChange={(value) =>
                      updateLine(line.key, { quantity: Number(value ?? 0) })
                    }
                  />
                ),
              },
              {
                title: 'Снять',
                width: 80,
                render: (_, line) => (
                  <Checkbox
                    checked={line.removed}
                    onChange={(event) =>
                      updateLine(line.key, { removed: event.target.checked })
                    }
                  />
                ),
              },
            ]}
          />
          {palletMultiple ? (
            <Typography.Text type="secondary">
              Новое количество должно быть кратно поддону. Текущее можно оставить.
            </Typography.Text>
          ) : null}
          <Input.TextArea
            rows={3}
            value={comment}
            placeholder="Комментарий"
            onChange={(event) => setComment(event.target.value)}
          />
        </Space>
      ) : null}
    </Modal>
  )
}
