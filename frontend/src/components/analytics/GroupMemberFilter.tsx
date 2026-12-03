import { Checkbox, Input, Typography } from 'antd'
import { useMemo, useState } from 'react'
import type { ClientAnalyticsMember } from '../../api/types'

const COMPACT_AFTER = 10
const LIST_HEIGHT = 168

export function GroupMemberFilter({
  groupName,
  members,
  selectedIds,
  onChange,
}: {
  groupName: string
  members: ClientAnalyticsMember[]
  selectedIds: string[] | null
  onChange: (ids: string[] | null) => void
}) {
  const [query, setQuery] = useState('')
  const allIds = useMemo(() => members.map((item) => item.id), [members])
  const chosen = selectedIds ?? allIds
  const chosenSet = useMemo(() => new Set(chosen), [chosen])
  const allOn = members.length > 0 && chosen.length === members.length
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? members.filter(
        (item) =>
          item.name.toLowerCase().includes(needle) ||
          String(item.client_code).includes(needle),
      )
    : members
  const compact = members.length > COMPACT_AFTER

  const toggle = (id: string, checked: boolean) => {
    const next = checked ? [...chosen, id] : chosen.filter((item) => item !== id)
    onChange(next.length === allIds.length ? null : next)
  }

  return (
    <div
      style={{
        border: '1px solid #f0f0f0',
        borderRadius: 8,
        padding: '8px 12px',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          marginBottom: members.length > 0 ? 8 : 0,
        }}
      >
        <Typography.Text strong>Группа «{groupName}»</Typography.Text>
        {members.length > 0 ? (
          <Typography.Text type="secondary">
            {chosen.length} из {members.length}
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">Участников пока нет</Typography.Text>
        )}
        {members.length > 0 ? (
          <Checkbox
            checked={allOn}
            indeterminate={!allOn && chosen.length > 0}
            onChange={() => onChange(allOn ? [] : null)}
          >
            Все клиенты
          </Checkbox>
        ) : null}
        {compact ? (
          <Input
            allowClear
            size="small"
            aria-label="Найти клиента группы"
            placeholder="Найти клиента"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            style={{ width: 220, marginLeft: 'auto' }}
          />
        ) : null}
      </div>
      {members.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            columnGap: 12,
            rowGap: 2,
            maxHeight: compact ? LIST_HEIGHT : undefined,
            overflowY: compact ? 'auto' : 'visible',
          }}
        >
          {visible.map((member) => (
            <Checkbox
              key={member.id}
              checked={chosenSet.has(member.id)}
              onChange={(event) => toggle(member.id, event.target.checked)}
              style={{ minWidth: 0, maxWidth: '100%' }}
            >
              <span
                title={member.name}
                style={{
                  display: 'inline-block',
                  maxWidth: 168,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  verticalAlign: 'bottom',
                }}
              >
                {member.name}
              </span>
            </Checkbox>
          ))}
        </div>
      ) : null}
      {compact && needle && visible.length === 0 ? (
        <Typography.Text type="secondary">Никого не найдено</Typography.Text>
      ) : null}
    </div>
  )
}
