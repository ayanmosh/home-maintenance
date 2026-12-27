import { useEffect, useState, type FormEvent } from 'react'
import { ChevronDown, Repeat, X } from 'lucide-react'
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SOURCES,
  FREQUENCY_PRESETS,
  type MaintenanceMetadata,
  type MaintenanceTask,
} from '../types'
import { serializeDescriptionMetadata } from '../lib/metadata'
import {
  addDays,
  addMonthsClamped,
  advanceDueDate,
  getTodayIso,
  isRecurringFrequency,
} from '../lib/recurrence'

export interface TaskFormPayload {
  summary: string
  dueDate: string
  metadata: MaintenanceMetadata
}

interface TaskModalProps {
  editingTask: MaintenanceTask | null
  existingCategories: string[]
  busy: boolean
  onClose: () => void
  onSubmit: (payload: TaskFormPayload) => Promise<void> | void
}

const PRESET_SET = new Set<string>(FREQUENCY_PRESETS)

export function TaskModal({
  editingTask,
  existingCategories,
  busy,
  onClose,
  onSubmit,
}: TaskModalProps) {
  const today = getTodayIso()
  const [summary, setSummary] = useState(() => editingTask?.summary ?? '')
  const [dueDate, setDueDate] = useState(
    () => editingTask?.dueDate ?? addMonthsClamped(today, 1),
  )
  const [category, setCategory] = useState(
    () => editingTask?.metadata.category || (editingTask ? 'General' : 'HVAC'),
  )
  const [frequency, setFrequency] = useState(
    () =>
      editingTask?.metadata.frequency ||
      (editingTask ? 'One-time' : 'Quarterly'),
  )
  const [customIntervalDays, setCustomIntervalDays] = useState(() =>
    String(editingTask?.metadata.customIntervalDays ?? 45),
  )
  const [source, setSource] = useState(
    () => editingTask?.metadata.source || 'Manual',
  )
  const [notes, setNotes] = useState(() => editingTask?.metadata.notes ?? '')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const parsedCustomDays =
    frequency === 'Custom' ? Math.max(1, Number(customIntervalDays) || 0) : undefined
  const recurring = isRecurringFrequency(frequency, parsedCustomDays)
  const previewNextDue = recurring
    ? advanceDueDate(dueDate, frequency, parsedCustomDays, today)
    : ''

  const mergedCategories = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...existingCategories]),
  )
  const frequencyOptions = PRESET_SET.has(frequency)
    ? [...FREQUENCY_PRESETS]
    : [...FREQUENCY_PRESETS, frequency]

  const previewMetadata: MaintenanceMetadata = {
    category: category.trim() || 'General',
    frequency: frequency.trim() || 'One-time',
    ...(frequency === 'Custom' && parsedCustomDays
      ? { customIntervalDays: parsedCustomDays }
      : {}),
    source: source.trim() || 'Manual',
    notes: notes.trim(),
    ...(editingTask?.metadata.lastCompleted
      ? { lastCompleted: editingTask.metadata.lastCompleted }
      : {}),
    ...(editingTask?.metadata.extraFields
      ? { extraFields: editingTask.metadata.extraFields }
      : {}),
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!summary.trim()) {
      setError('Please enter a maintenance task title.')
      return
    }
    if (frequency === 'Custom' && (!parsedCustomDays || parsedCustomDays < 1)) {
      setError('Custom recurrence interval must be at least 1 day.')
      return
    }
    setError('')
    await onSubmit({
      summary: summary.trim(),
      dueDate: dueDate.trim(),
      metadata: previewMetadata,
    })
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div
        id="task-modal"
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="task-modal-title" className="modal-title">
              {editingTask ? 'Edit Maintenance Task' : 'Add Maintenance Task'}
            </h2>
            <p className="modal-subtitle">
              Metadata is stored cleanly as JSON inside the Home Assistant To-do
              description field.
            </p>
          </div>
          <button
            type="button"
            className="row-action-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close task dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && (
              <div className="callout callout--error" role="alert">
                {error}
              </div>
            )}

            <div className="form-field">
              <label htmlFor="task-summary-input" className="form-label">
                Task Title
              </label>
              <input
                id="task-summary-input"
                type="text"
                className="input"
                placeholder="e.g., Replace HVAC MERV-13 Air Filter"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                autoFocus
                required
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="task-due-input" className="form-label">
                  Due Date
                </label>
                <input
                  id="task-due-input"
                  type="date"
                  className="input input-mono"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
                <div className="quick-pills">
                  <button
                    type="button"
                    className="quick-pill"
                    onClick={() => setDueDate(today)}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="quick-pill"
                    onClick={() => setDueDate(addDays(today, 7))}
                  >
                    +1 wk
                  </button>
                  <button
                    type="button"
                    className="quick-pill"
                    onClick={() => setDueDate(addMonthsClamped(today, 1))}
                  >
                    +1 mo
                  </button>
                  <button
                    type="button"
                    className="quick-pill"
                    onClick={() => setDueDate(addMonthsClamped(today, 3))}
                  >
                    +3 mo
                  </button>
                  {dueDate && (
                    <button
                      type="button"
                      className="quick-pill"
                      onClick={() => setDueDate('')}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="task-category-input" className="form-label">
                  Category
                </label>
                <input
                  id="task-category-input"
                  type="text"
                  list="category-suggestions"
                  className="input"
                  placeholder="HVAC, Plumbing, Safety..."
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
                <datalist id="category-suggestions">
                  {mergedCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="task-frequency-select" className="form-label">
                  Frequency
                </label>
                <select
                  id="task-frequency-select"
                  className="select"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                >
                  {frequencyOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {frequency === 'Custom' ? (
                <div className="form-field">
                  <label htmlFor="task-custom-days-input" className="form-label">
                    Interval (Days)
                  </label>
                  <input
                    id="task-custom-days-input"
                    type="number"
                    min={1}
                    max={3650}
                    className="input input-mono"
                    value={customIntervalDays}
                    onChange={(e) => setCustomIntervalDays(e.target.value)}
                  />
                </div>
              ) : (
                <div className="form-field">
                  <label htmlFor="task-source-input" className="form-label">
                    Source
                  </label>
                  <input
                    id="task-source-input"
                    type="text"
                    list="source-suggestions"
                    className="input"
                    placeholder="Manual, Home Inspection..."
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  />
                  <datalist id="source-suggestions">
                    {DEFAULT_SOURCES.map((src) => (
                      <option key={src} value={src} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>

            {frequency === 'Custom' && (
              <div className="form-field">
                <label htmlFor="task-source-input-custom" className="form-label">
                  Source
                </label>
                <input
                  id="task-source-input-custom"
                  type="text"
                  list="source-suggestions"
                  className="input"
                  placeholder="Manual, Home Inspection..."
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
                <datalist id="source-suggestions">
                  {DEFAULT_SOURCES.map((src) => (
                    <option key={src} value={src} />
                  ))}
                </datalist>
              </div>
            )}

            {recurring && (
              <div className="callout callout--success">
                <Repeat size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Recurring schedule:</strong> Marking this task done will
                  advance <code>due_date</code> to{' '}
                  <strong>{previewNextDue}</strong> and keep it active (
                  <code>needs_action</code>) so Home Assistant automations keep
                  firing.
                </span>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="task-notes-input" className="form-label">
                Notes & Part Numbers
              </label>
              <textarea
                id="task-notes-input"
                className="textarea"
                placeholder="Filter sizes, shutoff locations, tool notes, or contractor contact..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <details className="disclosure">
              <summary>
                <span>Home Assistant Description JSON Preview</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="disclosure-body">
                <pre className="code-block">
                  {serializeDescriptionMetadata(previewMetadata)}
                </pre>
              </div>
            </details>
          </div>

          <div className="modal-footer">
            <div className="modal-footer-right">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                id="save-task-btn"
                type="submit"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy
                  ? 'Saving…'
                  : editingTask
                    ? 'Save Changes'
                    : 'Add Task'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
