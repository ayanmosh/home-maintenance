import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addTodoItem,
  fetchTodoItems,
  HAApiError,
  removeTodoItem,
  testHAConnection,
  updateTodoItem,
} from '../haClient'
import {
  parseDescriptionMetadata,
  serializeDescriptionMetadata,
} from '../metadata'
import {
  advanceDueDate,
  isRecurringFrequency,
  normalizeDueDate,
} from '../recurrence'
import { DEFAULT_HA_ENTITY, readEnvDefaults, resolveSettings } from '../settings'

describe('metadata JSON parser & serializer', () => {
  it('parses lowercase JSON metadata and round-trips cleanly', () => {
    const raw = JSON.stringify({
      category: 'HVAC',
      frequency: 'Quarterly',
      source: 'Manufacturer Guide',
      notes: '20x25x1 MERV-13 filter',
      lastCompleted: '2026-09-27',
    })
    const parsed = parseDescriptionMetadata(raw)
    expect(parsed).toEqual({
      category: 'HVAC',
      frequency: 'Quarterly',
      source: 'Manufacturer Guide',
      notes: '20x25x1 MERV-13 filter',
      lastCompleted: '2026-09-27',
    })

    const serialized = serializeDescriptionMetadata(parsed)
    expect(JSON.parse(serialized)).toEqual({
      category: 'HVAC',
      frequency: 'Quarterly',
      source: 'Manufacturer Guide',
      notes: '20x25x1 MERV-13 filter',
      lastCompleted: '2026-09-27',
    })
  })

  it('accepts PascalCase keys and preserves unknown extra fields', () => {
    const raw = JSON.stringify({
      Category: 'Plumbing',
      Frequency: 'Semi-annually',
      Source: 'Home Inspection',
      Notes: 'Flush 4 gallons from drain valve',
      automationTag: 'water_heater',
    })
    const parsed = parseDescriptionMetadata(raw)
    expect(parsed.category).toBe('Plumbing')
    expect(parsed.frequency).toBe('Semi-annually')
    expect(parsed.source).toBe('Home Inspection')
    expect(parsed.notes).toBe('Flush 4 gallons from drain valve')
    expect(parsed.extraFields).toEqual({ automationTag: 'water_heater' })

    const roundTrip = JSON.parse(serializeDescriptionMetadata(parsed))
    expect(roundTrip.automationTag).toBe('water_heater')
  })

  it('falls back gracefully to plain text when description is not JSON', () => {
    expect(parseDescriptionMetadata('Check roof flashing after storm')).toEqual({
      category: 'General',
      frequency: 'One-time',
      source: 'Home Assistant',
      notes: 'Check roof flashing after storm',
    })

    expect(parseDescriptionMetadata('{broken json')).toEqual({
      category: 'General',
      frequency: 'One-time',
      source: 'Home Assistant',
      notes: '{broken json',
    })

    expect(parseDescriptionMetadata('')).toEqual({
      category: 'General',
      frequency: 'One-time',
      source: 'Home Assistant',
      notes: '',
    })
  })
})

describe('recurrence calculation', () => {
  it('advances calendar dates accurately including month-end and leap-year clamping', () => {
    expect(advanceDueDate('2026-12-27', 'Weekly')).toBe('2027-01-03')
    expect(advanceDueDate('2026-12-27', 'Bi-weekly')).toBe('2027-01-10')
    expect(advanceDueDate('2027-01-31', 'Monthly')).toBe('2027-02-28')
    expect(advanceDueDate('2028-01-31', 'Monthly')).toBe('2028-02-29')
    expect(advanceDueDate('2026-12-27', 'Quarterly')).toBe('2027-03-27')
    expect(advanceDueDate('2026-12-27', 'Semi-annually')).toBe('2027-06-27')
    expect(advanceDueDate('2024-02-29', 'Annually')).toBe('2025-02-28')
    expect(advanceDueDate('2026-12-27', 'Custom', 45)).toBe('2027-02-10')
    expect(advanceDueDate('2026-12-27', 'Every 2 weeks')).toBe('2027-01-10')
  })

  it('falls back to referenceToday when recurring task has no due date', () => {
    expect(advanceDueDate('', 'Monthly', undefined, '2026-12-27')).toBe(
      '2027-01-27',
    )
  })

  it('recognizes one-time tasks as non-recurring', () => {
    expect(isRecurringFrequency('One-time')).toBe(false)
    expect(isRecurringFrequency('Quarterly')).toBe(true)
    expect(normalizeDueDate('2027-01-15T14:30:00+00:00')).toBe('2027-01-15')
  })
})

describe('HA settings resolution', () => {
  it('prefers localStorage overrides over Vite .env defaults and strips trailing slashes', () => {
    const envDefaults = readEnvDefaults({
      VITE_HA_URL: 'http://homeassistant.local:8123/',
      VITE_HA_TOKEN: 'env-token-123',
      VITE_HA_ENTITY: 'todo.env_list',
    })

    const fromEnv = resolveSettings(null, envDefaults, true)
    expect(fromEnv.effective).toEqual({
      baseUrl: 'http://homeassistant.local:8123',
      token: 'env-token-123',
      entityId: 'todo.env_list',
    })
    expect(fromEnv.sources).toEqual({
      baseUrl: 'env',
      token: 'env',
      entityId: 'env',
    })

    const overridden = resolveSettings(
      {
        baseUrl: 'https://ha.example.com///',
        token: 'stored-token-456',
      },
      envDefaults,
      true,
    )
    expect(overridden.effective).toEqual({
      baseUrl: 'https://ha.example.com',
      token: 'stored-token-456',
      entityId: 'todo.env_list',
    })
    expect(overridden.sources).toEqual({
      baseUrl: 'localStorage',
      token: 'localStorage',
      entityId: 'env',
    })

    const defaultsOnly = resolveSettings(null, readEnvDefaults({}), false)
    expect(defaultsOnly.effective.entityId).toBe(DEFAULT_HA_ENTITY)
    expect(defaultsOnly.isConfigured).toBe(false)
  })
})

describe('Home Assistant REST API client', () => {
  const settings = {
    baseUrl: 'http://homeassistant.local:8123/',
    token: 'test-long-lived-token',
    entityId: 'todo.home_maintenance',
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches items via POST /api/services/todo/get_items?return_response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          changed_states: [],
          service_response: {
            'todo.home_maintenance': {
              items: [
                {
                  uid: 'uid-1',
                  summary: 'Replace HVAC Filter',
                  status: 'needs_action',
                  due: '2027-01-10',
                  description: JSON.stringify({
                    category: 'HVAC',
                    frequency: 'Quarterly',
                    source: 'Manual',
                    notes: '20x25x1',
                  }),
                },
                {
                  uid: 'uid-2',
                  summary: 'Check Crawlspace Dehumidifier',
                  status: 'needs_action',
                  due: '2027-02-01T09:00:00-08:00',
                  description: 'Plain text note from HA app',
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const items = await fetchTodoItems(settings)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(
      'http://homeassistant.local:8123/api/services/todo/get_items?return_response',
    )
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer test-long-lived-token',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(init.body)).toEqual({
      entity_id: 'todo.home_maintenance',
    })

    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      id: 'uid-1',
      haUid: 'uid-1',
      summary: 'Replace HVAC Filter',
      dueDate: '2027-01-10',
      metadata: {
        category: 'HVAC',
        frequency: 'Quarterly',
        source: 'Manual',
        notes: '20x25x1',
      },
    })
    expect(items[1]).toMatchObject({
      id: 'uid-2',
      dueDate: '2027-02-01',
      metadata: {
        category: 'General',
        frequency: 'One-time',
        source: 'Home Assistant',
        notes: 'Plain text note from HA app',
      },
    })
  })

  it('maps HTTP 401 to auth HAApiError and auth_error test status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })),
    )

    await expect(fetchTodoItems(settings)).rejects.toMatchObject({
      kind: 'auth',
      httpStatus: 401,
    })

    const testResult = await testHAConnection(settings)
    expect(testResult.ok).toBe(false)
    expect(testResult.status).toBe('auth_error')
  })

  it('calls todo.add_item, todo.update_item, and todo.remove_item with exact HA payloads', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify([]), { status: 200 })),
      )
    vi.stubGlobal('fetch', fetchMock)

    await addTodoItem(settings, {
      summary: 'Clean Gutters',
      dueDate: '2027-04-01',
      metadata: {
        category: 'Exterior',
        frequency: 'Semi-annually',
        source: 'Seasonal Checklist',
        notes: 'Check north downspouts',
      },
    })

    const [addUrl, addInit] = fetchMock.mock.calls[0]
    expect(addUrl).toBe(
      'http://homeassistant.local:8123/api/services/todo/add_item',
    )
    const addPayload = JSON.parse(addInit.body)
    expect(addPayload.entity_id).toBe('todo.home_maintenance')
    expect(addPayload.item).toBe('Clean Gutters')
    expect(addPayload.due_date).toBe('2027-04-01')
    expect(JSON.parse(addPayload.description)).toMatchObject({
      category: 'Exterior',
      frequency: 'Semi-annually',
    })

    const existingTask = {
      id: 'uid-gutters',
      haUid: 'uid-gutters',
      haOriginalSummary: 'Clean Gutters',
      summary: 'Clean Gutters',
      status: 'needs_action' as const,
      dueDate: '2027-04-01',
      metadata: {
        category: 'Exterior',
        frequency: 'Semi-annually',
        source: 'Seasonal Checklist',
        notes: 'Check north downspouts',
      },
    }

    // Recurring task marked done: stays needs_action, advances due_date
    await updateTodoItem(settings, existingTask, {
      status: 'needs_action',
      dueDate: '2027-10-01',
      metadata: { ...existingTask.metadata, lastCompleted: '2027-04-01' },
    })

    const [updUrl, updInit] = fetchMock.mock.calls[1]
    expect(updUrl).toBe(
      'http://homeassistant.local:8123/api/services/todo/update_item',
    )
    const updPayload = JSON.parse(updInit.body)
    expect(updPayload).toMatchObject({
      entity_id: 'todo.home_maintenance',
      item: 'uid-gutters',
      status: 'needs_action',
      due_date: '2027-10-01',
    })
    expect(updPayload.rename).toBeUndefined()

    await removeTodoItem(settings, existingTask)
    const [remUrl, remInit] = fetchMock.mock.calls[2]
    expect(remUrl).toBe(
      'http://homeassistant.local:8123/api/services/todo/remove_item',
    )
    expect(JSON.parse(remInit.body)).toEqual({
      entity_id: 'todo.home_maintenance',
      item: 'uid-gutters',
    })

    expect(new HAApiError('network', 'fail').kind).toBe('network')
  })
})
