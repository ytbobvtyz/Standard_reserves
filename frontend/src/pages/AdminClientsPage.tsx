import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Input,
  Popconfirm,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd'
import type { ColumnsType, TableProps } from 'antd/es/table'
import type { UploadFile } from 'antd/es/upload/interface'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { clientsApi } from '../api/clients'
import { getApiErrorMessage } from '../api/client'
import { referencesApi } from '../api/references'
import type {
  ClientListItem,
  ClientUploadPreview,
  ClientUploadResult,
  DepartmentListItem,
} from '../api/types'
import {
  ClientFormModal,
  createClientFromForm,
  departmentIdFromForm,
  type ClientFormValues,
} from '../components/clients/ClientFormModal'
import { ClientMembersModal } from '../components/clients/ClientMembersModal'
import { ClientUploadPreviewModal } from '../components/clients/ClientUploadPreviewModal'
import { downloadBlob } from '../utils/download'
import { useAuthStore } from '../stores/auth'
import {
  canEditClients,
  canUploadClientsExcel,
  hasLogisticsAccess,
} from '../utils/roles'

type ClientListKind = 'all' | 'groups' | 'clients'

const NO_DEPARTMENT = '__none__'

function departmentFilterIds(selected: string[]): string[] | undefined {
  const ids = selected.filter((id) => id !== NO_DEPARTMENT)
  return ids.length > 0 ? ids : undefined
}

function clientSortParam(
  groupSort: 'ascend' | 'descend' | null,
  departmentSort: 'ascend' | 'descend' | null,
) {
  if (groupSort === 'ascend') {
    return 'group' as const
  }
  if (groupSort === 'descend') {
    return '-group' as const
  }
  if (departmentSort === 'ascend') {
    return 'department' as const
  }
  if (departmentSort === 'descend') {
    return '-department' as const
  }
  return undefined
}

const CLIENT_KIND_OPTIONS = [
  { label: 'Все', value: 'all' },
  { label: 'Только группы', value: 'groups' },
  { label: 'Только клиенты', value: 'clients' },
]

export function AdminClientsPage() {
  const user = useAuthStore((state) => state.user)
  const canEdit = canEditClients(user?.role)
  const canExcel = canUploadClientsExcel(user?.role)
  const canExport = canExcel || hasLogisticsAccess(user?.role)
  const canDelete = hasLogisticsAccess(user?.role)
  const [items, setItems] = useState<ClientListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<ClientListKind>('all')
  const [groupIds, setGroupIds] = useState<string[]>([])
  const [groupSort, setGroupSort] = useState<'ascend' | 'descend' | null>(null)
  const [departmentIds, setDepartmentIds] = useState<string[]>([])
  const [departmentSort, setDepartmentSort] = useState<'ascend' | 'descend' | null>(null)
  const [groupOptions, setGroupOptions] = useState<ClientListItem[]>([])
  const [loading, setLoading] = useState(false)
  const [departments, setDepartments] = useState<DepartmentListItem[]>([])
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<ClientListItem | null>(null)
  const [membersOf, setMembersOf] = useState<ClientListItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploadResult, setUploadResult] = useState<ClientUploadResult | null>(null)
  const [preview, setPreview] = useState<ClientUploadPreview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [uploadFile, setUploadFile] = useState<File | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await clientsApi.list({
        q: query || undefined,
        include_inactive: true,
        is_group: kind === 'all' ? undefined : kind === 'groups',
        group_id: groupIds.length > 0 ? groupIds : undefined,
        department_id: departmentFilterIds(departmentIds),
        no_department: departmentIds.includes(NO_DEPARTMENT) || undefined,
        sort: clientSortParam(groupSort, departmentSort),
        page,
        limit: 20,
      })
      setItems(data.data)
      setTotal(data.meta?.total ?? data.data.length)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось загрузить клиентов'))
    } finally {
      setLoading(false)
    }
  }, [query, page, kind, groupIds, groupSort, departmentIds, departmentSort])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void clientsApi
      .list({ is_group: true, include_inactive: true, limit: 200 })
      .then(({ data }) => setGroupOptions(data.data))
      .catch(() => setGroupOptions([]))
  }, [])

  useEffect(() => {
    void referencesApi
      .getDepartments({ is_active: true })
      .then(({ data }) => setDepartments(data.data))
      .catch(() => setDepartments([]))
  }, [])

  const createClient = async (values: ClientFormValues) => {
    setSaving(true)
    try {
      await createClientFromForm(values, 'create-admin')
      message.success('Клиент создан')
      setCreateOpen(false)
      await load()
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Не удалось создать клиента')
    } finally {
      setSaving(false)
    }
  }

  const saveClient = async (values: ClientFormValues) => {
    if (!editing) {
      return
    }
    setSaving(true)
    try {
      await clientsApi.update(editing.id, {
        name: values.name.trim(),
        kpp: values.kpp?.trim() || null,
        is_active: Boolean(values.is_active),
        department_id: departmentIdFromForm(values.department_id),
        ...(editing.is_group ? {} : { group_id: values.group_id ?? null }),
      })
      message.success('Клиент обновлён')
      setEditing(null)
      await load()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось обновить клиента'))
    } finally {
      setSaving(false)
    }
  }

  const removeClient = async (id: string) => {
    try {
      await clientsApi.remove(id)
      message.success('Клиент удалён')
      await load()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось удалить клиента'))
    }
  }

  const downloadTemplate = async () => {
    try {
      const { data } = await clientsApi.downloadTemplate()
      downloadBlob(data, 'clients-template.xlsx')
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось скачать шаблон'))
    }
  }

  const exportExcel = async () => {
    try {
      const { data } = await clientsApi.exportExcel()
      downloadBlob(data, 'clients.xlsx')
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось выгрузить клиентов'))
    }
  }

  const previewExcel = async () => {
    if (!uploadFile) {
      message.error('Выберите Excel-файл')
      return
    }
    setPreviewing(true)
    try {
      const { data } = await clientsApi.preview(uploadFile)
      setPreview(data.data)
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось проверить файл'))
    } finally {
      setPreviewing(false)
    }
  }

  const confirmUpload = async () => {
    if (!uploadFile) {
      message.error('Выберите Excel-файл')
      return
    }
    setUploading(true)
    try {
      const { data } = await clientsApi.upload(uploadFile)
      setUploadResult(data.data)
      setPreview(null)
      setFileList([])
      setUploadFile(null)
      message.success(data.data.message)
      await load()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось загрузить файл'))
    } finally {
      setUploading(false)
    }
  }

  const columns: ColumnsType<ClientListItem> = [
    {
      title: 'КССС',
      dataIndex: 'client_code',
      width: 140,
      render: (value: number, record) => (record.is_group ? '—' : value),
    },
    {
      title: 'ИНН',
      dataIndex: 'inn',
      width: 140,
      render: (value: string, record) => (record.is_group ? '—' : value),
    },
    {
      title: 'Наименование',
      dataIndex: 'name',
      render: (value: string, record) => (
        <Space size={4} wrap>
          <span>{value}</span>
          {record.is_group ? <Tag>Группа</Tag> : null}
        </Space>
      ),
    },
    {
      title: 'Группа',
      dataIndex: 'group_name',
      key: 'group_name',
      width: 220,
      render: (value?: string | null) => value || '—',
      filters: groupOptions.map((group) => ({ text: group.name, value: group.id })),
      filterSearch: true,
      filteredValue: groupIds,
      sorter: true,
      sortOrder: groupSort,
    },
    { title: 'КПП', dataIndex: 'kpp', width: 120, render: (value?: string | null) => value || '—' },
    {
      title: 'Управление продаж',
      dataIndex: 'department_name',
      key: 'department_name',
      render: (value?: string | null) => value || 'Без управления',
      filters: [
        { text: 'Без управления', value: NO_DEPARTMENT },
        ...departments.map((item) => ({ text: item.name, value: item.id })),
      ],
      filterSearch: true,
      filteredValue: departmentIds,
      sorter: true,
      sortOrder: departmentSort,
    },
    {
      title: 'Статус',
      dataIndex: 'is_active',
      width: 120,
      render: (value: boolean) => (
        <Tag color={value ? 'green' : 'default'}>{value ? 'Активен' : 'Неактивен'}</Tag>
      ),
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 200,
      render: (_value, record) => {
        return (
          <Space>
            <Link to={`/analytics/client/${record.id}`} aria-label={`Аналитика ${record.name}`}>
              Аналитика
            </Link>
            {record.is_group && canEdit ? (
              <Button type="link" onClick={() => setMembersOf(record)}>
                Участники
              </Button>
            ) : null}
            {record.is_system || !canEdit ? null : (
            <Button
              type="text"
              aria-label={`Изменить ${record.name}`}
              icon={<EditOutlined aria-hidden />}
              onClick={() => setEditing(record)}
            />
            )}
            {!record.is_system && canDelete ? (
              <Popconfirm
                title={`Удалить «${record.name}»?`}
                okText="Удалить"
                cancelText="Отмена"
                okButtonProps={{ danger: true }}
                onConfirm={() => void removeClient(record.id)}
              >
                <Button
                  type="text"
                  danger
                  aria-label={`Удалить ${record.name}`}
                  icon={<DeleteOutlined aria-hidden />}
                />
              </Popconfirm>
            ) : null}
          </Space>
        )
      },
    },
  ]

  const onTableChange: TableProps<ClientListItem>['onChange'] = (
    pagination,
    filters,
    sorter,
  ) => {
    const nextIds = (filters.group_name ?? []).map(String)
    const nextDepartments = (filters.department_name ?? []).map(String)
    const currentSorter = Array.isArray(sorter) ? sorter[0] : sorter
    const columnKey = String(currentSorter?.columnKey ?? currentSorter?.field ?? '')
    const order = currentSorter?.order ?? null
    const nextGroupSort = columnKey === 'group_name' ? order : null
    const nextDepartmentSort = columnKey === 'department_name' ? order : null
    const sameIds = nextIds.join() === groupIds.join()
    const sameDepartments = nextDepartments.join() === departmentIds.join()
    const sameSort = nextGroupSort === groupSort && nextDepartmentSort === departmentSort
    setGroupIds(nextIds)
    setDepartmentIds(nextDepartments)
    setGroupSort(nextGroupSort)
    setDepartmentSort(nextDepartmentSort)
    if (!sameIds || !sameDepartments || !sameSort) {
      setPage(1)
      return
    }
    if (pagination.current && pagination.current !== page) {
      setPage(pagination.current)
    }
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={3}>Клиенты</Typography.Title>
      <Space wrap>
        <Segmented
          aria-label="Какие клиенты показать"
          value={kind}
          options={CLIENT_KIND_OPTIONS}
          onChange={(value) => {
            setKind(value as ClientListKind)
            setPage(1)
          }}
        />
        <Input.Search
          allowClear
          placeholder="КССС, ИНН или название"
          style={{ width: 320 }}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onSearch={(value) => {
            setPage(1)
            setQuery(value.trim())
          }}
        />
        {canEdit ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            Создать
          </Button>
        ) : null}
        {canExport ? (
          <Button icon={<DownloadOutlined />} onClick={() => void exportExcel()}>
            Выгрузить в Excel
          </Button>
        ) : null}
        {canExcel ? (
          <Button icon={<DownloadOutlined />} onClick={() => void downloadTemplate()}>
            Скачать шаблон
          </Button>
        ) : null}
      </Space>
      {canExcel ? (
      <Space wrap>
        <Upload
          accept=".xlsx"
          maxCount={1}
          fileList={fileList}
          beforeUpload={(file) => {
            setUploadFile(file)
            setPreview(null)
            return false
          }}
          onChange={({ fileList: next }) => {
            const list = next.slice(-1)
            setFileList(list)
            if (list.length === 0) {
              setUploadFile(null)
            }
            setPreview(null)
          }}
        >
          <Button icon={<UploadOutlined />}>Выбрать Excel</Button>
        </Upload>
        <Button
          loading={previewing}
          disabled={uploadFile == null}
          onClick={() => void previewExcel()}
        >
          Проверить файл
        </Button>
      </Space>
      ) : null}
      {uploadResult ? (
        <Alert
          type={uploadResult.errors > 0 ? 'warning' : 'success'}
          message={`Загружено ${uploadResult.created}, ошибок ${uploadResult.errors}`}
          description={
            uploadResult.error_details.length > 0
              ? uploadResult.error_details
                  .map((item) => `Строка ${item.row}: ${item.message}`)
                  .join('\n')
              : undefined
          }
        />
      ) : null}
      <Table
        rowKey="id"
        loading={loading}
        dataSource={items}
        columns={columns}
        onChange={onTableChange}
        pagination={{
          current: page,
          pageSize: 20,
          total,
          showSizeChanger: false,
        }}
      />
      <ClientUploadPreviewModal
        preview={preview}
        fileName={fileList[0]?.name}
        confirming={uploading}
        onCancel={() => setPreview(null)}
        onConfirm={() => void confirmUpload()}
      />
      <ClientFormModal
        open={createOpen}
        mode="create-admin"
        canCreate={canEdit}
        departments={departments}
        confirmLoading={saving}
        onCancel={() => setCreateOpen(false)}
        onSubmit={createClient}
      />
      <ClientFormModal
        open={editing != null}
        mode="edit"
        client={editing}
        canCreate={canEdit}
        departments={departments}
        confirmLoading={saving}
        onCancel={() => setEditing(null)}
        onSubmit={saveClient}
      />
      <ClientMembersModal
        group={membersOf}
        onClose={() => setMembersOf(null)}
        onSaved={() => void load()}
      />
    </Space>
  )
}
