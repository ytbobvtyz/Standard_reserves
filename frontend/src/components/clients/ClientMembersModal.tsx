import { Modal, Select, Spin, message } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { clientsApi } from '../../api/clients'
import { getApiErrorMessage } from '../../api/client'
import type { ClientListItem, ClientMember } from '../../api/types'

interface ClientMembersModalProps {
  group: ClientListItem | null
  onClose: () => void
  onSaved: () => void
}

function memberOption(member: ClientMember) {
  return {
    value: member.id,
    label: `${member.client_code} — ${member.name}`,
  }
}

export function ClientMembersModal({ group, onClose, onSaved }: ClientMembersModalProps) {
  const [selected, setSelected] = useState<string[]>([])
  const [options, setOptions] = useState<{ value: string; label: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!group) {
      return
    }
    let cancelled = false
    setLoading(true)
    void clientsApi
      .get(group.id)
      .then(({ data }) => {
        if (cancelled) {
          return
        }
        const members = data.data.members ?? []
        setSelected(members.map((item) => item.id))
        setOptions(members.map(memberOption))
      })
      .catch((error) => {
        if (!cancelled) {
          message.error(getApiErrorMessage(error, 'Не удалось загрузить участников'))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [group])

  const search = (term: string) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void clientsApi
        .list({ q: term || undefined, include_inactive: true, limit: 20 })
        .then(({ data }) => {
          const found = data.data.filter(
            (item) =>
              !item.is_group &&
              !item.is_system &&
              (!item.group_id || item.group_id === group?.id),
          )
          setOptions((current) => {
            const labels = new Map(current.map((item) => [item.value, item.label]))
            for (const item of found) {
              labels.set(item.id, `${item.client_code} — ${item.name}`)
            }
            return [...labels.entries()].map(([value, label]) => ({ value, label }))
          })
        })
        .catch(() => undefined)
    }, 300)
  }

  const save = async () => {
    if (!group) {
      return
    }
    setSaving(true)
    try {
      await clientsApi.setMembers(group.id, selected)
      message.success('Состав группы сохранён')
      onSaved()
      onClose()
    } catch (error) {
      message.error(getApiErrorMessage(error, 'Не удалось сохранить состав'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={group !== null}
      title={group ? `Участники группы «${group.name}»` : 'Участники'}
      okText="Сохранить"
      cancelText="Отмена"
      confirmLoading={saving}
      onOk={() => void save()}
      onCancel={onClose}
      destroyOnHidden
    >
      {loading ? (
        <Spin />
      ) : (
        <Select
          mode="multiple"
          aria-label="Участники группы"
          style={{ width: '100%' }}
          placeholder="КССС, ИНН или название"
          value={selected}
          options={options}
          filterOption={false}
          onSearch={search}
          onChange={setSelected}
        />
      )}
    </Modal>
  )
}
