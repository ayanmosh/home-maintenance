import type { MaintenanceMetadata } from '../types'
import { normalizeDueDate } from './recurrence'

const KNOWN_KEYS = new Set([
  'category',
  'Category',
  'frequency',
  'Frequency',
  'source',
  'Source',
  'notes',
  'Notes',
  'customIntervalDays',
  'CustomIntervalDays',
  'intervalDays',
  'interval_days',
  'lastCompleted',
  'LastCompleted',
  'last_completed',
])

function readStringField(
  obj: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const val = obj[key]
    if (typeof val === 'string') {
      return val.trim()
    }
  }
  return undefined
}

function readPositiveIntField(
  obj: Record<string, unknown>,
  keys: string[],
): number | undefined {
  for (const key of keys) {
    const val = obj[key]
    if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
      return Math.round(val)
    }
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      const parsed = Number(val.trim())
      if (parsed >= 1) return parsed
    }
  }
  return undefined
}

/**
 * Parses metadata (Category, Frequency, Source, Notes) stored as JSON inside a
 * Home Assistant To-do item's `description` field. Falls back cleanly to plain
 * text notes when the description is empty or not a JSON object.
 */
export function parseDescriptionMetadata(
  rawDescription?: string | null,
): MaintenanceMetadata {
  const trimmed = (rawDescription ?? '').trim()
  if (!trimmed) {
    return {
      category: 'General',
      frequency: 'One-time',
      source: 'Home Assistant',
      notes: '',
    }
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>
        const category = readStringField(record, ['category', 'Category']) || 'General'
        const frequency = readStringField(record, ['frequency', 'Frequency']) || 'One-time'
        const source = readStringField(record, ['source', 'Source']) || 'Manual'
        const notes = readStringField(record, ['notes', 'Notes']) ?? ''
        const customIntervalDays = readPositiveIntField(record, [
          'customIntervalDays',
          'CustomIntervalDays',
          'intervalDays',
          'interval_days',
        ])
        const rawLastCompleted = readStringField(record, [
          'lastCompleted',
          'LastCompleted',
          'last_completed',
        ])
        const lastCompleted = normalizeDueDate(rawLastCompleted) || undefined

        const extraFields: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(record)) {
          if (!KNOWN_KEYS.has(k)) {
            extraFields[k] = v
          }
        }

        return {
          category,
          frequency,
          ...(customIntervalDays ? { customIntervalDays } : {}),
          source,
          notes,
          ...(lastCompleted ? { lastCompleted } : {}),
          ...(Object.keys(extraFields).length > 0 ? { extraFields } : {}),
        }
      }
    } catch {
      // Fall through to plain-text fallback
    }
  }

  return {
    category: 'General',
    frequency: 'One-time',
    source: 'Home Assistant',
    notes: trimmed,
  }
}

/**
 * Serializes task metadata cleanly into JSON for Home Assistant's `description` field.
 */
export function serializeDescriptionMetadata(
  metadata: MaintenanceMetadata,
): string {
  const payload: Record<string, unknown> = {
    ...(metadata.extraFields ?? {}),
    category: metadata.category.trim() || 'General',
    frequency: metadata.frequency.trim() || 'One-time',
    source: metadata.source.trim() || 'Manual',
    notes: metadata.notes.trim(),
  }

  if (
    metadata.frequency.trim().toLowerCase() === 'custom' &&
    metadata.customIntervalDays &&
    metadata.customIntervalDays >= 1
  ) {
    payload.customIntervalDays = Math.round(metadata.customIntervalDays)
  }

  if (metadata.lastCompleted) {
    const normalized = normalizeDueDate(metadata.lastCompleted)
    if (normalized) {
      payload.lastCompleted = normalized
    }
  }

  return JSON.stringify(payload)
}
