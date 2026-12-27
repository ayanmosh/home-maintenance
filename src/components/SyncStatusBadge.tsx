import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react'
import type { SyncStatus } from '../types'

interface SyncStatusBadgeProps {
  status: SyncStatus
  lastSyncedAt: string | null
  onClick: () => void
}

const STATUS_META: Record<
  SyncStatus,
  { label: string; title: string }
> = {
  synced: {
    label: 'Synced',
    title: 'Connected to Home Assistant To-do entity',
  },
  offline: {
    label: 'Offline / Local Only',
    title: 'Using localStorage offline cache — click to configure Home Assistant sync',
  },
  auth_error: {
    label: 'Auth Error',
    title: 'Home Assistant rejected the access token — click to update Settings',
  },
  syncing: {
    label: 'Syncing…',
    title: 'Communicating with Home Assistant REST API',
  },
}

export function SyncStatusBadge({
  status,
  lastSyncedAt,
  onClick,
}: SyncStatusBadgeProps) {
  const meta = STATUS_META[status]
  const tooltip =
    status === 'synced' && lastSyncedAt
      ? `${meta.title} (Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
      : meta.title

  return (
    <button
      id="sync-status-badge"
      type="button"
      className={`sync-badge sync-badge--${status}`}
      onClick={onClick}
      title={tooltip}
      aria-label={`Sync status: ${meta.label}. Open Home Assistant settings.`}
      data-sync-status={status}
    >
      {status === 'synced' && <CheckCircle2 size={14} aria-hidden="true" />}
      {status === 'offline' && <WifiOff size={14} aria-hidden="true" />}
      {status === 'auth_error' && <AlertTriangle size={14} aria-hidden="true" />}
      {status === 'syncing' && (
        <RefreshCw size={14} className="spin" aria-hidden="true" />
      )}
      <span>{meta.label}</span>
    </button>
  )
}
