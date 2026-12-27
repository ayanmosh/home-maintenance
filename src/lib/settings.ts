import type { HASettings, ResolvedHASettings, SettingSource } from '../types'

export const SETTINGS_STORAGE_KEY = 'home_maint_ha_settings_v1'
export const DEFAULT_HA_ENTITY = 'todo.home_maintenance'

interface StoredSettingsShape {
  baseUrl?: string
  token?: string
  entityId?: string
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

export function normalizeEntityId(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return DEFAULT_HA_ENTITY
  return trimmed.includes('.') ? trimmed : `todo.${trimmed}`
}

export function readEnvDefaults(
  env: Record<string, string | boolean | undefined> = import.meta.env as Record<
    string,
    string | boolean | undefined
  >,
): HASettings {
  const rawUrl = typeof env.VITE_HA_URL === 'string' ? env.VITE_HA_URL : ''
  const rawToken = typeof env.VITE_HA_TOKEN === 'string' ? env.VITE_HA_TOKEN : ''
  const rawEntity = typeof env.VITE_HA_ENTITY === 'string' ? env.VITE_HA_ENTITY : ''

  return {
    baseUrl: normalizeBaseUrl(rawUrl),
    token: rawToken.trim(),
    entityId: rawEntity.trim() ? normalizeEntityId(rawEntity) : DEFAULT_HA_ENTITY,
  }
}

export function readStoredSettings(
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): StoredSettingsShape | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const obj = parsed as Record<string, unknown>
    return {
      baseUrl: typeof obj.baseUrl === 'string' ? obj.baseUrl : undefined,
      token: typeof obj.token === 'string' ? obj.token : undefined,
      entityId: typeof obj.entityId === 'string' ? obj.entityId : undefined,
    }
  } catch {
    return null
  }
}

export function resolveSettings(
  stored: StoredSettingsShape | null,
  envDefaults: HASettings,
  rawEnvEntityPresent: boolean,
): ResolvedHASettings {
  const storedBaseUrl = stored?.baseUrl !== undefined ? normalizeBaseUrl(stored.baseUrl) : undefined
  const storedToken = stored?.token !== undefined ? stored.token.trim() : undefined
  const storedEntity = stored?.entityId !== undefined ? stored.entityId.trim() : undefined

  let baseUrl = ''
  let baseUrlSource: SettingSource = 'default'
  if (storedBaseUrl) {
    baseUrl = storedBaseUrl
    baseUrlSource = 'localStorage'
  } else if (envDefaults.baseUrl) {
    baseUrl = envDefaults.baseUrl
    baseUrlSource = 'env'
  }

  let token = ''
  let tokenSource: SettingSource = 'default'
  if (storedToken) {
    token = storedToken
    tokenSource = 'localStorage'
  } else if (envDefaults.token) {
    token = envDefaults.token
    tokenSource = 'env'
  }

  let entityId = DEFAULT_HA_ENTITY
  let entitySource: SettingSource = 'default'
  if (storedEntity) {
    entityId = normalizeEntityId(storedEntity)
    entitySource = 'localStorage'
  } else if (rawEnvEntityPresent && envDefaults.entityId) {
    entityId = envDefaults.entityId
    entitySource = 'env'
  }

  const hasStoredOverrides = Boolean(storedBaseUrl || storedToken || storedEntity)

  return {
    effective: { baseUrl, token, entityId },
    sources: {
      baseUrl: baseUrlSource,
      token: tokenSource,
      entityId: entitySource,
    },
    envDefaults,
    hasStoredOverrides,
    isConfigured: Boolean(baseUrl && token && entityId),
  }
}

export function loadResolvedSettings(): ResolvedHASettings {
  const env = import.meta.env as Record<string, string | boolean | undefined>
  const envDefaults = readEnvDefaults(env)
  const rawEnvEntityPresent =
    typeof env.VITE_HA_ENTITY === 'string' && env.VITE_HA_ENTITY.trim().length > 0
  const stored = readStoredSettings()
  return resolveSettings(stored, envDefaults, rawEnvEntityPresent)
}

export function saveHASettings(settings: HASettings): ResolvedHASettings {
  const normalized: StoredSettingsShape = {
    baseUrl: normalizeBaseUrl(settings.baseUrl),
    token: settings.token.trim(),
    entityId: settings.entityId.trim()
      ? normalizeEntityId(settings.entityId)
      : '',
  }

  if (typeof window !== 'undefined') {
    if (!normalized.baseUrl && !normalized.token && !normalized.entityId) {
      window.localStorage.removeItem(SETTINGS_STORAGE_KEY)
    } else {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized))
    }
  }

  return loadResolvedSettings()
}

export function clearStoredHASettings(): ResolvedHASettings {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SETTINGS_STORAGE_KEY)
  }
  return loadResolvedSettings()
}
