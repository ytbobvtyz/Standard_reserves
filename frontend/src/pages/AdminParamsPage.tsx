import {
  Button,
  Card,
  Form,
  InputNumber,
  Modal,
  Space,
  Switch,
  Typography,
  message,
} from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { adminApi } from '../api/admin'
import { getApiErrorMessage } from '../api/client'
import type { SystemParams } from '../api/types'
import { formatDateTime } from '../utils/format'

interface ParamsForm {
  category_a: number
  category_b: number
  category_c: number
  remote_warehouse: number
  pallet_multiple: boolean
  coverage_high_months: number
  coverage_low_months: number
  production_days_a: number
  production_days_b: number
  production_days_c: number
  shipment_ideal_days: number
  shipment_normal_days: number
  shipment_breach_days: number
  collection_ideal_days: number
  collection_normal_days: number
  collection_breach_days: number
}

const COEFF_CONFIRM =
  'Вы меняете коэфициент категории, это приведёт к изменению потребности на складах. Вы уверены?'

function coeffsChanged(saved: SystemParams, next: ParamsForm): boolean {
  return (
    Number(saved.category_a) !== Number(next.category_a) ||
    Number(saved.category_b) !== Number(next.category_b) ||
    Number(saved.category_c) !== Number(next.category_c) ||
    Number(saved.remote_warehouse) !== Number(next.remote_warehouse)
  )
}

export function AdminParamsPage() {
  const [form] = Form.useForm<ParamsForm>()
  const [saved, setSaved] = useState<SystemParams | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await adminApi.getParams()
      const params = data.data
      setSaved(params)
      form.setFieldsValue({
        category_a: Number(params.category_a),
        category_b: Number(params.category_b),
        category_c: Number(params.category_c),
        remote_warehouse: Number(params.remote_warehouse),
        pallet_multiple: params.pallet_multiple,
        coverage_high_months: Number(params.coverage_high_months),
        coverage_low_months: Number(params.coverage_low_months),
        production_days_a: Number(params.production_days_a),
        production_days_b: Number(params.production_days_b),
        production_days_c: Number(params.production_days_c),
        shipment_ideal_days: Number(params.shipment_ideal_days),
        shipment_normal_days: Number(params.shipment_normal_days),
        shipment_breach_days: Number(params.shipment_breach_days),
        collection_ideal_days: Number(params.collection_ideal_days),
        collection_normal_days: Number(params.collection_normal_days),
        collection_breach_days: Number(params.collection_breach_days),
      })
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Не удалось загрузить параметры'))
    } finally {
      setLoading(false)
    }
  }, [form])

  useEffect(() => {
    void load()
  }, [load])

  const persist = async (values: ParamsForm) => {
    setSaving(true)
    try {
      const { data } = await adminApi.updateParams(values)
      setSaved(data.data)
      message.success('Параметры сохранены')
    } catch (err) {
      message.error(getApiErrorMessage(err, 'Не удалось сохранить параметры'))
    } finally {
      setSaving(false)
    }
  }

  const submit = async () => {
    const values = await form.validateFields()
    if (saved && coeffsChanged(saved, values)) {
      Modal.confirm({
        title: 'Подтверждение',
        content: COEFF_CONFIRM,
        okText: 'Да',
        cancelText: 'Отмена',
        onOk: () => persist(values),
      })
      return
    }
    await persist(values)
  }

  const lastBy = saved?.last_modified_by
  const lastAt = saved?.last_modified_at

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={3}>Параметры</Typography.Title>
      <Card loading={loading}>
        <Form form={form} layout="vertical" style={{ maxWidth: 480 }}>
          <Typography.Title level={5}>Коэффициенты категорий</Typography.Title>
          <Form.Item
            name="category_a"
            label="Категория A"
            rules={[{ required: true, message: 'Укажите коэффициент' }]}
          >
            <InputNumber min={1} max={3} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="category_b"
            label="Категория B"
            rules={[{ required: true, message: 'Укажите коэффициент' }]}
          >
            <InputNumber min={1} max={3} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="category_c"
            label="Категория C"
            rules={[{ required: true, message: 'Укажите коэффициент' }]}
          >
            <InputNumber min={1} max={3} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="remote_warehouse"
            label="Удалённые склады"
            rules={[{ required: true, message: 'Укажите коэффициент' }]}
          >
            <InputNumber min={1} max={3} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="pallet_multiple"
            label="Запросы кратно паллетной норме"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Typography.Title level={5}>Покрытие запаса</Typography.Title>
          <Typography.Paragraph type="secondary">
            До первой границы включительно оборачиваемость высокая, разбор не нужен.
            Между границами запас обычный. Свыше второй границы и при отсутствии
            реализации строка требует разбора.
          </Typography.Paragraph>
          <Form.Item
            name="coverage_high_months"
            label="Высокая оборачиваемость, до (мес.)"
            rules={[{ required: true, message: 'Укажите границу' }]}
          >
            <InputNumber min={0.1} max={36} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="coverage_low_months"
            label="Требует разбора, свыше (мес.)"
            dependencies={['coverage_high_months']}
            rules={[
              { required: true, message: 'Укажите границу' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  const high = Number(getFieldValue('coverage_high_months'))
                  if (value == null || Number(value) > high) {
                    return Promise.resolve()
                  }
                  return Promise.reject(
                    new Error('Должно быть больше границы высокой оборачиваемости'),
                  )
                },
              }),
            ]}
          >
            <InputNumber min={0.1} max={36} step={0.1} precision={1} style={{ width: '100%' }} />
          </Form.Item>
          <Typography.Title level={5}>Срок производства</Typography.Title>
          <Typography.Paragraph type="secondary">
            Календарные дни от даты выдачи разнарядки, пока нет даты производства.
            До 80% срока строка зелёная, с 80% и в день нормы — оранжевая, со
            следующего дня — красная. Категория берётся с карточки продукта.
          </Typography.Paragraph>
          <Form.Item
            name="production_days_a"
            label="Категория A, дни"
            rules={[{ required: true, message: 'Укажите срок' }]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="production_days_b"
            label="Категория B, дни"
            rules={[{ required: true, message: 'Укажите срок' }]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="production_days_c"
            label="Категория C, дни"
            rules={[{ required: true, message: 'Укажите срок' }]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Typography.Title level={5}>Срок отгрузки произведённого</Typography.Title>
          <Typography.Paragraph type="secondary">
            Срок считается от даты создания ИП до сегодня, пока разнарядка в графе
            «произведено». День границы ещё входит в более мягкий цвет. Дольше
            последней границы — красное критичное нарушение.
          </Typography.Paragraph>
          <Form.Item
            name="shipment_ideal_days"
            label="Идеально до, дни"
            rules={[{ required: true, message: 'Укажите идеальный срок' }]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="shipment_normal_days"
            label="Нормально до, дни"
            dependencies={['shipment_ideal_days']}
            rules={[
              { required: true, message: 'Укажите допустимый срок' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (value > getFieldValue('shipment_ideal_days')) {
                    return Promise.resolve()
                  }
                  return Promise.reject(new Error('Должен быть больше идеального срока'))
                },
              }),
            ]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="shipment_breach_days"
            label="Некритичное нарушение до, дни"
            dependencies={['shipment_normal_days']}
            rules={[
              { required: true, message: 'Укажите границу некритичного нарушения' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (value > getFieldValue('shipment_normal_days')) {
                    return Promise.resolve()
                  }
                  return Promise.reject(new Error('Должен быть больше допустимого срока'))
                },
              }),
            ]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Typography.Title level={5}>Срок сбора в ТС</Typography.Title>
          <Typography.Paragraph type="secondary">
            Срок считается от даты создания транспортного заказа до сегодня, пока
            строка в графе «собрано». День границы ещё входит в более мягкий цвет.
            Дольше последней границы — красное критичное нарушение.
          </Typography.Paragraph>
          <Form.Item
            name="collection_ideal_days"
            label="Хорошо до, дни"
            rules={[{ required: true, message: 'Укажите хороший срок' }]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="collection_normal_days"
            label="Нормально до, дни"
            dependencies={['collection_ideal_days']}
            rules={[
              { required: true, message: 'Укажите нормальный срок' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (value > getFieldValue('collection_ideal_days')) {
                    return Promise.resolve()
                  }
                  return Promise.reject(new Error('Должен быть больше хорошего срока'))
                },
              }),
            ]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="collection_breach_days"
            label="Плохо до, дни"
            dependencies={['collection_normal_days']}
            rules={[
              { required: true, message: 'Укажите границу плохого срока' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (value > getFieldValue('collection_normal_days')) {
                    return Promise.resolve()
                  }
                  return Promise.reject(new Error('Должен быть больше нормального срока'))
                },
              }),
            ]}
          >
            <InputNumber min={1} max={365} step={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Typography.Paragraph type="secondary">
            Последнее изменение:{' '}
            {lastBy || lastAt
              ? `${lastBy ? `${lastBy.username} (${lastBy.full_name})` : '—'}, ${formatDateTime(lastAt)}`
              : 'ещё не изменялись'}
          </Typography.Paragraph>
          <Button type="primary" loading={saving} onClick={() => void submit()}>
            Сохранить
          </Button>
        </Form>
      </Card>
    </Space>
  )
}
