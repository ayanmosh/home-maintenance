import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ClipboardCheck,
  Home,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  WifiOff,
  X,
} from 'lucide-react'
import type {
  FilterView,
  HASettings,
  HATestResult,
  MaintenanceTask,
  ResolvedHASettings,
  SortMode,
  SyncStatus,
  ToastItem,
} from './types'
import {
  addTodoItem,
  fetchTodoItems,
  HAApiError,
  removeTodoItem,
  updateTodoItem,
} from './lib/haClient'
import {
  advanceDueDate,
  daysBetween,
  frequencySortRank,
  getDueUrgency,
  getTodayIso,
  isRecurringFrequency,
} from './lib/recurrence'
import {
  clearStoredHASettings,
  loadResolvedSettings,
  saveHASettings,
} from './lib/settings'
import {
  createStarterTasks,
  loadCachedTasks,
  loadLastSyncIso,
  loadThemeMode,
  saveCachedTasks,
  saveLastSyncIso,
  saveThemeMode,
  type ThemeMode,
} from './lib/storage'
import { SettingsModal } from './components/SettingsModal'
import { SummaryStrip } from './components/SummaryStrip'
import { SyncStatusBadge } from './components/SyncStatusBadge'
import { getCategoryColor } from './lib/categories'
import { TaskModal, type TaskFormPayload } from './components/TaskModal'
import { TaskRow } from './components/TaskRow'
import { ToastStack } from './components/ToastStack'

interface TaskGroup {
  key: string
  title: string
  tone?: 'overdue' | 'due-soon'
  items: MaintenanceTask[]
}

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `local-${crypto.randomUUID()}`
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function App() {
  const [resolvedSettings, setResolvedSettings] = useState<ResolvedHASettings>(() =>
    loadResolvedSettings(),
  )
  const [tasks, setTasks] = useState<MaintenanceTask[]>(
    () => loadCachedTasks().tasks,
  )
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    loadResolvedSettings().isConfigured ? 'syncing' : 'offline',
  )
  const [syncErrorDetail, setSyncErrorDetail] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    loadLastSyncIso(),
  )
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemeMode())

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('')
  const [filterView, setFilterView] = useState<FilterView>('active')
  const [selectedCategory, setSelectedCategory] = useState<string>('All')
  const [sortMode, setSortMode] = useState<SortMode>('due_asc')

  // Modals & action busy flags
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [taskModalOpen, setTaskModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<MaintenanceTask | null>(null)
  const [mutating, setMutating] = useState(false)

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const toastTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  const today = getTodayIso()

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      toastTimers.current.delete(id)
    }
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>, durationMs = 6000) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }])
      const timer = setTimeout(() => {
        toastTimers.current.delete(id)
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, durationMs)
      toastTimers.current.set(id, timer)
    },
    [],
  )

  useEffect(() => {
    const timers = toastTimers.current
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  // Sync theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    saveThemeMode(theme)
  }, [theme])

  // Persist task cache whenever tasks change
  const commitTasks = useCallback((next: MaintenanceTask[]) => {
    setTasks(next)
    saveCachedTasks(next)
  }, [])

  // Fetch authoritative tasks from Home Assistant
  const syncFromHA = useCallback(
    async (
      settingsToUse: ResolvedHASettings,
      options: { quiet?: boolean; signal?: AbortSignal } = {},
    ): Promise<boolean> => {
      if (!settingsToUse.isConfigured) {
        setSyncStatus('offline')
        setSyncErrorDetail(null)
        return false
      }

      setSyncStatus('syncing')
      try {
        const fetched = await fetchTodoItems(
          settingsToUse.effective,
          options.signal,
        )
        commitTasks(fetched)
        const nowIso = new Date().toISOString()
        setLastSyncedAt(nowIso)
        saveLastSyncIso(nowIso)
        setSyncStatus('synced')
        setSyncErrorDetail(null)
        if (!options.quiet) {
          pushToast({
            kind: 'success',
            message: 'Synced with Home Assistant',
            detail: `${fetched.length} ${fetched.length === 1 ? 'item' : 'items'} loaded from ${settingsToUse.effective.entityId}`,
          })
        }
        return true
      } catch (err) {
        if (options.signal?.aborted) return false
        if (err instanceof HAApiError && err.kind === 'auth') {
          setSyncStatus('auth_error')
          setSyncErrorDetail(err.message)
          if (!options.quiet) {
            pushToast({
              kind: 'error',
              message: 'Home Assistant Auth Error',
              detail: err.message,
              actionLabel: 'Settings',
              onAction: () => setSettingsOpen(true),
            })
          }
          return false
        }

        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reach Home Assistant.'
        setSyncStatus('offline')
        setSyncErrorDetail(msg)
        if (!options.quiet) {
          pushToast({
            kind: 'warning',
            message: 'Offline / Local Only',
            detail: `${msg} Showing cached tasks from localStorage.`,
          })
        }
        return false
      }
    },
    [commitTasks, pushToast],
  )

  // Initial sync on load (syncStatus is already initialized to 'syncing' when configured)
  useEffect(() => {
    if (!resolvedSettings.isConfigured) return
    const controller = new AbortController()
    let active = true

    fetchTodoItems(resolvedSettings.effective, controller.signal)
      .then((fetched) => {
        if (!active) return
        commitTasks(fetched)
        const nowIso = new Date().toISOString()
        setLastSyncedAt(nowIso)
        saveLastSyncIso(nowIso)
        setSyncStatus('synced')
        setSyncErrorDetail(null)
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return
        if (err instanceof HAApiError && err.kind === 'auth') {
          setSyncStatus('auth_error')
          setSyncErrorDetail(err.message)
          return
        }
        setSyncStatus('offline')
        setSyncErrorDetail(
          err instanceof Error ? err.message : 'Unable to reach Home Assistant.',
        )
      })

    return () => {
      active = false
      controller.abort()
    }
    // Run once on initial mount using initial resolved settings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleMutationError = useCallback(
    (err: unknown, fallbackLabel: string) => {
      if (err instanceof HAApiError && err.kind === 'auth') {
        setSyncStatus('auth_error')
        setSyncErrorDetail(err.message)
        pushToast({
          kind: 'error',
          message: 'Saved locally — HA Auth Error',
          detail: err.message,
          actionLabel: 'Settings',
          onAction: () => setSettingsOpen(true),
        })
        return
      }
      const msg = err instanceof Error ? err.message : 'Network error'
      setSyncStatus('offline')
      setSyncErrorDetail(msg)
      pushToast({
        kind: 'warning',
        message: `${fallbackLabel} (local cache)`,
        detail: `Home Assistant unreachable: ${msg}`,
      })
    },
    [pushToast],
  )

  // Add or Edit Task
  const handleSaveTask = async (payload: TaskFormPayload) => {
    setMutating(true)
    const isEdit = Boolean(editingTask)

    try {
      if (editingTask) {
        const updatedTask: MaintenanceTask = {
          ...editingTask,
          summary: payload.summary,
          dueDate: payload.dueDate,
          metadata: payload.metadata,
        }

        commitTasks(
          tasks.map((t) => (t.id === editingTask.id ? updatedTask : t)),
        )
        setTaskModalOpen(false)
        setEditingTask(null)

        if (resolvedSettings.isConfigured) {
          try {
            await updateTodoItem(resolvedSettings.effective, editingTask, {
              summary: payload.summary,
              dueDate: payload.dueDate,
              status: editingTask.status,
              metadata: payload.metadata,
            })
            await syncFromHA(resolvedSettings, { quiet: true })
            pushToast({
              kind: 'success',
              message: `Updated "${payload.summary}"`,
              detail: `Synced to ${resolvedSettings.effective.entityId}`,
            })
          } catch (err) {
            handleMutationError(err, `Updated "${payload.summary}"`)
          }
        } else {
          pushToast({
            kind: 'info',
            message: `Updated "${payload.summary}"`,
            detail: 'Saved to localStorage (Offline / Local Only)',
          })
        }
      } else {
        const newLocalTask: MaintenanceTask = {
          id: generateLocalId(),
          summary: payload.summary,
          status: 'needs_action',
          dueDate: payload.dueDate,
          metadata: payload.metadata,
          syncedWithHa: false,
        }

        commitTasks([newLocalTask, ...tasks])
        setTaskModalOpen(false)
        setEditingTask(null)

        if (resolvedSettings.isConfigured) {
          try {
            await addTodoItem(resolvedSettings.effective, {
              summary: payload.summary,
              dueDate: payload.dueDate,
              metadata: payload.metadata,
            })
            // Re-fetch so the newly added item acquires its authoritative HA uid
            await syncFromHA(resolvedSettings, { quiet: true })
            pushToast({
              kind: 'success',
              message: `Added "${payload.summary}"`,
              detail: `Synced to ${resolvedSettings.effective.entityId}`,
            })
          } catch (err) {
            handleMutationError(err, `Added "${payload.summary}"`)
          }
        } else {
          pushToast({
            kind: 'info',
            message: `Added "${payload.summary}"`,
            detail: 'Saved to localStorage (Offline / Local Only)',
          })
        }
      }
    } finally {
      setMutating(false)
      if (!isEdit) {
        setEditingTask(null)
      }
    }
  }

  // Mark Done (Recurring advances due_date and keeps needs_action; One-time toggles completed)
  const handleMarkDone = async (task: MaintenanceTask) => {
    setMutating(true)
    const previousSnapshot = {
      status: task.status,
      dueDate: task.dueDate,
      metadata: { ...task.metadata },
    }
    const recurring = isRecurringFrequency(
      task.metadata.frequency,
      task.metadata.customIntervalDays,
    )

    try {
      if (recurring) {
        const nextDueDate = advanceDueDate(
          task.dueDate,
          task.metadata.frequency,
          task.metadata.customIntervalDays,
          today,
        )
        const nextMetadata = {
          ...task.metadata,
          lastCompleted: today,
        }
        const advancedTask: MaintenanceTask = {
          ...task,
          status: 'needs_action',
          dueDate: nextDueDate,
          metadata: nextMetadata,
        }

        commitTasks(tasks.map((t) => (t.id === task.id ? advancedTask : t)))

        const undoRecurring = async () => {
          const revertedTask: MaintenanceTask = {
            ...advancedTask,
            status: previousSnapshot.status,
            dueDate: previousSnapshot.dueDate,
            metadata: previousSnapshot.metadata,
          }
          setTasks((prev) => {
            const next = prev.map((t) => (t.id === task.id ? revertedTask : t))
            saveCachedTasks(next)
            return next
          })
          if (resolvedSettings.isConfigured) {
            try {
              await updateTodoItem(resolvedSettings.effective, advancedTask, {
                status: previousSnapshot.status,
                dueDate: previousSnapshot.dueDate,
                metadata: previousSnapshot.metadata,
              })
              await syncFromHA(resolvedSettings, { quiet: true })
            } catch (err) {
              handleMutationError(err, 'Reverted due date')
            }
          }
        }

        if (resolvedSettings.isConfigured) {
          try {
            await updateTodoItem(resolvedSettings.effective, task, {
              status: 'needs_action',
              dueDate: nextDueDate,
              metadata: nextMetadata,
            })
            await syncFromHA(resolvedSettings, { quiet: true })
            pushToast({
              kind: 'success',
              message: `Completed "${task.summary}"`,
              detail: `Next due date advanced to ${nextDueDate} (kept active for HA automations)`,
              actionLabel: 'Undo',
              onAction: () => void undoRecurring(),
            })
          } catch (err) {
            handleMutationError(
              err,
              `Advanced "${task.summary}" to ${nextDueDate}`,
            )
          }
        } else {
          pushToast({
            kind: 'success',
            message: `Completed "${task.summary}"`,
            detail: `Next due date advanced to ${nextDueDate}`,
            actionLabel: 'Undo',
            onAction: () => void undoRecurring(),
          })
        }
      } else {
        const nextStatus =
          task.status === 'completed' ? 'needs_action' : 'completed'
        const nextMetadata =
          nextStatus === 'completed'
            ? { ...task.metadata, lastCompleted: today }
            : task.metadata
        const toggledTask: MaintenanceTask = {
          ...task,
          status: nextStatus,
          metadata: nextMetadata,
        }

        commitTasks(tasks.map((t) => (t.id === task.id ? toggledTask : t)))

        if (resolvedSettings.isConfigured) {
          try {
            await updateTodoItem(resolvedSettings.effective, task, {
              status: nextStatus,
              dueDate: task.dueDate,
              metadata: nextMetadata,
            })
            await syncFromHA(resolvedSettings, { quiet: true })
            pushToast({
              kind: 'success',
              message:
                nextStatus === 'completed'
                  ? `Completed "${task.summary}"`
                  : `Reopened "${task.summary}"`,
              detail: `Synced to ${resolvedSettings.effective.entityId}`,
            })
          } catch (err) {
            handleMutationError(err, `Updated "${task.summary}"`)
          }
        } else {
          pushToast({
            kind: 'info',
            message:
              nextStatus === 'completed'
                ? `Completed "${task.summary}"`
                : `Reopened "${task.summary}"`,
            detail: 'Saved to localStorage',
          })
        }
      }
    } finally {
      setMutating(false)
    }
  }

  // Delete Task
  const handleDeleteTask = async (task: MaintenanceTask) => {
    setMutating(true)
    try {
      commitTasks(tasks.filter((t) => t.id !== task.id))

      if (resolvedSettings.isConfigured) {
        try {
          await removeTodoItem(resolvedSettings.effective, task)
          await syncFromHA(resolvedSettings, { quiet: true })
          pushToast({
            kind: 'info',
            message: `Deleted "${task.summary}"`,
            detail: `Removed from ${resolvedSettings.effective.entityId}`,
          })
        } catch (err) {
          handleMutationError(err, `Deleted "${task.summary}"`)
        }
      } else {
        pushToast({
          kind: 'info',
          message: `Deleted "${task.summary}"`,
          detail: 'Removed from localStorage',
        })
      }
    } finally {
      setMutating(false)
    }
  }

  // Settings Actions
  const handleSaveSettings = async (next: HASettings) => {
    const updated = saveHASettings(next)
    setResolvedSettings(updated)
    if (updated.isConfigured) {
      await syncFromHA(updated)
    } else {
      setSyncStatus('offline')
      setSyncErrorDetail(null)
      pushToast({
        kind: 'info',
        message: 'Switched to Offline / Local Only',
        detail: 'Tasks remain cached in localStorage.',
      })
    }
  }

  const handleClearSavedSettings = async (): Promise<ResolvedHASettings> => {
    const updated = clearStoredHASettings()
    setResolvedSettings(updated)
    if (updated.isConfigured) {
      await syncFromHA(updated)
    } else {
      setSyncStatus('offline')
      setSyncErrorDetail(null)
      pushToast({
        kind: 'info',
        message: 'Cleared saved HA settings',
        detail: 'Reverted to Vite .env defaults or Offline / Local Only.',
      })
    }
    return updated
  }

  const handleTestResult = (result: HATestResult) => {
    setSyncStatus(result.status)
    setSyncErrorDetail(result.ok ? null : result.message)
  }

  const handlePushLocalToHA = async (settingsToUse: HASettings) => {
    if (tasks.length === 0) return
    setMutating(true)
    try {
      const saved = saveHASettings(settingsToUse)
      setResolvedSettings(saved)
      for (const t of tasks) {
        await addTodoItem(saved.effective, {
          summary: t.summary,
          dueDate: t.dueDate,
          metadata: t.metadata,
        })
      }
      await syncFromHA(saved, { quiet: true })
      pushToast({
        kind: 'success',
        message: `Pushed ${tasks.length} tasks to Home Assistant`,
        detail: `Entity: ${saved.effective.entityId}`,
      })
      setSettingsOpen(false)
    } catch (err) {
      handleMutationError(err, 'Push to Home Assistant failed')
    } finally {
      setMutating(false)
    }
  }

  const handleResetStarterTasks = () => {
    const starters = createStarterTasks(today)
    commitTasks(starters)
    pushToast({
      kind: 'info',
      message: 'Restored starter maintenance examples',
      detail: `${starters.length} local tasks loaded into cache.`,
    })
  }

  // Computed metrics & categories
  const stats = useMemo(() => {
    let overdue = 0
    let dueSoon = 0
    let active = 0
    let completed = 0

    for (const task of tasks) {
      if (task.status === 'completed') {
        completed += 1
        continue
      }
      active += 1
      const urgency = getDueUrgency(task.dueDate, task.status, today)
      if (urgency === 'overdue') overdue += 1
      if (urgency === 'due_today' || urgency === 'due_soon') dueSoon += 1
    }

    return { overdue, dueSoon, active, completed }
  }, [tasks, today])

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const task of tasks) {
      const cat = task.metadata.category || 'General'
      counts.set(cat, (counts.get(cat) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [tasks])

  const existingCategories = useMemo(
    () => categoryCounts.map(([cat]) => cat),
    [categoryCounts],
  )

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const filtered = tasks.filter((task) => {
      if (
        selectedCategory !== 'All' &&
        (task.metadata.category || 'General') !== selectedCategory
      ) {
        return false
      }

      const urgency = getDueUrgency(task.dueDate, task.status, today)
      if (filterView === 'active' && task.status === 'completed') return false
      if (filterView === 'completed' && task.status !== 'completed') return false
      if (filterView === 'overdue' && urgency !== 'overdue') return false
      if (
        filterView === 'due_soon' &&
        urgency !== 'due_today' &&
        urgency !== 'due_soon'
      ) {
        return false
      }

      if (q) {
        const haystack = [
          task.summary,
          task.metadata.category,
          task.metadata.frequency,
          task.metadata.source,
          task.metadata.notes,
          task.dueDate,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })

    return [...filtered].sort((a, b) => {
      if (sortMode === 'title') {
        return a.summary.localeCompare(b.summary)
      }
      if (sortMode === 'category') {
        const cmp = a.metadata.category.localeCompare(b.metadata.category)
        if (cmp !== 0) return cmp
      }
      if (sortMode === 'frequency') {
        const cmp =
          frequencySortRank(
            a.metadata.frequency,
            a.metadata.customIntervalDays,
          ) -
          frequencySortRank(
            b.metadata.frequency,
            b.metadata.customIntervalDays,
          )
        if (cmp !== 0) return cmp
      }

      // Default due_asc (and tie-breaker): active before completed, soonest due date first
      if (a.status !== b.status) {
        return a.status === 'completed' ? 1 : -1
      }
      if (a.dueDate && b.dueDate) {
        const diff = a.dueDate.localeCompare(b.dueDate)
        if (diff !== 0) return diff
      } else if (a.dueDate) {
        return -1
      } else if (b.dueDate) {
        return 1
      }
      return a.summary.localeCompare(b.summary)
    })
  }, [tasks, selectedCategory, filterView, searchQuery, sortMode, today])

  const groupedTasks = useMemo<TaskGroup[]>(() => {
    if (filteredAndSorted.length === 0) return []

    if (sortMode !== 'due_asc') {
      const label =
        sortMode === 'category'
          ? 'Sorted by Category'
          : sortMode === 'frequency'
            ? 'Sorted by Recurrence Cadence'
            : 'Sorted Alphabetically'
      return [{ key: 'flat', title: label, items: filteredAndSorted }]
    }

    const overdue: MaintenanceTask[] = []
    const thisWeek: MaintenanceTask[] = []
    const thisMonth: MaintenanceTask[] = []
    const later: MaintenanceTask[] = []
    const completed: MaintenanceTask[] = []

    for (const task of filteredAndSorted) {
      if (task.status === 'completed') {
        completed.push(task)
        continue
      }
      if (!task.dueDate) {
        later.push(task)
        continue
      }
      const diff = daysBetween(today, task.dueDate)
      if (diff < 0) overdue.push(task)
      else if (diff <= 7) thisWeek.push(task)
      else if (diff <= 30) thisMonth.push(task)
      else later.push(task)
    }

    const groups: TaskGroup[] = []
    if (overdue.length > 0) {
      groups.push({
        key: 'overdue',
        title: 'Overdue',
        tone: 'overdue',
        items: overdue,
      })
    }
    if (thisWeek.length > 0) {
      groups.push({
        key: 'this-week',
        title: 'Due This Week',
        tone: 'due-soon',
        items: thisWeek,
      })
    }
    if (thisMonth.length > 0) {
      groups.push({
        key: 'this-month',
        title: 'Due Within 30 Days',
        items: thisMonth,
      })
    }
    if (later.length > 0) {
      groups.push({
        key: 'later',
        title: 'Upcoming & Unscheduled',
        items: later,
      })
    }
    if (completed.length > 0) {
      groups.push({
        key: 'completed',
        title: 'Completed One-Time Tasks',
        items: completed,
      })
    }
    return groups
  }, [filteredAndSorted, sortMode, today])

  const openAddModal = () => {
    setEditingTask(null)
    setTaskModalOpen(true)
  }

  const openEditModal = (task: MaintenanceTask) => {
    setEditingTask(task)
    setTaskModalOpen(true)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <Home size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <h1 className="brand-title">Home Maintenance</h1>
            <div className="brand-meta">
              <span>Home Assistant Ledger</span>
              <span aria-hidden="true">·</span>
              <code className="entity-code">
                {resolvedSettings.effective.entityId}
              </code>
            </div>
          </div>
        </div>

        <div className="header-actions">
          <SyncStatusBadge
            status={syncStatus}
            lastSyncedAt={lastSyncedAt}
            onClick={() => setSettingsOpen(true)}
          />

          <button
            id="refresh-sync-btn"
            type="button"
            className="btn btn-secondary btn-icon"
            disabled={syncStatus === 'syncing' || mutating}
            onClick={() => {
              if (resolvedSettings.isConfigured) {
                void syncFromHA(resolvedSettings)
              } else {
                setSettingsOpen(true)
              }
            }}
            title={
              resolvedSettings.isConfigured
                ? 'Sync now with Home Assistant'
                : 'Configure Home Assistant sync'
            }
            aria-label="Sync now with Home Assistant"
          >
            <RefreshCw
              size={15}
              className={syncStatus === 'syncing' ? 'spin' : undefined}
              aria-hidden="true"
            />
          </button>

          <button
            id="theme-toggle-btn"
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? (
              <Moon size={15} aria-hidden="true" />
            ) : (
              <Sun size={15} aria-hidden="true" />
            )}
          </button>

          <button
            id="open-settings-btn"
            type="button"
            className="btn btn-secondary"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={15} aria-hidden="true" />
            <span>Settings</span>
          </button>

          <button
            id="add-task-btn"
            type="button"
            className="btn btn-primary"
            onClick={openAddModal}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add Task</span>
          </button>
        </div>
      </header>

      {syncStatus === 'auth_error' && (
        <div
          id="auth-error-banner"
          className="status-banner status-banner--auth"
          role="alert"
        >
          <div className="status-banner-copy">
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>
              <strong>Home Assistant Authentication Error:</strong>{' '}
              {syncErrorDetail ||
                'Your Long-Lived Access Token was rejected (401/403). Showing cached tasks.'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-danger-soft btn-sm"
            onClick={() => setSettingsOpen(true)}
          >
            Update Token
          </button>
        </div>
      )}

      {syncStatus === 'offline' && !resolvedSettings.isConfigured && (
        <div
          id="offline-setup-banner"
          className="status-banner status-banner--offline"
        >
          <div className="status-banner-copy">
            <WifiOff size={15} style={{ flexShrink: 0 }} />
            <span>
              Running in <strong>Offline / Local Only</strong> mode backed by{' '}
              <code>localStorage</code>. Connect your Home Assistant instance in
              Settings to sync live with{' '}
              <code>{resolvedSettings.effective.entityId}</code>.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSettingsOpen(true)}
          >
            Connect HA
          </button>
        </div>
      )}

      <SummaryStrip
        overdueCount={stats.overdue}
        dueSoonCount={stats.dueSoon}
        activeCount={stats.active}
        completedCount={stats.completed}
        activeFilter={filterView}
        onSelectFilter={setFilterView}
      />

      <section className="toolbar" aria-label="Filter and sort maintenance tasks">
        <div className="toolbar-top">
          <div className="search-field">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              id="task-search-input"
              type="search"
              className="search-input"
              placeholder="Search tasks, notes, part numbers, or sources…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search maintenance tasks"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            className="segmented"
            role="tablist"
            aria-label="Filter by status"
          >
            {(
              [
                ['active', 'Active'],
                ['overdue', 'Overdue'],
                ['due_soon', 'Due Soon'],
                ['completed', 'Completed'],
                ['all', 'All'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filterView === value}
                className={`segmented-btn ${filterView === value ? 'segmented-btn--active' : ''}`}
                onClick={() => setFilterView(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            id="sort-mode-select"
            className="sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort tasks"
          >
            <option value="due_asc">Sort: Due Date</option>
            <option value="category">Sort: Category</option>
            <option value="frequency">Sort: Frequency</option>
            <option value="title">Sort: Title A–Z</option>
          </select>
        </div>

        <div className="category-strip" role="list" aria-label="Filter by category">
          <button
            type="button"
            className={`category-chip ${selectedCategory === 'All' ? 'category-chip--active' : ''}`}
            onClick={() => setSelectedCategory('All')}
          >
            <span>All Categories</span>
            <span className="category-chip-count">{tasks.length}</span>
          </button>
          {categoryCounts.map(([category, count]) => (
            <button
              key={category}
              type="button"
              className={`category-chip ${selectedCategory === category ? 'category-chip--active' : ''}`}
              onClick={() =>
                setSelectedCategory((prev) => (prev === category ? 'All' : category))
              }
            >
              <span
                className="cat-dot"
                style={{ backgroundColor: getCategoryColor(category) }}
                aria-hidden="true"
              />
              <span>{category}</span>
              <span className="category-chip-count">{count}</span>
            </button>
          ))}
        </div>
      </section>

      <main className="task-ledger">
        {groupedTasks.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <ClipboardCheck size={22} />
            </div>
            <h2 className="empty-state-title">
              {tasks.length === 0
                ? 'No maintenance tasks yet'
                : 'No tasks match your current filters'}
            </h2>
            <p className="empty-state-desc">
              {tasks.length === 0
                ? 'Add your first household upkeep item, or load starter examples from Settings.'
                : 'Try clearing your search query or switching to All Categories / All status.'}
            </p>
            <div className="empty-state-actions">
              {tasks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSearchQuery('')
                    setSelectedCategory('All')
                    setFilterView('all')
                  }}
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={openAddModal}
              >
                <Plus size={15} aria-hidden="true" />
                Add Maintenance Task
              </button>
            </div>
          </div>
        ) : (
          groupedTasks.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`group-heading-${group.key}`}
            >
              <div className="task-group-header">
                <h2
                  id={`group-heading-${group.key}`}
                  className={`task-group-title ${
                    group.tone ? `task-group-title--${group.tone}` : ''
                  }`}
                >
                  <span>{group.title}</span>
                  <span className="task-group-count">{group.items.length}</span>
                </h2>
              </div>
              <div className="task-group-list">
                {group.items.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    today={today}
                    busy={mutating}
                    onMarkDone={handleMarkDone}
                    onEdit={openEditModal}
                    onDelete={handleDeleteTask}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </main>

      {taskModalOpen && (
        <TaskModal
          key={editingTask?.id ?? 'new'}
          editingTask={editingTask}
          existingCategories={existingCategories}
          busy={mutating}
          onClose={() => {
            setTaskModalOpen(false)
            setEditingTask(null)
          }}
          onSubmit={handleSaveTask}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          resolvedSettings={resolvedSettings}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          localTaskCount={tasks.length}
          busy={mutating || syncStatus === 'syncing'}
          onClose={() => setSettingsOpen(false)}
          onSaveAndSync={handleSaveSettings}
          onClearSaved={handleClearSavedSettings}
          onTestResult={handleTestResult}
          onPushLocalToHA={handlePushLocalToHA}
          onResetStarterTasks={handleResetStarterTasks}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default App
