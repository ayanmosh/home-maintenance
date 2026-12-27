export type SyncStatus = 'synced' | 'offline' | 'auth_error' | 'syncing'

export type TaskStatus = 'needs_action' | 'completed'

export type FrequencyPreset =
  | 'One-time'
  | 'Weekly'
  | 'Bi-weekly'
  | 'Monthly'
  | 'Every 2 Months'
  | 'Quarterly'
  | 'Semi-annually'
  | 'Annually'
  | 'Custom'

export const FREQUENCY_PRESETS: readonly FrequencyPreset[] = [
  'One-time',
  'Weekly',
  'Bi-weekly',
  'Monthly',
  'Every 2 Months',
  'Quarterly',
  'Semi-annually',
  'Annually',
  'Custom',
] as const

export const DEFAULT_CATEGORIES = [
  'HVAC',
  'Plumbing',
  'Electrical',
  'Exterior',
  'Appliances',
  'Safety',
  'Yard & Garden',
  'General',
] as const

export const DEFAULT_SOURCES = [
  'Manual',
  'Home Inspection',
  'Manufacturer Guide',
  'Warranty',
  'HA Automation',
  'Seasonal Checklist',
] as const

export interface MaintenanceMetadata {
  category: string
  frequency: string
  customIntervalDays?: number
  source: string
  notes: string
  lastCompleted?: string
  /** Preserves any additional JSON properties written by external HA automations */
  extraFields?: Record<string, unknown>
}

export interface MaintenanceTask {
  id: string
  haUid?: string
  /** Original summary from HA used as fallback identifier if haUid is absent */
  haOriginalSummary?: string
  summary: string
  status: TaskStatus
  /** Calendar date in YYYY-MM-DD format, or empty string if unscheduled */
  dueDate: string
  metadata: MaintenanceMetadata
  syncedWithHa?: boolean
}

export interface HASettings {
  baseUrl: string
  token: string
  entityId: string
}

export type SettingSource = 'localStorage' | 'env' | 'default'

export interface ResolvedHASettings {
  effective: HASettings
  sources: {
    baseUrl: SettingSource
    token: SettingSource
    entityId: SettingSource
  }
  envDefaults: HASettings
  hasStoredOverrides: boolean
  isConfigured: boolean
}

export interface HATestResult {
  ok: boolean
  status: SyncStatus
  message: string
  itemCount?: number
  entityFriendlyName?: string
  httpStatus?: number
}

export type DueUrgency =
  | 'completed'
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'upcoming'
  | 'unscheduled'

export type FilterView = 'active' | 'overdue' | 'due_soon' | 'completed' | 'all'

export type SortMode = 'due_asc' | 'category' | 'frequency' | 'title'

export interface ToastItem {
  id: string
  kind: 'success' | 'info' | 'warning' | 'error'
  message: string
  detail?: string
  actionLabel?: string
  onAction?: () => void
}
