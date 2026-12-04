import { describe, expect, it } from 'vitest'
import { movementHintText, movementRowsLabel } from './movementHint'
import type { MovementHint } from '../api/types'

const line = (patch: Partial<MovementHint>): MovementHint => ({
  stage: 'no_ready',
  trade_document: '4800001241',
  line_no: '110',
  required_date: '2026-07-17',
  quantity_kg: 250,
  ...patch,
})

describe('movementRowsLabel', () => {
  it('uses the Russian row plural', () => {
    expect(movementRowsLabel(1)).toBe('1 строка')
    expect(movementRowsLabel(2)).toBe('2 строки')
    expect(movementRowsLabel(5)).toBe('5 строк')
    expect(movementRowsLabel(11)).toBe('11 строк')
  })
})

describe('movementHintText', () => {
  it('shows the order number, position, issue date and quantity', () => {
    expect(movementHintText([line({})], 'т', 0.25)).toBe(
      '4800001241, поз. 110 · 17.07.2026 · 0,25 т',
    )
    expect(movementHintText([line({ quantity_kg: 0.5 })], 'шт', 0.25)).toBe(
      '4800001241, поз. 110 · 17.07.2026 · 2 шт',
    )
  })

  it('keeps a line without a number or a date readable', () => {
    expect(
      movementHintText(
        [line({ trade_document: null, line_no: null, required_date: null })],
        'т',
        1,
      ),
    ).toBe('без номера · без даты · 0,25 т')
  })
})
