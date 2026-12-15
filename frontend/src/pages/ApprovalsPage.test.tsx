import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApprovalsPage } from './ApprovalsPage'
import { useAuthStore } from '../stores/auth'
import type { ApprovalPendingRequest } from '../api/types'

const pendingRequest: ApprovalPendingRequest = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  request_type: 'normative',
  client_name: "ООО 'Ромашка'",
  initiator: {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'commercial',
    full_name: 'Иванов Иван',
    role: 'commercial',
  },
  items: [
    {
      product_code: 10001,
      product_name: 'Подшипник 6204ZZ',
      warehouse_code: 2001,
      warehouse_name: 'Склад Ростов',
      quantity_requested: 1000,
      quantity_approved: null,
      unit: 'шт',
      pallet_qty: 48,
      weight_kg: 0.25,
      coverage: {
        existing_nz: 500,
        monthly_sales: 100,
        warehouse_monthly_sales: 2000,
        product_monthly_sales: 5000,
      },
      avg_sales_client_related: 40,
      available_total: 700,
      available_related: 600,
      related_products: [
        {
          code: 10002,
          name: 'Подшипник старый',
          avg_sales: 40,
          avg_sales_warehouse: 0,
          avg_sales_all_warehouses: 0,
          available: 600,
        },
      ],
    },
  ],
  expiry_date: '2026-12-31',
  created_at: '2026-08-18T09:00:00Z',
}

const getPPPending = vi.fn()
const ppAction = vi.fn()
const getEconomyPending = vi.fn()
const economyAction = vi.fn()

vi.mock('../api/references', () => ({
  referencesApi: {
    getParams: () =>
      Promise.resolve({
        data: {
          status: 'success',
          data: {
            category_a: 1,
            category_b: 1.5,
            category_c: 2,
            remote_warehouse: 1.5,
            pallet_multiple: false,
            coverage_high_months: 2,
            coverage_low_months: 4,
          },
        },
      }),
  },
}))

vi.mock('../api/approvals', () => ({
  approvalsApi: {
    getPPPending: (...args: unknown[]) => getPPPending(...args),
    ppAction: (...args: unknown[]) => ppAction(...args),
    getEconomyPending: (...args: unknown[]) => getEconomyPending(...args),
    economyAction: (...args: unknown[]) => economyAction(...args),
  },
}))

describe('ApprovalsPage', () => {
  beforeEach(() => {
    getPPPending.mockReset()
    ppAction.mockReset()
    getEconomyPending.mockReset()
    economyAction.mockReset()
    getPPPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [pendingRequest],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })
    ppAction.mockResolvedValue({
      data: {
        status: 'success',
        data: {
          id: pendingRequest.id,
          status: 'economy_check',
          pp_action: 'approve',
        },
      },
    })
    useAuthStore.setState({
      user: {
        id: '22222222-2222-2222-2222-222222222222',
        username: 'pp',
        full_name: 'Петров Петр',
        role: 'pp',
      },
      token: 'token',
      isAuthenticated: true,
      isLoading: false,
    })
  })

  it('shows pending list for PP', async () => {
    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Согласование ПП')).toBeTruthy()
    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    expect(getPPPending).toHaveBeenCalled()
  })

  it('marks a resumed request and shows both comments', async () => {
    getPPPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [
          {
            ...pendingRequest,
            resumed: true,
            rejection_comment: 'Нет сырья',
            resume_comment: 'Снизили объём',
          },
        ],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })
    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )
    await waitFor(() => {
      expect(screen.getByText('Повторно')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getByText('Отказ: Нет сырья')).toBeTruthy()
    expect(screen.getByText('Комментарий инициатора: Снизили объём')).toBeTruthy()
  })

  it('opens approval modal with items', async () => {
    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getByText(/Согласование запроса №aaaaaaaa/)).toBeTruthy()
    expect(screen.getByText('Подшипник 6204ZZ')).toBeTruthy()
    expect(screen.getByText('Склад Ростов')).toBeTruthy()
    expect(screen.getByText('Срок действия')).toBeTruthy()
    expect(
      screen.getByText('Минимальный срок — 3 месяца, максимальный — 6 месяцев'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Утвердить' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Редактировать' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Отказать' })).toBeTruthy()

    // Normative columns are present
    expect(screen.getAllByText('Кат.').length).toBeGreaterThan(0)
    expect(screen.queryByText('Удал.')).toBeNull()
    expect(screen.queryByText('Потр.')).toBeNull()
    expect(screen.getAllByText('Реализация клиенту').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Реализация всего').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Кол-во паллет').length).toBeGreaterThan(0)
    expect(screen.getByText('20.83')).toBeTruthy()
    expect(screen.getAllByText('Текущий НЗ').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Доступно').length).toBeGreaterThan(0)
    expect(screen.getByText('700').closest('td')?.className).toContain(
      'approval-related-sales',
    )
    expect(screen.getByText('100').closest('td')?.className).toContain(
      'approval-related-sales',
    )
    expect(screen.getByText('2000').closest('td')?.className).not.toContain(
      'approval-related-sales',
    )
    const row = screen.getByText('Подшипник 6204ZZ').closest('tr')
    expect(row?.querySelector('td:last-child')?.textContent).toContain('Отказ')
    expect(screen.queryByText('Всего реализация (клиент)')).toBeNull()
    expect(screen.queryByText('Из них по связанным (клиент)')).toBeNull()
    expect(screen.queryByText('Всего реализация (склад)')).toBeNull()
    expect(screen.queryByText('Из них по связанным (склад)')).toBeNull()
    expect(screen.queryByText('Всего реализация (все склады)')).toBeNull()
    expect(screen.queryByText('Из них по связанным (все склады)')).toBeNull()
    expect(screen.getByText('100')).toBeTruthy()
    expect(screen.getByText('500')).toBeTruthy()

    expect(screen.getAllByText('Покрытие').length).toBeGreaterThan(0)
    expect(screen.getByText('15,0 мес')).toBeTruthy()
    expect(screen.getByText('1 из 1 позиций требуют разбора')).toBeTruthy()
  })

  it('hides category, distance and requirement columns for one-time requests in modal', async () => {
    const oneTimeRequest: ApprovalPendingRequest = {
      ...pendingRequest,
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      request_type: 'one_time',
      expiry_date: null,
      items: [
        {
          ...pendingRequest.items[0],
          unit: 'т',
          pallet_qty: null,
          avg_sales_client_related: 0,
          related_products: [],
          coverage: {
            existing_nz: 5,
            monthly_sales: 500,
            warehouse_monthly_sales: 800,
            product_monthly_sales: 500,
          },
        },
      ],
    }
    getPPPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [oneTimeRequest],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })

    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getByText(/Согласование запроса №bbbbbbbb/)).toBeTruthy()

    // Base columns must be present
    expect(screen.getAllByText('Артикул').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Название').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Склад').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Запрос').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Кол-во').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Ед').length).toBeGreaterThan(0)

    // Coefficient and requirement columns must NOT be present
    expect(screen.queryByText('Кат.')).toBeNull()
    expect(screen.queryByText('Удал.')).toBeNull()
    expect(screen.queryByText('Потр.')).toBeNull()
    expect(screen.getAllByText('Реализация клиенту').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Реализация всего').length).toBeGreaterThan(0)
    expect(screen.getByText('800.000')).toBeTruthy()
    const oneTimeRow = screen.getByText('Подшипник 6204ZZ').closest('tr')
    expect(oneTimeRow?.textContent).toContain('—')
    expect(screen.getAllByText('Текущий НЗ').length).toBeGreaterThan(0)
    expect(screen.getByText('500.000').closest('td')?.className).not.toContain(
      'approval-related-sales',
    )
    expect(screen.queryByText('5.000')).toBeNull()

    expect(screen.getAllByText('Покрытие').length).toBeGreaterThan(0)
    expect(screen.getByText('2,0 мес')).toBeTruthy()
    expect(screen.getByText('Позиции не требуют разбора')).toBeTruthy()
  })

  it('hides the current normative when the request replaces it', async () => {
    getPPPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [{ ...pendingRequest, auto_complete_previous: true }],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })

    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getAllByText('Текущий НЗ').length).toBeGreaterThan(0)
    expect(screen.queryByText('500')).toBeNull()
    expect(screen.getByText('10,0 мес')).toBeTruthy()
  })

  it('shows decrease-only expiry hint for economist', async () => {
    getEconomyPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [pendingRequest],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })
    useAuthStore.setState({
      user: {
        id: '33333333-3333-3333-3333-333333333333',
        username: 'economist',
        full_name: 'Сидоров Сидор',
        role: 'economist',
      },
      token: 'token',
      isAuthenticated: true,
      isLoading: false,
    })

    render(
      <MemoryRouter initialEntries={['/approvals/economy']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getByText('Срок действия')).toBeTruthy()
    expect(screen.getAllByText('Покрытие').length).toBeGreaterThan(0)
    expect(screen.getByText('1 из 1 позиций требуют разбора')).toBeTruthy()
    expect(
      screen.getByText(
        'Срок можно только уменьшить: не раньше 3 месяцев от даты создания и не позже текущей даты',
      ),
    ).toBeTruthy()
  })

  it('approves a request and refreshes the list', async () => {
    getPPPending
      .mockResolvedValueOnce({
        data: {
          status: 'success',
          data: [pendingRequest],
          meta: { page: 1, limit: 50, total: 1 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          status: 'success',
          data: [],
          meta: { page: 1, limit: 50, total: 0 },
        },
      })

    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    fireEvent.click(screen.getByRole('button', { name: 'Утвердить' }))

    await waitFor(() => {
      expect(ppAction).toHaveBeenCalledWith(pendingRequest.id, {
        action: 'approve',
        comment: undefined,
        items: [
          {
            product_code: 10001,
            warehouse_code: 2001,
            quantity_approved: 1000,
            rejected: false,
          },
        ],
        expiry_date: '2026-12-31',
      })
    })
    await waitFor(() => {
      expect(getPPPending).toHaveBeenCalledTimes(2)
    })
  })

  it('rejects one line and sends that decision with a comment', async () => {
    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )
    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    fireEvent.click(screen.getByRole('button', { name: 'Отказ' }))
    expect(screen.getByText('Отказ')).toBeTruthy()
    expect(screen.getByText('Позиции не требуют разбора')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Утвердить' }))
    expect(ppAction).not.toHaveBeenCalled()
    fireEvent.change(screen.getByPlaceholderText('Комментарий'), {
      target: { value: 'Нет сырья' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Утвердить' }))
    await waitFor(() => {
      expect(ppAction).toHaveBeenCalledWith(pendingRequest.id, {
        action: 'approve',
        comment: 'Нет сырья',
        items: [
          {
            product_code: 10001,
            warehouse_code: 2001,
            quantity_approved: 1000,
            rejected: true,
          },
        ],
        expiry_date: '2026-12-31',
      })
    })
  })

  it('shows previously approved quantity in the modal', async () => {
    getPPPending.mockResolvedValue({
      data: {
        status: 'success',
        data: [
          {
            ...pendingRequest,
            items: [
              {
                ...pendingRequest.items[0],
                quantity_approved: 800,
              },
            ],
          },
        ],
        meta: { page: 1, limit: 50, total: 1 },
      },
    })

    render(
      <MemoryRouter initialEntries={['/approvals/pp']}>
        <ApprovalsPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText("ООО 'Ромашка'")).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }))
    expect(screen.getByDisplayValue('800')).toBeTruthy()
    expect(screen.getByText('16.67')).toBeTruthy()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '96' } })
    expect(screen.getByText('2.00')).toBeTruthy()
  })
})
