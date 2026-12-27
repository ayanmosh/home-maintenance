import type { DueUrgency, TaskStatus } from '../types'

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export interface RecurrenceInterval {
  kind: 'days' | 'months' | 'years'
  amount: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** Returns local calendar date as YYYY-MM-DD (avoids UTC midnight drift). */
export function getTodayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function parseIsoDate(
  iso: string | undefined | null,
): { year: number; month: number; day: number } | null {
  if (!iso) return null
  const match = ISO_DATE_RE.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const probe = new Date(year, month - 1, day)
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

/**
 * Normalizes a Home Assistant `due` field (`YYYY-MM-DD` or ISO datetime string)
 * to a clean calendar date `YYYY-MM-DD`.
 */
export function normalizeDueDate(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const datePart = trimmed.slice(0, 10)
  return parseIsoDate(datePart) ? datePart : ''
}

export function toUtcDayNumber(iso: string): number | null {
  const parts = parseIsoDate(iso)
  if (!parts) return null
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000)
}

export function daysBetween(fromIso: string, toIso: string): number {
  const from = toUtcDayNumber(fromIso)
  const to = toUtcDayNumber(toIso)
  if (from === null || to === null) return 0
  return to - from
}

export function addDays(iso: string, days: number): string {
  const parts = parseIsoDate(iso)
  if (!parts) return ''
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days))
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
}

/**
 * Adds `months` to a calendar date while clamping the day to the target month's
 * final day (e.g., 2027-01-31 + 1 month -> 2027-02-28).
 */
export function addMonthsClamped(iso: string, months: number): string {
  const parts = parseIsoDate(iso)
  if (!parts) return ''
  const zeroBasedMonth = parts.year * 12 + (parts.month - 1) + months
  const targetYear = Math.floor(zeroBasedMonth / 12)
  const targetMonth = (zeroBasedMonth % 12 + 12) % 12 + 1
  const clampedDay = Math.min(parts.day, daysInMonth(targetYear, targetMonth))
  return `${targetYear}-${pad2(targetMonth)}-${pad2(clampedDay)}`
}

export function parseFrequencyInterval(
  frequency: string | undefined | null,
  customIntervalDays?: number,
): RecurrenceInterval | null {
  const normalized = (frequency ?? '').trim().toLowerCase()
  if (
    !normalized ||
    normalized === 'one-time' ||
    normalized === 'onetime' ||
    normalized === 'once' ||
    normalized === 'none'
  ) {
    return null
  }

  switch (normalized) {
    case 'daily':
      return { kind: 'days', amount: 1 }
    case 'weekly':
      return { kind: 'days', amount: 7 }
    case 'bi-weekly':
    case 'biweekly':
    case 'fortnightly':
      return { kind: 'days', amount: 14 }
    case 'monthly':
      return { kind: 'months', amount: 1 }
    case 'every 2 months':
    case 'bi-monthly':
    case 'bimonthly':
      return { kind: 'months', amount: 2 }
    case 'quarterly':
    case 'every 3 months':
      return { kind: 'months', amount: 3 }
    case 'every 4 months':
      return { kind: 'months', amount: 4 }
    case 'semi-annually':
    case 'semiannually':
    case 'semi-annual':
    case 'biannually':
    case 'every 6 months':
      return { kind: 'months', amount: 6 }
    case 'annually':
    case 'annual':
    case 'yearly':
    case 'every year':
    case 'every 12 months':
      return { kind: 'years', amount: 1 }
    case 'custom': {
      if (
        typeof customIntervalDays === 'number' &&
        Number.isFinite(customIntervalDays) &&
        customIntervalDays >= 1
      ) {
        return { kind: 'days', amount: Math.round(customIntervalDays) }
      }
      return null
    }
    default: {
      // Handle freeform HA strings like "Every 45 days", "90 days", "Every 2 weeks", "Every 18 months", "Every 2 years"
      const customMatch =
        /^(?:every\s+)?(\d+)\s*(day|days|d|week|weeks|w|month|months|mo|year|years|yr|yrs|y)$/.exec(
          normalized,
        )
      if (!customMatch) return null
      const amount = Number(customMatch[1])
      if (!Number.isFinite(amount) || amount < 1) return null
      const unit = customMatch[2]
      if (unit.startsWith('d')) return { kind: 'days', amount }
      if (unit.startsWith('w')) return { kind: 'days', amount: amount * 7 }
      if (unit.startsWith('m')) return { kind: 'months', amount }
      if (unit.startsWith('y')) return { kind: 'years', amount }
      return null
    }
  }
}

export function isRecurringFrequency(
  frequency: string | undefined | null,
  customIntervalDays?: number,
): boolean {
  return parseFrequencyInterval(frequency, customIntervalDays) !== null
}

/**
 * Advances `currentDueDate` by the recurrence interval.
 * Falls back to `referenceToday` (defaulting to local today) if the item had no due date.
 */
export function advanceDueDate(
  currentDueDate: string,
  frequency: string,
  customIntervalDays?: number,
  referenceToday: string = getTodayIso(),
): string {
  const interval = parseFrequencyInterval(frequency, customIntervalDays)
  if (!interval) return normalizeDueDate(currentDueDate)

  const base = normalizeDueDate(currentDueDate) || referenceToday
  if (interval.kind === 'days') {
    return addDays(base, interval.amount)
  }
  if (interval.kind === 'months') {
    return addMonthsClamped(base, interval.amount)
  }
  return addMonthsClamped(base, interval.amount * 12)
}

export function formatFrequencyLabel(
  frequency: string,
  customIntervalDays?: number,
): string {
  const trimmed = frequency.trim()
  if (!trimmed) return 'One-time'
  if (trimmed.toLowerCase() === 'custom' && customIntervalDays && customIntervalDays > 0) {
    return customIntervalDays === 1 ? 'Daily' : `Every ${customIntervalDays} days`
  }
  return trimmed
}

export function getDueUrgency(
  dueDate: string,
  status: TaskStatus,
  today: string = getTodayIso(),
): DueUrgency {
  if (status === 'completed') return 'completed'
  const normalized = normalizeDueDate(dueDate)
  if (!normalized) return 'unscheduled'
  const diff = daysBetween(today, normalized)
  if (diff < 0) return 'overdue'
  if (diff === 0) return 'due_today'
  if (diff <= 14) return 'due_soon'
  return 'upcoming'
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

export function formatShortDate(iso: string): string {
  const parts = parseIsoDate(iso)
  if (!parts) return 'Unscheduled'
  return `${SHORT_MONTHS[parts.month - 1]} ${parts.day}, ${parts.year}`
}

export function formatRelativeDue(
  dueDate: string,
  today: string = getTodayIso(),
): string {
  const normalized = normalizeDueDate(dueDate)
  if (!normalized) return 'No due date'
  const diff = daysBetween(today, normalized)
  if (diff < -1) return `${Math.abs(diff)} days overdue`
  if (diff === -1) return '1 day overdue'
  if (diff === 0) return 'Due today'
  if (diff === 1) return 'Due tomorrow'
  if (diff <= 30) return `In ${diff} days`
  return formatShortDate(normalized)
}

/** Numeric rank for sorting by recurrence cadence (shortest to longest, one-time last). */
export function frequencySortRank(
  frequency: string,
  customIntervalDays?: number,
): number {
  const interval = parseFrequencyInterval(frequency, customIntervalDays)
  if (!interval) return Number.MAX_SAFE_INTEGER
  if (interval.kind === 'days') return interval.amount
  if (interval.kind === 'months') return interval.amount * 30
  return interval.amount * 365
}
