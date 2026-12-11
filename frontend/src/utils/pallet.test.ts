import { describe, expect, it } from 'vitest'
import { ceilToPallet, formatRequestPallets, isExactPalletMultiple, requestPallets } from './pallet'

describe('ceilToPallet', () => {
  it('rounds up to the pallet step', () => {
    expect(ceilToPallet(10, 48)).toBe(48)
    expect(ceilToPallet(48, 48)).toBe(48)
    expect(ceilToPallet(49, 48)).toBe(96)
  })

  it('treats missing pallet qty as 1 piece', () => {
    expect(ceilToPallet(10, null)).toBe(10)
    expect(ceilToPallet(10.1, undefined)).toBe(11)
  })

  it('rounds tons up using piece weight and pallet qty', () => {
    expect(ceilToPallet(1, 756, 'т', 0.82)).toBe(1.23984)
    expect(ceilToPallet(1.23984, 756, 'т', 0.82)).toBe(1.23984)
    expect(ceilToPallet(0.0001, 1, 'т', 0.82)).toBe(0.00082)
  })
})

describe('requestPallets', () => {
  it('divides pieces by the pallet norm and rounds to 2 decimals', () => {
    expect(requestPallets(100, 48)).toBe(2.08)
    expect(requestPallets(1000, 48)).toBe(20.83)
    expect(requestPallets(96, 48)).toBe(2)
    expect(formatRequestPallets(96, 48)).toBe('2.00')
  })

  it('converts tons to pieces through weight before dividing', () => {
    expect(requestPallets(1, 756, 'т', 0.82)).toBe(1.61)
    expect(formatRequestPallets(1, 756, 'т', 0.82)).toBe('1.61')
  })

  it('shows nothing when the pallet norm or ton weight is missing', () => {
    expect(requestPallets(10, null)).toBeNull()
    expect(requestPallets(1, 48, 'т', null)).toBeNull()
    expect(requestPallets(1, 48, 'т', 0)).toBeNull()
    expect(formatRequestPallets(10, null)).toBe('—')
  })
})

describe('isExactPalletMultiple', () => {
  it('accepts whole pallets and rejects a partial pallet', () => {
    expect(isExactPalletMultiple(96, 48)).toBe(true)
    expect(isExactPalletMultiple(100, 48)).toBe(false)
  })
})
