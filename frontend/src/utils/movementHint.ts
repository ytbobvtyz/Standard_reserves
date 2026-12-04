import type { MovementHint, Unit } from '../api/types'

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10
  const mod100 = count % 100
  const word =
    mod10 === 1 && mod100 !== 11
      ? one
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? few
        : many
  return `${count} ${word}`
}

export function movementRowsLabel(count: number): string {
  return plural(count, 'строка', 'строки', 'строк')
}

export function movementOrdersLabel(count: number): string {
  return plural(count, 'разнарядка', 'разнарядки', 'разнарядок')
}

export type ProductionTone = 'red' | 'orange' | 'green'
export type ShipmentTone = 'red' | 'orange' | 'yellow' | 'green'

const SHIPMENT_RANK: Record<NonNullable<MovementHint['shipment_band']>, number> = {
  critical: 4,
  minor: 3,
  normal: 2,
  ideal: 1,
}

const SHIPMENT_TONE: Record<NonNullable<MovementHint['shipment_band']>, ShipmentTone> = {
  critical: 'red',
  minor: 'orange',
  normal: 'yellow',
  ideal: 'green',
}

const SHIPMENT_LABEL: Record<NonNullable<MovementHint['shipment_band']>, string> = {
  critical: 'критично',
  minor: 'некритично',
  normal: 'нормально',
  ideal: 'идеально',
}

const COLLECTION_LABEL: Record<NonNullable<MovementHint['collection_band']>, string> = {
  critical: 'критично',
  minor: 'плохо',
  normal: 'нормально',
  ideal: 'хорошо',
}

function worstBand(
  lines: MovementHint[],
  bandOf: (line: MovementHint) => MovementHint['shipment_band'],
): ShipmentTone | null {
  const ranked = lines.filter((line) => bandOf(line))
  if (ranked.length === 0) {
    return null
  }
  const worst = ranked.reduce((current, line) =>
    SHIPMENT_RANK[bandOf(line)!] > SHIPMENT_RANK[bandOf(current)!] ? line : current,
  )
  return SHIPMENT_TONE[bandOf(worst)!]
}

export function shipmentTone(amount: number, lines: MovementHint[]): ShipmentTone | null {
  if (amount <= 0) {
    return null
  }
  return worstBand(lines, (line) => line.shipment_band)
}

export function collectionTone(amount: number, lines: MovementHint[]): ShipmentTone | null {
  if (amount <= 0) {
    return null
  }
  return worstBand(lines, (line) => line.collection_band)
}

function shipmentAgeLabel(line: MovementHint): string {
  if (line.age_days == null) {
    return 'нет даты'
  }
  if (line.age_days < 0) {
    return 'дата ещё не наступила'
  }
  const band = line.shipment_band ? `, ${SHIPMENT_LABEL[line.shipment_band]}` : ''
  return `${line.age_days} дн. с производства${band}`
}

export function readyHintText(lines: MovementHint[]): string {
  const ordered = [...lines].sort((left, right) => {
    if (left.age_days == null && right.age_days == null) {
      return 0
    }
    if (left.age_days == null) {
      return 1
    }
    if (right.age_days == null) {
      return -1
    }
    return right.age_days - left.age_days
  })
  const critical = ordered.filter((line) => line.shipment_band === 'critical').length
  const summary =
    critical > 0
      ? `${ordered.length} ИП, критично ${critical}`
      : `${ordered.length} ИП, критичных нет`
  const shown = ordered.slice(0, 12)
  const rows = shown.map((line) => `${deliveryTitle(line)} · ${shipmentAgeLabel(line)}`)
  if (ordered.length > shown.length) {
    rows.push(`ещё ${ordered.length - shown.length}`)
  }
  return [summary, ...rows].join('\n')
}

function collectionAgeLabel(line: MovementHint): string {
  if (line.age_days == null) {
    return 'нет даты'
  }
  if (line.age_days < 0) {
    return 'дата ещё не наступила'
  }
  const band = line.collection_band ? `, ${COLLECTION_LABEL[line.collection_band]}` : ''
  return `${line.age_days} дн. с создания ТЗ${band}`
}

export function collectedHintText(lines: MovementHint[]): string {
  const ordered = [...lines].sort((left, right) => {
    if (left.age_days == null && right.age_days == null) {
      return 0
    }
    if (left.age_days == null) {
      return 1
    }
    if (right.age_days == null) {
      return -1
    }
    return right.age_days - left.age_days
  })
  const critical = ordered.filter((line) => line.collection_band === 'critical').length
  const summary =
    critical > 0
      ? `${ordered.length} ИП, критично ${critical}`
      : `${ordered.length} ИП, критичных нет`
  const shown = ordered.slice(0, 12)
  const rows = shown.map((line) => `${deliveryTitle(line)} · ${collectionAgeLabel(line)}`)
  if (ordered.length > shown.length) {
    rows.push(`ещё ${ordered.length - shown.length}`)
  }
  return [summary, ...rows].join('\n')
}

export function productionTone(amount: number, lines: MovementHint[]): ProductionTone | null {
  if (amount <= 0 || lines.length === 0) {
    return null
  }
  if (lines.some((line) => line.level === 'overdue')) {
    return 'red'
  }
  if (lines.some((line) => line.level === 'warning')) {
    return 'orange'
  }
  if (lines.some((line) => line.level === 'ok')) {
    return 'green'
  }
  return null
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

function ageLabel(line: MovementHint): string {
  if (line.age_days == null) {
    return 'нет даты'
  }
  if (line.age_days < 0) {
    return 'дата ещё не наступила'
  }
  if (line.target_days == null) {
    return `${line.age_days} дн.`
  }
  return `${line.age_days} дн. из ${line.target_days}`
}

function deliveryTitle(line: MovementHint): string {
  const number = line.outbound_delivery?.trim() || 'без номера ИП'
  return line.line_no ? `${number}, поз. ${line.line_no}` : number
}

function orderTitle(line: MovementHint): string {
  const number = line.trade_document?.trim() || 'без номера'
  return line.line_no ? `${number}, поз. ${line.line_no}` : number
}

export function noReadyHintText(lines: MovementHint[]): string {
  const ordered = [...lines].sort((left, right) => {
    if (left.age_days == null && right.age_days == null) {
      return 0
    }
    if (left.age_days == null) {
      return 1
    }
    if (right.age_days == null) {
      return -1
    }
    return right.age_days - left.age_days
  })
  const overdue = ordered.filter((line) => line.level === 'overdue').length
  const summary =
    overdue > 0
      ? `${movementOrdersLabel(ordered.length)}, дольше срока ${overdue}`
      : `${movementOrdersLabel(ordered.length)}, дольше срока нет`
  const shown = ordered.slice(0, 12)
  const rows = shown.map((line) => `${orderTitle(line)} · ${ageLabel(line)}`)
  if (ordered.length > shown.length) {
    rows.push(`ещё ${ordered.length - shown.length}`)
  }
  return [summary, ...rows].join('\n')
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
