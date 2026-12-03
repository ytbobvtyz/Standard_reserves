import { Select, Space, Spin, Tag } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clientsApi } from '../../api/clients'
import type { ClientListItem } from '../../api/types'

interface ClientAutocompleteProps {
  value?: string
  onChange?: (id: string | undefined) => void
  disabled?: boolean
  pinned?: ClientListItem | null
  ariaLabel?: string
  selectGroup?: boolean
}

function labelOf(client: ClientListItem): string {
  if (client.is_group) {
    return client.name
  }
  const base = `${client.client_code} — ${client.name}`
  if (client.group_name) {
    return `${base} → привязан к группе «${client.group_name}»`
  }
  return base
}

function groupOption(member: ClientListItem): ClientListItem {
  return {
    id: member.group_id ?? '',
    client_code: 0,
    inn: '',
    name: member.group_name ?? '',
    is_active: true,
    is_system: false,
    is_group: true,
  }
}

function withGroupOptions(items: ClientListItem[]): ClientListItem[] {
  const next: ClientListItem[] = []
  const known = new Set<string>()
  for (const item of items) {
    if (!known.has(item.id)) {
      next.push(item)
      known.add(item.id)
    }
    if (item.group_id && item.group_name && !known.has(item.group_id)) {
      next.push(groupOption(item))
      known.add(item.group_id)
    }
  }
  return next
}

function memberOfGroup(client: ClientListItem, blockMembers: boolean): boolean {
  return blockMembers && !client.is_group && Boolean(client.group_id)
}

export function ClientAutocomplete({
  value,
  onChange,
  disabled,
  pinned,
  ariaLabel,
  selectGroup = false,
}: ClientAutocompleteProps) {
  const [options, setOptions] = useState<ClientListItem[]>([])
  const [loading, setLoading] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const merge = useCallback(
    (items: ClientListItem[]) => {
      const merged = pinned ? [pinned, ...items.filter((item) => item.id !== pinned.id)] : items
      setOptions(withGroupOptions(merged))
    },
    [pinned],
  )

  const search = useCallback(
    async (term?: string) => {
      setLoading(true)
      try {
        const { data } = await clientsApi.list({
          q: term || undefined,
          is_active: true,
          limit: 20,
        })
        merge(data.data)
      } catch {
        merge([])
      } finally {
        setLoading(false)
      }
    },
    [merge],
  )

  useEffect(() => {
    void search()
  }, [search])

  useEffect(() => {
    if (!value) {
      return
    }
    let cancelled = false
    void clientsApi
      .get(value)
      .then(({ data }) => {
        if (cancelled) {
          return
        }
        setOptions((prev) => {
          if (prev.some((item) => item.id === data.data.id)) {
            return prev
          }
          return withGroupOptions([data.data, ...prev])
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [value])

  return (
    <Select
      showSearch
      allowClear
      aria-label={ariaLabel}
      value={value}
      disabled={disabled}
      placeholder="Код КССС, ИНН или название"
      filterOption={false}
      loading={loading}
      style={{ minWidth: 280, width: '100%' }}
      notFoundContent={loading ? <Spin size="small" /> : 'Ничего не найдено'}
      optionLabelProp="label"
      options={options.map((client) => ({
        value: client.id,
        label: labelOf(client),
        client,
        disabled: memberOfGroup(client, selectGroup),
      }))}
      optionRender={(option) => {
        const client = option.data.client as ClientListItem
        if (client.is_group) {
          return <span>{client.name}</span>
        }
        return (
          <Space size={8}>
            <span>{labelOf(client)}</span>
            {memberOfGroup(client, selectGroup) ? (
              <Tag color="red">Выберите группу или отвяжите клиента</Tag>
            ) : (
              <span style={{ color: '#8c8c8c' }}>ИНН {client.inn}</span>
            )}
          </Space>
        )
      }}
      onSearch={(term) => {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
          void search(term)
        }, 300)
      }}
      onChange={(id: string | undefined) => {
        onChange?.(id)
      }}
    />
  )
}
