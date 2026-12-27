import { useState } from 'react'
import {
  Check,
  Pencil,
  Repeat,
  RotateCw,
  Tag,
  Trash2,
} from 'lucide-react'
import type { MaintenanceTask } from '../types'
import {
  advanceDueDate,
  formatFrequencyLabel,
  formatRelativeDue,
  formatShortDate,
  getDueUrgency,
  isRecurringFrequency,
} from '../lib/recurrence'

import { getCategoryColor } from '../lib/categories'

interface TaskRowProps {
  task: MaintenanceTask
  today: string
  busy: boolean
  onMarkDone: (task: MaintenanceTask) => void
  onEdit: (task: MaintenanceTask) => void
  onDelete: (task: MaintenanceTask) => void
}

export function TaskRow({
  task,
  today,
  busy,
  onMarkDone,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [notesExpanded, setNotesExpanded] = useState(false)

  const recurring = isRecurringFrequency(
    task.metadata.frequency,
    task.metadata.customIntervalDays,
  )
  const isCompleted = task.status === 'completed'
  const urgency = getDueUrgency(task.dueDate, task.status, today)
  const freqLabel = formatFrequencyLabel(
    task.metadata.frequency,
    task.metadata.customIntervalDays,
  )
  const nextDuePreview = recurring
    ? advanceDueDate(
        task.dueDate,
        task.metadata.frequency,
        task.metadata.customIntervalDays,
        today,
      )
    : ''

  const checkTitle = recurring
    ? `Mark done & advance due date to ${nextDuePreview}`
    : isCompleted
      ? 'Mark as active again'
      : 'Mark task completed'

  const notesLong = task.metadata.notes.length > 130

  return (
    <article
      className={`task-row ${isCompleted ? 'task-row--completed' : ''}`}
      data-task-id={task.id}
    >
      <button
        type="button"
        className={`task-check-btn ${
          isCompleted
            ? 'task-check-btn--done'
            : recurring
              ? 'task-check-btn--recurring'
              : ''
        }`}
        disabled={busy}
        onClick={() => onMarkDone(task)}
        title={checkTitle}
        aria-label={`${checkTitle}: ${task.summary}`}
      >
        {isCompleted ? (
          <Check size={14} strokeWidth={2.75} aria-hidden="true" />
        ) : recurring ? (
          <RotateCw size={13} strokeWidth={2.3} aria-hidden="true" />
        ) : (
          <Check size={14} strokeWidth={2.6} aria-hidden="true" />
        )}
      </button>

      <div className="task-main">
        <div className="task-title-line">
          <h3 className="task-title">{task.summary}</h3>
        </div>

        <div className="task-meta-row">
          <span className="meta-pill">
            <span
              className="cat-dot"
              style={{ backgroundColor: getCategoryColor(task.metadata.category) }}
              aria-hidden="true"
            />
            {task.metadata.category}
          </span>

          <span
            className={`meta-pill ${recurring ? 'meta-pill--recurring' : ''}`}
            title={
              recurring
                ? `Recurring (${freqLabel}): marking done advances due date to ${nextDuePreview}`
                : 'One-time task'
            }
          >
            {recurring && <Repeat size={11} aria-hidden="true" />}
            {freqLabel}
          </span>

          {task.metadata.source && (
            <span className="meta-pill">
              <Tag size={11} aria-hidden="true" />
              {task.metadata.source}
            </span>
          )}

          {task.metadata.lastCompleted && (
            <span className="meta-pill meta-pill--last-done">
              Last done {formatShortDate(task.metadata.lastCompleted)}
            </span>
          )}
        </div>

        {task.metadata.notes && (
          <>
            <p
              className={`task-notes ${notesExpanded ? 'task-notes--expanded' : ''}`}
            >
              {task.metadata.notes}
            </p>
            {notesLong && (
              <button
                type="button"
                className="notes-toggle"
                onClick={() => setNotesExpanded((prev) => !prev)}
              >
                {notesExpanded ? 'Show less' : 'Read full note'}
              </button>
            )}
          </>
        )}
      </div>

      <div className="task-right">
        <div className="due-block">
          <div className={`due-relative due-relative--${urgency}`}>
            {isCompleted
              ? 'Completed'
              : formatRelativeDue(task.dueDate, today)}
          </div>
          <div className="due-iso">
            {task.dueDate ? task.dueDate : 'Unscheduled'}
          </div>
        </div>

        <div className="row-actions">
          {confirmingDelete ? (
            <div className="delete-confirm-inline">
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                disabled={busy}
                onClick={() => {
                  setConfirmingDelete(false)
                  onDelete(task)
                }}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="row-action-btn"
                disabled={busy}
                onClick={() => onEdit(task)}
                title="Edit task"
                aria-label={`Edit ${task.summary}`}
              >
                <Pencil size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="row-action-btn row-action-btn--danger"
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
                title="Delete task"
                aria-label={`Delete ${task.summary}`}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}
