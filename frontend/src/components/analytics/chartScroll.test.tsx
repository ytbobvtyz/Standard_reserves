import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientAnalyticsChart, StockDynamicsData } from '../../api/types'
import { ClientConsumptionChart } from './ClientConsumptionChart'
import { StockDynamicsChart } from './StockDynamicsChart'
import { scrollChartToLatest } from './chartScroll'

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: unknown }) => <div>{children as never}</div>,
  ComposedChart: ({ children }: { children: unknown }) => <div>{children as never}</div>,
  Bar: () => null,
  Line: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Brush: () => null,
}))

function stockSeries(count: number): StockDynamicsData {
  return {
    dates: Array.from({ length: count }, (_, index) => `2026-01-${index + 1}`),
    normative: Array.from({ length: count }, () => 10),
    available_min: Array.from({ length: count }, () => 1),
    available_median: Array.from({ length: count }, () => 2),
    available_max: Array.from({ length: count }, () => 3),
    full_stock_min: Array.from({ length: count }, () => 4),
    full_stock_median: Array.from({ length: count }, () => 5),
    full_stock_max: Array.from({ length: count }, () => 6),
    actual: Array.from({ length: count }, () => 7),
    unit: 'т',
  }
}

function clientSeries(count: number): ClientAnalyticsChart {
  return {
    dates: Array.from({ length: count }, (_, index) => `2026-01-${index + 1}`),
    normative: Array.from({ length: count }, () => 10),
    actual: Array.from({ length: count }, () => 2),
    unit: 'т',
  }
}

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth')
})

function wideScrollWidth() {
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get() {
      return 4320
    },
  })
}

describe('scrollChartToLatest', () => {
  it('moves the scroller to the newest points', () => {
    const node = document.createElement('div')
    Object.defineProperty(node, 'scrollWidth', { value: 4320 })
    scrollChartToLatest(node)
    expect(node.scrollLeft).toBe(4320)
    scrollChartToLatest(null)
  })
})

describe('analytics chart scroll', () => {
  it('opens the stock chart on the latest buckets and keeps a manual position', () => {
    wideScrollWidth()
    const view = render(<StockDynamicsChart data={stockSeries(90)} granularity="day" />)
    const scroller = document.querySelector('.trend-chart-scroll') as HTMLElement
    expect(scroller.scrollLeft).toBe(4320)

    scroller.scrollLeft = 40
    view.rerender(<StockDynamicsChart data={stockSeries(90)} granularity="day" showFullStock />)
    expect(scroller.scrollLeft).toBe(40)

    view.rerender(<StockDynamicsChart data={stockSeries(90)} granularity="week" />)
    expect(scroller.scrollLeft).toBe(4320)
  })

  it('opens the client chart on the latest buckets after a granularity change', () => {
    wideScrollWidth()
    const view = render(<ClientConsumptionChart data={clientSeries(90)} granularity="day" />)
    const scroller = document.querySelector('.trend-chart-scroll') as HTMLElement
    expect(scroller.scrollLeft).toBe(4320)

    scroller.scrollLeft = 40
    view.rerender(<ClientConsumptionChart data={clientSeries(52)} granularity="week" />)
    expect(scroller.scrollLeft).toBe(4320)
  })
})
