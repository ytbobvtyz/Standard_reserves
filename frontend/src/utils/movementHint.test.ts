import { describe, expect, it } from 'vitest'
import {
  collectedHintText,
  collectionTone,
  movementHintText,
  movementRowsLabel,
  noReadyHintText,
  productionTone,
  readyHintText,
  shipmentTone,
} from './movementHint'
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

describe('productionTone', () => {
  it('uses the deficit green for an order still inside 80% of the norm', () => {
    expect(productionTone(1, [line({ level: 'ok', age_days: 3, target_days: 10 })])).toBe(
      'green',
    )
    expect(
      productionTone(1, [
        line({ level: 'ok' }),
        line({ level: 'warning', age_days: 9, target_days: 10 }),
      ]),
    ).toBe('orange')
    expect(productionTone(1, [line({ level: 'overdue', age_days: 17 })])).toBe('red')
    expect(productionTone(1, [line({ level: 'unknown', age_days: null })])).toBeNull()
    expect(productionTone(0, [line({ level: 'ok' })])).toBeNull()
  })
})

describe('shipmentTone', () => {
  const ready = (band: MovementHint['shipment_band'], age: number | null) =>
    line({ stage: 'ready', shipment_band: band, age_days: age })

  it('takes the worst produced order', () => {
    expect(shipmentTone(1, [ready('ideal', 2), ready('normal', 5)])).toBe('yellow')
    expect(shipmentTone(1, [ready('normal', 7), ready('minor', 14)])).toBe('orange')
    expect(shipmentTone(1, [ready('minor', 14), ready('critical', 15)])).toBe('red')
    expect(shipmentTone(1, [ready('ideal', 3)])).toBe('green')
    expect(shipmentTone(1, [ready(null, null)])).toBeNull()
    expect(shipmentTone(0, [ready('critical', 20)])).toBeNull()
  })
})

describe('collectionTone', () => {
  const collected = (band: MovementHint['collection_band'], age: number | null) =>
    line({ stage: 'collected', collection_band: band, age_days: age })

  it('keeps day 1 green, day 3 yellow, day 7 orange and day 8 red', () => {
    expect(collectionTone(1, [collected('ideal', 1)])).toBe('green')
    expect(collectionTone(1, [collected('ideal', 1), collected('normal', 3)])).toBe('yellow')
    expect(collectionTone(1, [collected('normal', 3), collected('minor', 7)])).toBe('orange')
    expect(collectionTone(1, [collected('minor', 7), collected('critical', 8)])).toBe('red')
    expect(collectionTone(1, [collected(null, null)])).toBeNull()
  })
})

describe('collectedHintText', () => {
  it('names the outgoing delivery and days since the transport order', () => {
    expect(
      collectedHintText([
        line({
          stage: 'collected',
          outbound_delivery: '3000000008',
          line_no: '30',
          age_days: 8,
          collection_band: 'critical',
        }),
      ]),
    ).toBe('1 ИП, критично 1\n3000000008, поз. 30 · 8 дн. с создания ТЗ, критично')
  })
})

describe('readyHintText', () => {
  it('names the critical orders and keeps the rest readable', () => {
    const text = readyHintText([
      line({
        stage: 'ready',
        outbound_delivery: '3000000002',
        age_days: 2,
        shipment_band: 'ideal',
      }),
      line({
        stage: 'ready',
        outbound_delivery: '3000000016',
        line_no: '20',
        age_days: 16,
        shipment_band: 'critical',
      }),
      line({
        stage: 'ready',
        outbound_delivery: null,
        line_no: null,
        age_days: null,
      }),
    ])
    expect(text).toBe(
      [
        '3 ИП, критично 1',
        '3000000016, поз. 20 · 16 дн. с производства, критично',
        '3000000002, поз. 110 · 2 дн. с производства, идеально',
        'без номера ИП · нет даты',
      ].join('\n'),
    )
  })
})

describe('noReadyHintText', () => {
  it('puts the oldest order first and shows days against the norm', () => {
    const text = noReadyHintText([
      line({ trade_document: 'NEW', age_days: 3, target_days: 10, level: 'ok' }),
      line({
        trade_document: 'LATE',
        line_no: '20',
        age_days: 17,
        target_days: 10,
        level: 'overdue',
      }),
      line({ trade_document: null, line_no: null, age_days: null, level: 'unknown' }),
    ])
    expect(text).toBe(
      [
        '3 разнарядки, дольше срока 1',
        'LATE, поз. 20 · 17 дн. из 10',
        'NEW, поз. 110 · 3 дн. из 10',
        'без номера · нет даты',
      ].join('\n'),
    )
  })

  it('says there is no overrun when every order is still inside the norm', () => {
    expect(
      noReadyHintText([line({ age_days: 2, target_days: 10, level: 'ok' })]),
    ).toBe('1 разнарядка, дольше срока нет\n4800001241, поз. 110 · 2 дн. из 10')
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
