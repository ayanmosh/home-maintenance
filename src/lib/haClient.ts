import type {
  HASettings,
  HATestResult,
  MaintenanceMetadata,
  MaintenanceTask,
  TaskStatus,
} from '../types'
import {
  parseDescriptionMetadata,
  serializeDescriptionMetadata,
} from './metadata'
import { normalizeDueDate } from './recurrence'
import { normalizeBaseUrl, normalizeEntityId } from './settings'

export type HAErrorKind =
  | 'auth'
  | 'network'
  | 'entity_not_found'
  | 'server'
  | 'config'

export class HAApiError extends Error {
  readonly kind: HAErrorKind
  readonly httpStatus?: number

  constructor(kind: HAErrorKind, message: string, httpStatus?: number) {
    super(message)
    this.name = 'HAApiError'
    this.kind = kind
    this.httpStatus = httpStatus
  }
}

interface RawHATodoItem {
  uid?: string
  summary?: string
  status?: string
  due?: string | null
  description?: string | null
}

const REQUEST_TIMEOUT_MS = 12_000

function buildHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
  }
}

function validateConfig(settings: HASettings): {
  baseUrl: string
  token: string
  entityId: string
} {
  const baseUrl = normalizeBaseUrl(settings.baseUrl)
  const token = settings.token.trim()
  const entityId = normalizeEntityId(settings.entityId)

  if (!baseUrl) {
    throw new HAApiError('config', 'Home Assistant Base URL is required.')
  }
  if (!token) {
    throw new HAApiError('config', 'Long-Lived Access Token is required.')
  }
  return { baseUrl, token, entityId }
}

async function haFetch(
  url: string,
  options: RequestInit,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  const onExternalAbort = () => controller.abort()
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    })
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new HAApiError('network', 'Request cancelled.')
    }
    const detail =
      err instanceof DOMException && err.name === 'AbortError'
        ? 'Connection timed out after 12 seconds.'
        : 'Network or CORS error reaching Home Assistant.'
    throw new HAApiError('network', detail)
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text()
    if (!text) return `HTTP ${response.status}`
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string }
      return parsed.message || parsed.error || text.slice(0, 180)
    } catch {
      return text.slice(0, 180)
    }
  } catch {
    return `HTTP ${response.status}`
  }
}

function throwForStatus(status: number, detail: string): never {
  if (status === 401 || status === 403) {
    throw new HAApiError(
      'auth',
      `Authentication failed (HTTP ${status}). Check your Long-Lived Access Token.`,
      status,
    )
  }
  if (status === 404) {
    throw new HAApiError('entity_not_found', detail || 'Entity not found (HTTP 404).', status)
  }
  throw new HAApiError('server', `Home Assistant error (HTTP ${status}): ${detail}`, status)
}

function extractItemsFromResponse(
  payload: unknown,
  entityId: string,
): RawHATodoItem[] {
  if (!payload || typeof payload !== 'object') return []
  const obj = payload as Record<string, unknown>

  // Standard HA Core REST API shape: { changed_states: [...], service_response: { "todo.foo": { items: [...] } } }
  const serviceResponse =
    obj.service_response && typeof obj.service_response === 'object'
      ? (obj.service_response as Record<string, unknown>)
      : obj

  const exactEntry = serviceResponse[entityId]
  if (exactEntry && typeof exactEntry === 'object') {
    const items = (exactEntry as Record<string, unknown>).items
    if (Array.isArray(items)) return items as RawHATodoItem[]
  }

  // Case-insensitive entity match or single-key fallback
  const targetLower = entityId.toLowerCase()
  for (const [key, value] of Object.entries(serviceResponse)) {
    if (key.toLowerCase() === targetLower && value && typeof value === 'object') {
      const items = (value as Record<string, unknown>).items
      if (Array.isArray(items)) return items as RawHATodoItem[]
    }
  }

  for (const value of Object.values(serviceResponse)) {
    if (value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>).items)) {
      return (value as Record<string, unknown>).items as RawHATodoItem[]
    }
  }

  return []
}

function mapRawItemToTask(raw: RawHATodoItem, index: number): MaintenanceTask {
  const summary = (raw.summary ?? '').trim() || 'Untitled Task'
  const status: TaskStatus = raw.status === 'completed' ? 'completed' : 'needs_action'
  const haUid = typeof raw.uid === 'string' && raw.uid.trim() ? raw.uid.trim() : undefined
  const id = haUid ?? `ha-${index}-${summary.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  return {
    id,
    haUid,
    haOriginalSummary: summary,
    summary,
    status,
    dueDate: normalizeDueDate(raw.due),
    metadata: parseDescriptionMetadata(raw.description),
    syncedWithHa: true,
  }
}

/**
 * Fetches all To-do items via POST /api/services/todo/get_items?return_response.
 */
export async function fetchTodoItems(
  settings: HASettings,
  signal?: AbortSignal,
): Promise<MaintenanceTask[]> {
  const { baseUrl, token, entityId } = validateConfig(settings)

  const response = await haFetch(
    `${baseUrl}/api/services/todo/get_items?return_response`,
    {
      method: 'POST',
      headers: buildHeaders(token),
      body: JSON.stringify({ entity_id: entityId }),
    },
    signal,
  )

  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throwForStatus(response.status, detail)
  }

  const data: unknown = await response.json()
  const rawItems = extractItemsFromResponse(data, entityId)
  return rawItems.map(mapRawItemToTask)
}

/**
 * Tests Home Assistant authentication, entity existence, and todo.get_items access.
 */
export async function testHAConnection(settings: HASettings): Promise<HATestResult> {
  let validated: { baseUrl: string; token: string; entityId: string }
  try {
    validated = validateConfig(settings)
  } catch (err) {
    return {
      ok: false,
      status: 'offline',
      message: err instanceof Error ? err.message : 'Incomplete settings.',
    }
  }

  const { baseUrl, token, entityId } = validated

  // 1. Probe entity state to cleanly separate auth failures from missing entities
  try {
    const stateRes = await haFetch(
      `${baseUrl}/api/states/${encodeURIComponent(entityId)}`,
      {
        method: 'GET',
        headers: buildHeaders(token),
      },
    )

    if (stateRes.status === 401 || stateRes.status === 403) {
      return {
        ok: false,
        status: 'auth_error',
        httpStatus: stateRes.status,
        message: `Authentication failed (HTTP ${stateRes.status}). Verify your Long-Lived Access Token.`,
      }
    }

    if (stateRes.status === 404) {
      return {
        ok: false,
        status: 'offline',
        httpStatus: 404,
        message: `Connected to Home Assistant, but entity "${entityId}" was not found. Create a Local To-do list with that entity ID in Home Assistant.`,
      }
    }

    if (!stateRes.ok) {
      const detail = await readErrorMessage(stateRes)
      return {
        ok: false,
        status: 'offline',
        httpStatus: stateRes.status,
        message: `Home Assistant returned HTTP ${stateRes.status}: ${detail}`,
      }
    }

    let friendlyName: string | undefined
    try {
      const stateJson = (await stateRes.json()) as {
        attributes?: { friendly_name?: string }
      }
      friendlyName = stateJson.attributes?.friendly_name
    } catch {
      // Optional metadata
    }

    // 2. Verify todo.get_items?return_response works end-to-end
    const items = await fetchTodoItems(validated)
    return {
      ok: true,
      status: 'synced',
      httpStatus: 200,
      itemCount: items.length,
      entityFriendlyName: friendlyName,
      message: `Connected to ${friendlyName ? `"${friendlyName}" (${entityId})` : entityId} — ${items.length} ${items.length === 1 ? 'item' : 'items'} loaded.`,
    }
  } catch (err) {
    if (err instanceof HAApiError) {
      if (err.kind === 'auth') {
        return {
          ok: false,
          status: 'auth_error',
          httpStatus: err.httpStatus,
          message: err.message,
        }
      }
      return {
        ok: false,
        status: 'offline',
        httpStatus: err.httpStatus,
        message: `${err.message} Check Base URL, network reachability, or cors_allowed_origins in configuration.yaml.`,
      }
    }
    return {
      ok: false,
      status: 'offline',
      message: 'Unable to reach Home Assistant. App will continue using localStorage cache.',
    }
  }
}

export interface AddTodoInput {
  summary: string
  dueDate?: string
  metadata: MaintenanceMetadata
}

export async function addTodoItem(
  settings: HASettings,
  input: AddTodoInput,
): Promise<void> {
  const { baseUrl, token, entityId } = validateConfig(settings)

  const body: Record<string, unknown> = {
    entity_id: entityId,
    item: input.summary.trim(),
    description: serializeDescriptionMetadata(input.metadata),
  }

  const normalizedDue = normalizeDueDate(input.dueDate)
  if (normalizedDue) {
    body.due_date = normalizedDue
  }

  const response = await haFetch(`${baseUrl}/api/services/todo/add_item`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throwForStatus(response.status, detail)
  }
}

export interface UpdateTodoInput {
  summary?: string
  status?: TaskStatus
  dueDate?: string | null
  metadata?: MaintenanceMetadata
}

export async function updateTodoItem(
  settings: HASettings,
  task: MaintenanceTask,
  updates: UpdateTodoInput,
): Promise<void> {
  const { baseUrl, token, entityId } = validateConfig(settings)

  const itemIdentifier = task.haUid || task.haOriginalSummary || task.summary
  const nextSummary = (updates.summary ?? task.summary).trim()
  const prevSummary = (task.haOriginalSummary || task.summary).trim()

  const body: Record<string, unknown> = {
    entity_id: entityId,
    item: itemIdentifier,
    status: updates.status ?? task.status,
    description: serializeDescriptionMetadata(updates.metadata ?? task.metadata),
  }

  if (nextSummary && nextSummary !== prevSummary) {
    body.rename = nextSummary
  }

  const dueCandidate =
    updates.dueDate !== undefined ? updates.dueDate : task.dueDate
  const normalizedDue = normalizeDueDate(dueCandidate)
  if (normalizedDue) {
    body.due_date = normalizedDue
  }

  const response = await haFetch(`${baseUrl}/api/services/todo/update_item`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throwForStatus(response.status, detail)
  }
}

export async function removeTodoItem(
  settings: HASettings,
  task: MaintenanceTask,
): Promise<void> {
  const { baseUrl, token, entityId } = validateConfig(settings)
  const itemIdentifier = task.haUid || task.haOriginalSummary || task.summary

  const response = await haFetch(`${baseUrl}/api/services/todo/remove_item`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({
      entity_id: entityId,
      item: itemIdentifier,
    }),
  })

  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throwForStatus(response.status, detail)
  }
}
