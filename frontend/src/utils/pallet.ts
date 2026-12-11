export type PalletUnit = 'шт' | 'т'

const KG_IN_TON = 1000

export function ceilToPallet(
  quantity: number,
  palletQty?: number | null,
  unit: PalletUnit = 'шт',
  weightKg?: number | null,
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return quantity
  }
  const stepPcs = palletQty != null && palletQty >= 1 ? palletQty : 1
  const qtyPcs = toPieces(quantity, unit, weightKg)
  const multiples = Math.max(1, Math.ceil(qtyPcs / stepPcs - 1e-8))
  const roundedPcs = multiples * stepPcs
  return fromPieces(roundedPcs, unit, weightKg)
}

function toPieces(quantity: number, unit: PalletUnit, weightKg?: number | null): number {
  if (unit !== 'т' || weightKg == null || weightKg <= 0) {
    return quantity
  }
  return (quantity * KG_IN_TON) / weightKg
}

function fromPieces(pieces: number, unit: PalletUnit, weightKg?: number | null): number {
  if (unit !== 'т' || weightKg == null || weightKg <= 0) {
    return pieces
  }
  return Number(((pieces * weightKg) / KG_IN_TON).toFixed(6))
}

/** True when the quantity is a whole number of pallets in the line unit. */
export function isExactPalletMultiple(
  quantity: number,
  palletQty?: number | null,
  unit: PalletUnit | string = 'шт',
  weightKg?: number | null,
): boolean {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return false
  }
  const step = palletQty != null && palletQty >= 1 ? palletQty : 1
  const palletUnit: PalletUnit = unit === 'т' ? 'т' : 'шт'
  const pieces = toPieces(quantity, palletUnit, weightKg)
  if (!(pieces > 0)) {
    return false
  }
  const ratio = pieces / step
  return Math.abs(ratio - Math.round(ratio)) < 1e-6
}

/** Share of a pallet for the requested quantity, rounded to 2 decimal places. */
export function requestPallets(
  quantity: number,
  palletQty?: number | null,
  unit: PalletUnit | string = 'шт',
  weightKg?: number | null,
): number | null {
  const qty = Number(quantity)
  if (!Number.isFinite(qty) || qty < 0 || palletQty == null || palletQty < 1) {
    return null
  }
  const palletUnit: PalletUnit = unit === 'т' ? 'т' : 'шт'
  if (palletUnit === 'т' && (weightKg == null || weightKg <= 0)) {
    return null
  }
  const pieces = toPieces(qty, palletUnit, weightKg)
  return Math.round((pieces / palletQty) * 100) / 100
}

export function formatRequestPallets(
  quantity: number,
  palletQty?: number | null,
  unit: PalletUnit | string = 'шт',
  weightKg?: number | null,
): string {
  const pallets = requestPallets(quantity, palletQty, unit, weightKg)
  if (pallets == null) {
    return '—'
  }
  return pallets.toFixed(2)
}
