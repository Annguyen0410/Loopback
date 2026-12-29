import { randomUUID } from 'node:crypto'
import { getDb } from './database'
import { createLogger } from '../utils/logger'
import type { AppConfig } from '@shared/types'

const log = createLogger('app-config')

export const DEFAULT_CONFIG: AppConfig = {
  appearance: { language: 'en', theme: 'dark', accent: 'blue' },
  security: { clipboardClearSeconds: 30, autoHideSecrets: false },
  notifications: { enabled: true, sound: true, leetcode: true, watchers: true },
  remote: { enabled: false, port: 8787 },
  alerts: {
    events: { watcher: true, leetcode: true, checkin: true }
  },
  leetcode: { pollIntervalMinutes: 5, autoOpen: true },
  automation: { headless: false, mimicHuman: true, defaultDelayMs: 600 },
  scheduler: { checkInCron: '0 9 * * *', checkInStaggerMinutes: 3 },
  social: { defaultTags: ['leetcode', 'coding', 'programming'] },
  watchers: [],
  checkIns: [],
  routine: {
    draftDir: '',
    hiddenSteps: [],
    extras: [],
    browserCheckIns: [],
    // Fully automatic by default: at 08:30 the app claims every daily reward and
    // scaffolds the day's draft, so the routine is ready before you sit down.
    autoEnabled: true,
    autoCron: '30 8 * * *',
    autoDraft: true,
    autoPublishMedium: false,
    autoPublishLinkedIn: false,
    leetcodeUsername: ''
  }
}

/** Deep-merge a partial config over the defaults (arrays are replaced, not merged). */
function mergeConfig(base: AppConfig, patch: Record<string, unknown>): AppConfig {
  const out = { ...base } as Record<string, unknown>
  for (const [key, value] of Object.entries(patch)) {
    const current = out[key]
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      current !== null &&
      typeof current === 'object' &&
      !Array.isArray(current)
    ) {
      out[key] = mergeConfig(current as AppConfig, value as Record<string, unknown>)
    } else {
      out[key] = value
    }
  }
  return out as unknown as AppConfig
}

export function getConfig(): AppConfig {
  const row = getDb().prepare('SELECT value_json FROM kv_config WHERE key = ?').get('app-config') as
    | { value_json: string }
    | undefined
  if (!row) return structuredClone(DEFAULT_CONFIG)
  try {
    return mergeConfig(DEFAULT_CONFIG, JSON.parse(row.value_json))
  } catch (err) {
    log.error(`corrupt app config, using defaults: ${err instanceof Error ? err.message : String(err)}`)
    return structuredClone(DEFAULT_CONFIG)
  }
}

function assertPatchShape(defaults: Record<string, unknown>, value: Record<string, unknown>, path: string): void {
  for (const [key, patched] of Object.entries(value)) {
    if (!(key in defaults)) continue // allow extra nested fields (e.g. remote.token)
    const base = defaults[key]
    const field = `${path}.${key}`
    if (Array.isArray(base)) {
      if (!Array.isArray(patched)) throw new Error(`Config "${field}" must be an array`)
      assertArrayItems(field, patched)
      continue
    }
    if (base !== null && typeof base === 'object') {
      if (patched === null || typeof patched !== 'object' || Array.isArray(patched)) {
        throw new Error(`Config "${field}" must be an object`)
      }
      assertPatchShape(base as Record<string, unknown>, patched as Record<string, unknown>, field)
      continue
    }
    if (typeof base === 'string') {
      if (typeof patched !== 'string') throw new Error(`Config "${field}" must be a string`)
    } else if (typeof base === 'number') {
      if (typeof patched !== 'number' || !Number.isFinite(patched)) {
        throw new Error(`Config "${field}" must be a finite number`)
      }
    } else if (typeof base === 'boolean') {
      if (typeof patched !== 'boolean') throw new Error(`Config "${field}" must be true or false`)
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function assertArrayItems(field: string, items: unknown[]): void {
  if (field === 'social.defaultTags' || field === 'routine.hiddenSteps') {
    if (items.some((item) => typeof item !== 'string')) {
      throw new Error(`Config "${field}" must only contain strings`)
    }
    return
  }
  if (field === 'watchers') {
    items.forEach((item, index) => {
      if (
        !isPlainObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.url !== 'string' ||
        typeof item.enabled !== 'boolean' ||
        typeof item.intervalMinutes !== 'number' ||
        !Number.isFinite(item.intervalMinutes) ||
        (item.mode !== undefined && item.mode !== 'hash' && item.mode !== 'gmail')
      ) {
        throw new Error(`Config "watchers[${index}]" is invalid`)
      }
    })
    return
  }
  if (field === 'checkIns') {
    items.forEach((item, index) => {
      if (
        !isPlainObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.url !== 'string' ||
        (item.method !== 'GET' && item.method !== 'POST') ||
        typeof item.enabled !== 'boolean'
      ) {
        throw new Error(`Config "checkIns[${index}]" is invalid`)
      }
    })
    return
  }
  if (field === 'routine.extras') {
    items.forEach((item, index) => {
      if (
        !isPlainObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.title !== 'string' ||
        typeof item.enabled !== 'boolean'
      ) {
        throw new Error(`Config "routine.extras[${index}]" is invalid`)
      }
    })
    return
  }
  if (field === 'routine.browserCheckIns') {
    items.forEach((item, index) => {
      if (
        !isPlainObject(item) ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.url !== 'string' ||
        typeof item.enabled !== 'boolean'
      ) {
        throw new Error(`Config "routine.browserCheckIns[${index}]" is invalid`)
      }
    })
    return
  }
  if (items.some((item) => !isPlainObject(item))) {
    throw new Error(`Config "${field}" must only contain objects`)
  }
}

/** Validate a config patch before persisting so malformed input can't brick the app. */
export function validateConfigPatch(patch: unknown): Record<string, unknown> {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('Config patch must be an object')
  }
  const record = patch as Record<string, unknown>
  const defaults = DEFAULT_CONFIG as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(record)) {
    const base = defaults[key]
    if (base === undefined) throw new Error(`Unknown config section: "${key}"`)
    if (Array.isArray(base)) {
      if (!Array.isArray(value)) throw new Error(`Config "${key}" must be an array`)
      assertArrayItems(key, value)
      continue
    }
    if (base !== null && typeof base === 'object') {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Config "${key}" must be an object`)
      }
      assertPatchShape(base as Record<string, unknown>, value as Record<string, unknown>, key)
    }
  }
  return record
}

export function patchConfig(patch: Record<string, unknown>): AppConfig {
  const validated = validateConfigPatch(patch)
  const merged = mergeConfig(getConfig(), validated)
  getDb()
    .prepare(
      'INSERT INTO kv_config (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
    )
    .run('app-config', JSON.stringify(merged))
  log.info('app config updated')
  return merged
}

// ── Generic key-value state (runtime state, not user settings) ──

export function getState<T>(key: string): T | undefined {
  const row = getDb().prepare('SELECT value_json FROM kv_config WHERE key = ?').get(`state.${key}`) as
    | { value_json: string }
    | undefined
  if (!row) return undefined
  try {
    return JSON.parse(row.value_json) as T
  } catch {
    return undefined
  }
}

export function setState<T>(key: string, value: T): void {
  getDb()
    .prepare(
      'INSERT INTO kv_config (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
    )
    .run(`state.${key}`, JSON.stringify(value))
}

export function newId(): string {
  return randomUUID()
}
