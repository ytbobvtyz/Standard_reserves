import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ClientAutocomplete } from './ClientAutocomplete'

const list = vi.fn()

vi.mock('../../api/clients', () => ({
  clientsApi: {
    list: (...args: unknown[]) => list(...args),
    get: vi.fn(),
  },
}))

const member = {
  id: 'member-1',
  client_code: 7701000002,
  inn: '770100000212',
  name: 'АО «Авилон АГ»',
  is_active: true,
  is_system: false,
  is_group: false,
  group_id: 'group-1',
  group_name: 'АСТО',
}

describe('ClientAutocomplete', () => {
  it('blocks a group member and keeps the group selectable', async () => {
    const onChange = vi.fn()
    list.mockResolvedValue({
      data: { status: 'success', data: [member], meta: { page: 1, limit: 20, total: 1 } },
    })

    render(<ClientAutocomplete selectGroup onChange={onChange} />)

    fireEvent.mouseDown(await screen.findByRole('combobox'))
    const note = await screen.findByText('Выберите группу или отвяжите клиента')
    const memberOption = note.closest('.ant-select-item-option')
    expect(memberOption?.classList.contains('ant-select-item-option-disabled')).toBe(true)

    fireEvent.click(note)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('АСТО'))
    expect(onChange).toHaveBeenCalledWith('group-1')
  })
})
