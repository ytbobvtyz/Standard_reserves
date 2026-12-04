import type { MovementHint, Unit } from '../api/types'

export function movementRowsLabel(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) {
    return `${count} строка`
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} строки`
  }
  return `${count} строк`
}

export function formatMovementDate(value?: string | null): string {
  if (!value) {
    return 'без даты'
  }
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) {
    return value
  }
  return `${day}.${month}.${year}`
}

function formatQuantity(kg: number, unit: Unit, weightKg: number): string {
  const digits = unit === 'т' ? 3 : 2
  const format = (value: number) =>
    new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value)
  if (unit === 'т') {
    return `${format(kg / 1000)} т`
  }
  if (weightKg > 0) {
    return `${format(kg / weightKg)} шт`
  }
  return `${format(kg)} кг`
}

export function movementHintText(
  lines: MovementHint[],
  unit: Unit,
  weightKg: number,
): string {
  const shown = lines.slice(0, 12)
  const rows = shown.map((line) => {
    const number = line.trade_document?.trim() || 'без номера'
    const position = line.line_no ? `, поз. ${line.line_no}` : ''
    const when = formatMovementDate(line.required_date)
    const quantity = formatQuantity(line.quantity_kg, unit, weightKg)
    return `${number}${position} · ${when} · ${quantity}`
  })
  if (lines.length > shown.length) {
    rows.push(`ещё ${lines.length - shown.length}`)
  }
  return rows.join('\n')
}
