import { DownloadOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Modal, Space, Typography, message } from 'antd'
import { useRef, useState, type ChangeEvent } from 'react'
import { getApiErrorDetails, getApiErrorMessage } from '../../api/client'
import { requestsApi } from '../../api/requests'
import type {
  DraftItemExportInput,
  DraftItemImportRow,
  DraftItemsImportResult,
  RequestType,
} from '../../api/types'
import { downloadBlob, filenameFromContentDisposition } from '../../utils/download'

export const REPLACE_ITEMS_NOTE =
  'Клиент, тип, срок и комментарий не изменятся.'

interface RequestItemsExcelActionsProps {
  requestType: RequestType
  items: DraftItemExportInput[]
  onApply: (items: DraftItemImportRow[]) => Promise<void> | void
}

export function RequestItemsExcelActions({
  requestType,
  items,
  onApply,
}: RequestItemsExcelActionsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState<DraftItemsImportResult | null>(null)
  const [rowErrors, setRowErrors] = useState<Array<{ row: number; message: string }>>(
    [],
  )

  const exportFile = async () => {
    setExporting(true)
    try {
      const { data, headers } = await requestsApi.exportDraftItems({
        request_type: requestType,
        items,
      })
      const filename =
        filenameFromContentDisposition(headers['content-disposition']) ??
        `request_items_${new Date().toISOString().slice(0, 10)}.xlsx`
      downloadBlob(data, filename)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось выгрузить позиции'))
    } finally {
      setExporting(false)
    }
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    setImporting(true)
    try {
      const { data } = await requestsApi.importDraftItems(file, requestType)
      setPending(data.data)
    } catch (error) {
      const details = getApiErrorDetails(error).flatMap((item) =>
        typeof item.row === 'number' ? [{ row: item.row, message: item.message }] : [],
      )
      if (details.length > 0) {
        setRowErrors(details)
      } else {
        message.error(getApiErrorMessage(error, 'Не удалось прочитать файл'))
      }
    } finally {
      setImporting(false)
    }
  }

  const apply = async () => {
    if (!pending) {
      return
    }
    setConfirming(true)
    try {
      await onApply(pending.items)
      message.success('Позиции заменены')
      setPending(null)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось заменить позиции'))
    } finally {
      setConfirming(false)
    }
  }

  return (
    <>
      <Space wrap>
        <Button
          icon={<DownloadOutlined />}
          loading={exporting}
          onClick={() => void exportFile()}
        >
          Выгрузить позиции
        </Button>
        <Button
          icon={<UploadOutlined />}
          loading={importing}
          onClick={() => inputRef.current?.click()}
        >
          Загрузить позиции
        </Button>
      </Space>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label="Файл позиций Excel"
        style={{ display: 'none' }}
        onChange={(event) => void onFile(event)}
      />
      <Modal
        open={pending != null}
        title="Заменить позиции"
        okText="Заменить"
        cancelText="Отмена"
        confirmLoading={confirming}
        onOk={() => void apply()}
        onCancel={() => setPending(null)}
      >
        <Space direction="vertical" size="small">
          <Typography.Text>
            Текущие позиции будут заменены на {pending?.items.length ?? 0} из файла.{' '}
            {REPLACE_ITEMS_NOTE}
          </Typography.Text>
          {pending?.warnings.map((warning) => (
            <Typography.Text key={`${warning.row}-${warning.message}`} type="warning">
              Строка {warning.row}: {warning.message}
            </Typography.Text>
          ))}
        </Space>
      </Modal>
      <Modal
        open={rowErrors.length > 0}
        title="Файл не загружен"
        footer={
          <Button type="primary" onClick={() => setRowErrors([])}>
            Закрыть
          </Button>
        }
        onCancel={() => setRowErrors([])}
      >
        <Space direction="vertical" size="small">
          {rowErrors.map((error) => (
            <Typography.Text key={`${error.row}-${error.message}`}>
              Строка {error.row}: {error.message}
            </Typography.Text>
          ))}
        </Space>
      </Modal>
    </>
  )
}
