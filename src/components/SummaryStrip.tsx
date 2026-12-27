import type { FilterView } from '../types'

interface SummaryStripProps {
  overdueCount: number
  dueSoonCount: number
  activeCount: number
  completedCount: number
  activeFilter: FilterView
  onSelectFilter: (view: FilterView) => void
}

export function SummaryStrip({
  overdueCount,
  dueSoonCount,
  activeCount,
  completedCount,
  activeFilter,
  onSelectFilter,
}: SummaryStripProps) {
  return (
    <section
      className="summary-strip"
      aria-label="Maintenance schedule summary"
    >
      <button
        id="summary-overdue"
        type="button"
        className={`summary-cell summary-cell--overdue ${activeFilter === 'overdue' ? 'summary-cell--active' : ''}`}
        onClick={() =>
          onSelectFilter(activeFilter === 'overdue' ? 'active' : 'overdue')
        }
      >
        <span className="summary-label">Overdue</span>
        <div className="summary-value-row">
          <span
            className={`summary-count ${overdueCount > 0 ? 'summary-count--danger' : ''}`}
          >
            {overdueCount}
          </span>
          <span className="summary-sub">
            {overdueCount === 0 ? 'All caught up' : 'Needs attention'}
          </span>
        </div>
      </button>

      <button
        id="summary-due-soon"
        type="button"
        className={`summary-cell summary-cell--due-soon ${activeFilter === 'due_soon' ? 'summary-cell--active' : ''}`}
        onClick={() =>
          onSelectFilter(activeFilter === 'due_soon' ? 'active' : 'due_soon')
        }
      >
        <span className="summary-label">Due in 14 Days</span>
        <div className="summary-value-row">
          <span
            className={`summary-count ${dueSoonCount > 0 ? 'summary-count--warning' : ''}`}
          >
            {dueSoonCount}
          </span>
          <span className="summary-sub">Next two weeks</span>
        </div>
      </button>

      <button
        id="summary-active"
        type="button"
        className={`summary-cell ${activeFilter === 'active' ? 'summary-cell--active' : ''}`}
        onClick={() => onSelectFilter('active')}
      >
        <span className="summary-label">Active Tasks</span>
        <div className="summary-value-row">
          <span className="summary-count">{activeCount}</span>
          <span className="summary-sub">Open items</span>
        </div>
      </button>

      <button
        id="summary-completed"
        type="button"
        className={`summary-cell ${activeFilter === 'completed' ? 'summary-cell--active' : ''}`}
        onClick={() =>
          onSelectFilter(activeFilter === 'completed' ? 'active' : 'completed')
        }
      >
        <span className="summary-label">Completed</span>
        <div className="summary-value-row">
          <span className="summary-count">{completedCount}</span>
          <span className="summary-sub">One-time archive</span>
        </div>
      </button>
    </section>
  )
}
