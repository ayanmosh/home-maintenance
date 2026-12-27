import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  PlugZap,
  RotateCcw,
  UploadCloud,
  WifiOff,
  X,
} from 'lucide-react'
import type {
  HASettings,
  HATestResult,
  ResolvedHASettings,
  SettingSource,
  SyncStatus,
} from '../types'
import { testHAConnection } from '../lib/haClient'
import { DEFAULT_HA_ENTITY } from '../lib/settings'

interface SettingsModalProps {
  resolvedSettings: ResolvedHASettings
  syncStatus: SyncStatus
  lastSyncedAt: string | null
  localTaskCount: number
  busy: boolean
  onClose: () => void
  onSaveAndSync: (nextSettings: HASettings) => Promise<void>
  onClearSaved: () => Promise<ResolvedHASettings>
  onTestResult: (result: HATestResult) => void
  onPushLocalToHA: (settings: HASettings) => Promise<void>
  onResetStarterTasks: () => void
}

function sourceLabel(src: SettingSource): string {
  if (src === 'localStorage') return 'localStorage'
  if (src === 'env') return '.env'
  return 'default'
}

const LOVELACE_YAML_SNIPPET = `type: iframe
url: /local/home-maintenance/index.html
aspect_ratio: 100%`

export function SettingsModal({
  resolvedSettings,
  syncStatus,
  lastSyncedAt,
  localTaskCount,
  busy,
  onClose,
  onSaveAndSync,
  onClearSaved,
  onTestResult,
  onPushLocalToHA,
  onResetStarterTasks,
}: SettingsModalProps) {
  const [baseUrl, setBaseUrl] = useState(() => resolvedSettings.effective.baseUrl)
  const [token, setToken] = useState(() => resolvedSettings.effective.token)
  const [entityId, setEntityId] = useState(
    () => resolvedSettings.effective.entityId || DEFAULT_HA_ENTITY,
  )
  const [showToken, setShowToken] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<HATestResult | null>(null)
  const [copiedYaml, setCopiedYaml] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !testing) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, testing, onClose])

  const draftSettings: HASettings = {
    baseUrl: baseUrl.trim(),
    token: token.trim(),
    entityId: entityId.trim() || DEFAULT_HA_ENTITY,
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await testHAConnection(draftSettings)
      setTestResult(result)
      onTestResult(result)
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    await onSaveAndSync(draftSettings)
    onClose()
  }

  const handleCopyYaml = async () => {
    try {
      await navigator.clipboard.writeText(LOVELACE_YAML_SNIPPET)
      setCopiedYaml(true)
      setTimeout(() => setCopiedYaml(false), 2000)
    } catch {
      // Clipboard may be unavailable inside restricted iframes
    }
  }

  const canUseCurrentOrigin =
    typeof window !== 'undefined' &&
    /^https?:\/\//.test(window.location.origin)

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !testing) onClose()
      }}
    >
      <div
        id="settings-modal"
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title" className="modal-title">
              Home Assistant Connection
            </h2>
            <p className="modal-subtitle">
              Sync with a Home Assistant To-do entity while keeping{' '}
              <code>localStorage</code> as an offline cache.
            </p>
          </div>
          <button
            type="button"
            className="row-action-btn"
            onClick={onClose}
            disabled={busy || testing}
            aria-label="Close settings dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="modal-body">
            <div className="form-field">
              <div className="form-label-row">
                <label htmlFor="ha-url-input" className="form-label">
                  Home Assistant Base URL
                </label>
                <span
                  className={`field-source-tag field-source-tag--${resolvedSettings.sources.baseUrl}`}
                >
                  {sourceLabel(resolvedSettings.sources.baseUrl)}
                </span>
              </div>
              <div className="input-group">
                <input
                  id="ha-url-input"
                  type="url"
                  className="input input-mono"
                  placeholder="http://homeassistant.local:8123"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
                {canUseCurrentOrigin && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setBaseUrl(window.location.origin)}
                    title="Fill with current window origin (ideal when served from /local/home-maintenance/)"
                  >
                    Use Origin
                  </button>
                )}
              </div>
              <p className="field-hint">
                Stored in <code>localStorage</code>; falls back to{' '}
                <code>VITE_HA_URL</code> when unset.
              </p>
            </div>

            <div className="form-field">
              <div className="form-label-row">
                <label htmlFor="ha-token-input" className="form-label">
                  Long-Lived Access Token
                </label>
                <span
                  className={`field-source-tag field-source-tag--${resolvedSettings.sources.token}`}
                >
                  {sourceLabel(resolvedSettings.sources.token)}
                </span>
              </div>
              <div className="input-group">
                <input
                  id="ha-token-input"
                  type={showToken ? 'text' : 'password'}
                  className="input input-mono"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                  autoComplete="off"
                  spellCheck={false}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  title={showToken ? 'Hide token' : 'Show token'}
                >
                  {showToken ? (
                    <EyeOff size={15} aria-hidden="true" />
                  ) : (
                    <Eye size={15} aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="field-hint">
                Generate under Home Assistant Profile → Security → Long-Lived
                Access Tokens (or set <code>VITE_HA_TOKEN</code>).
              </p>
            </div>

            <div className="form-field">
              <div className="form-label-row">
                <label htmlFor="ha-entity-input" className="form-label">
                  To-do Entity ID
                </label>
                <span
                  className={`field-source-tag field-source-tag--${resolvedSettings.sources.entityId}`}
                >
                  {sourceLabel(resolvedSettings.sources.entityId)}
                </span>
              </div>
              <input
                id="ha-entity-input"
                type="text"
                className="input input-mono"
                placeholder={DEFAULT_HA_ENTITY}
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
              />
              <p className="field-hint">
                Defaults to <code>{DEFAULT_HA_ENTITY}</code> (or{' '}
                <code>VITE_HA_ENTITY</code>).
              </p>
            </div>

            <div className="settings-tools-row">
              <button
                id="test-ha-connection-btn"
                type="button"
                className="btn btn-secondary"
                disabled={testing || busy}
                onClick={handleTest}
              >
                <PlugZap size={15} aria-hidden="true" />
                {testing ? 'Testing Connection…' : 'Test Connection'}
              </button>

              {lastSyncedAt && syncStatus === 'synced' && (
                <span className="field-hint">
                  Last synced{' '}
                  {new Date(lastSyncedAt).toLocaleString([], {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              )}
            </div>

            {testResult && (
              <div
                id="ha-test-result"
                className={`callout ${
                  testResult.ok
                    ? 'callout--success'
                    : testResult.status === 'auth_error'
                      ? 'callout--error'
                      : 'callout--warning'
                }`}
                role="status"
              >
                {testResult.ok ? (
                  <CheckCircle2
                    size={16}
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                ) : testResult.status === 'auth_error' ? (
                  <AlertTriangle
                    size={16}
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                ) : (
                  <WifiOff size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <details className="disclosure">
              <summary>
                <span>Local Cache & Seeding Tools</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="disclosure-body">
                <p className="field-hint" style={{ marginTop: 10 }}>
                  Seed a new <code>{draftSettings.entityId}</code> list in Home
                  Assistant from your current {localTaskCount} local tasks, or
                  restore starter examples while offline.
                </p>
                <div className="settings-tools-row" style={{ marginTop: 10 }}>
                  <button
                    id="push-local-to-ha-btn"
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={
                      busy ||
                      testing ||
                      !draftSettings.baseUrl ||
                      !draftSettings.token ||
                      localTaskCount === 0
                    }
                    onClick={() => onPushLocalToHA(draftSettings)}
                  >
                    <UploadCloud size={14} aria-hidden="true" />
                    Push {localTaskCount} Local Tasks to HA
                  </button>
                  <button
                    id="restore-starters-btn"
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy || testing}
                    onClick={onResetStarterTasks}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    Restore Starter Examples
                  </button>
                </div>
              </div>
            </details>

            <details className="disclosure">
              <summary>
                <span>Home Assistant Webpage Panel Deployment</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="disclosure-body">
                <p className="field-hint" style={{ marginTop: 10 }}>
                  This build uses relative paths (<code>base: &apos;./&apos;</code>
                  ). Copy <code>dist/</code> into{' '}
                  <code>/config/www/home-maintenance/</code> on your Home
                  Assistant host and add a Webpage card:
                </p>
                <pre className="code-block">{LOVELACE_YAML_SNIPPET}</pre>
                <div className="settings-tools-row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyYaml}
                  >
                    <Copy size={13} aria-hidden="true" />
                    {copiedYaml ? 'Copied YAML' : 'Copy Dashboard YAML'}
                  </button>
                </div>
                <p className="field-hint" style={{ marginTop: 10 }}>
                  When served from <code>/local/home-maintenance/</code>, requests
                  are same-origin (no CORS config needed). For standalone dev or
                  external hosts, add your origin to{' '}
                  <code>http.cors_allowed_origins</code> in{' '}
                  <code>configuration.yaml</code>.
                </p>
              </div>
            </details>
          </div>

          <div className="modal-footer">
            {resolvedSettings.hasStoredOverrides && (
              <button
                id="clear-ha-settings-btn"
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy || testing}
                onClick={async () => {
                  const next = await onClearSaved()
                  setBaseUrl(next.effective.baseUrl)
                  setToken(next.effective.token)
                  setEntityId(next.effective.entityId || DEFAULT_HA_ENTITY)
                  setTestResult(null)
                }}
              >
                Clear Saved
              </button>
            )}

            <div className="modal-footer-right">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={busy || testing}
              >
                Cancel
              </button>
              <button
                id="save-ha-settings-btn"
                type="submit"
                className="btn btn-primary"
                disabled={busy || testing}
              >
                {busy ? 'Syncing…' : 'Save & Sync'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
