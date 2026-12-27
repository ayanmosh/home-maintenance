import type { MaintenanceTask } from '../types'
import { addDays, getTodayIso } from './recurrence'

export const TASKS_STORAGE_KEY = 'home_maint_tasks_v1'
export const LAST_SYNC_STORAGE_KEY = 'home_maint_last_sync_v1'
export const THEME_STORAGE_KEY = 'home_maint_theme_v1'

export function createStarterTasks(today: string = getTodayIso()): MaintenanceTask[] {
  return [
    {
      id: 'starter-hvac-filter',
      summary: 'Replace HVAC MERV-13 Air Filter',
      status: 'needs_action',
      dueDate: addDays(today, -3),
      metadata: {
        category: 'HVAC',
        frequency: 'Quarterly',
        source: 'Manufacturer Guide',
        notes: 'Size 20×25×1 in hallway return grille. Check airflow arrow points toward furnace blower.',
        lastCompleted: addDays(today, -93),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-smoke-co',
      summary: 'Test Smoke & Carbon Monoxide Alarms',
      status: 'needs_action',
      dueDate: addDays(today, 2),
      metadata: {
        category: 'Safety',
        frequency: 'Monthly',
        source: 'Seasonal Checklist',
        notes: 'Press test button on hallway, kitchen, basement, and garage units. Verify smart interconnect alert.',
        lastCompleted: addDays(today, -28),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-water-heater',
      summary: 'Flush Water Heater Tank & Inspect Anode Rod',
      status: 'needs_action',
      dueDate: addDays(today, 9),
      metadata: {
        category: 'Plumbing',
        frequency: 'Semi-annually',
        source: 'Home Inspection',
        notes: 'Turn off burner/breaker, attach garden hose to drain valve, drain 3–5 gallons until sediment clears.',
        lastCompleted: addDays(today, -173),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-dishwasher-filter',
      summary: 'Clean Dishwasher Sump Filter & Spray Arms',
      status: 'needs_action',
      dueDate: addDays(today, 12),
      metadata: {
        category: 'Appliances',
        frequency: 'Monthly',
        source: 'Manufacturer Guide',
        notes: 'Rinse mesh cylinder under warm water and run a vinegar sanitize cycle.',
        lastCompleted: addDays(today, -18),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-gfci',
      summary: 'Test GFCI Outlets in Kitchen, Baths & Garage',
      status: 'needs_action',
      dueDate: addDays(today, 24),
      metadata: {
        category: 'Electrical',
        frequency: 'Quarterly',
        source: 'Manual',
        notes: 'Press TEST to confirm trip, verify outlet loses power, then press RESET firmly.',
        lastCompleted: addDays(today, -66),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-gutters',
      summary: 'Clear Roof Gutters & Downspout Extensions',
      status: 'needs_action',
      dueDate: addDays(today, 45),
      metadata: {
        category: 'Exterior',
        frequency: 'Semi-annually',
        source: 'Seasonal Checklist',
        notes: 'Check north eaves for moss buildup and verify downspout splash blocks drain away from foundation.',
        lastCompleted: addDays(today, -138),
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-dryer-vent',
      summary: 'Vacuum Dryer Exhaust Duct & Exterior Louver',
      status: 'needs_action',
      dueDate: addDays(today, 82),
      metadata: {
        category: 'Appliances',
        frequency: 'Annually',
        source: 'Home Inspection',
        notes: 'Use flexible rotary brush kit from exterior hood inward; confirm damper flap closes cleanly.',
      },
      syncedWithHa: false,
    },
    {
      id: 'starter-caulk-shower',
      summary: 'Re-caulk Primary Shower Perimeter Joint',
      status: 'completed',
      dueDate: addDays(today, -10),
      metadata: {
        category: 'Plumbing',
        frequency: 'One-time',
        source: 'Manual',
        notes: 'Stripped old silicone, cleaned with isopropyl alcohol, applied 100% neutral-cure mold-resistant silicone.',
        lastCompleted: addDays(today, -10),
      },
      syncedWithHa: false,
    },
  ]
}

export function loadCachedTasks(): { tasks: MaintenanceTask[]; initialized: boolean } {
  if (typeof window === 'undefined') {
    return { tasks: createStarterTasks(), initialized: false }
  }
  try {
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY)
    if (!raw) {
      const starters = createStarterTasks()
      window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(starters))
      return { tasks: starters, initialized: false }
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return { tasks: [], initialized: true }
    }
    return { tasks: parsed as MaintenanceTask[], initialized: true }
  } catch {
    return { tasks: createStarterTasks(), initialized: false }
  }
}

export function saveCachedTasks(tasks: MaintenanceTask[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks))
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadLastSyncIso(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(LAST_SYNC_STORAGE_KEY)
}

export function saveLastSyncIso(iso: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, iso)
}

export type ThemeMode = 'light' | 'dark'

export function loadThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function saveThemeMode(mode: ThemeMode): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(THEME_STORAGE_KEY, mode)
}
