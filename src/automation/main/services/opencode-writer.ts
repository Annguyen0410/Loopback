import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { homedir } from 'node:os'
import type { WriteOpencodeProviderInput, WriteOpencodeProviderResult } from '@shared/types'
import { getDecryptedSecret } from './credential-vault'
import { stripJsoncComments } from './jsonc'
import { findConfigFile } from './opencode-config'
import { createLogger } from '../utils/logger'

const log = createLogger('opencode-writer')

/**
 * Writes a provider entry directly into the OpenCode config file
 * (~/.config/opencode/opencode.json or .jsonc). This replaces browser
 * automation for OpenCode provider setup — deterministic and instant.
 *
 * The target file is resolved with the same logic as the reader
 * (findConfigFile) so reads and writes always agree. A timestamped backup
 * of the original file is created before writing. Note: if the existing
 * file contains JSONC comments they are lost on rewrite (written back as
 * plain JSON).
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function writeOpencodeProvider(input: WriteOpencodeProviderInput): WriteOpencodeProviderResult {
  if (!input || typeof input !== 'object') throw new Error('Invalid provider input')
  const providerId = typeof input.providerId === 'string' ? input.providerId.trim() : ''
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const baseURL = typeof input.baseURL === 'string' ? input.baseURL.trim() : ''
  if (!providerId) throw new Error('Provider ID is required')
  if (!name) throw new Error('Provider name is required')
  if (!baseURL) throw new Error('Base URL is required')
  if (!/^[a-z0-9_-]+$/i.test(providerId)) {
    throw new Error('Provider ID may only contain letters, numbers, dashes and underscores')
  }

  const configDir = join(homedir(), '.config', 'opencode')
  const file = findConfigFile()
  const targetPath = file?.path ?? join(configDir, 'opencode.json')
  const rawContent = file?.content ?? ''
  const original = rawContent.trim().length > 0 ? rawContent : null

  if (!existsSync(configDir)) mkdirSync(configDir, { recursive: true })

  let config: Record<string, unknown> = {}
  if (original !== null) {
    try {
      const parsed = JSON.parse(stripJsoncComments(original)) as unknown
      if (!isRecord(parsed)) throw new Error('config root must be a JSON object')
      config = parsed
    } catch (err) {
      throw new Error(
        `Existing config is not valid JSON: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  config['$schema'] = config['$schema'] ?? 'https://opencode.ai/config.json'
  const providerSection = config['provider']
  if (providerSection !== undefined && !isRecord(providerSection)) {
    throw new Error('Existing config "provider" section must be a JSON object')
  }
  const providers = (providerSection ?? {}) as Record<string, unknown>

  let apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (!apiKey && input.apiKeyCredentialId) {
    apiKey = getDecryptedSecret(input.apiKeyCredentialId)
  }

  // Preserve the previously stored API key when overwriting an existing
  // provider without supplying a new one.
  const existingEntry = providers[providerId]
  const existingOptions = isRecord(existingEntry) && isRecord(existingEntry.options) ? existingEntry.options : undefined
  if (!apiKey && typeof existingOptions?.apiKey === 'string') apiKey = existingOptions.apiKey
  if (!apiKey) {
    log.warn(`no API key provided for provider ${providerId} — writing without one`)
  }

  const models: Record<string, unknown> = {}
  let modelCount = 0
  const inputModels = Array.isArray(input.models) ? input.models : []
  for (const model of inputModels) {
    if (!model || typeof model.id !== 'string') continue
    const id = model.id.trim()
    if (!id) continue
    const entry: Record<string, unknown> = {}
    if (typeof model.name === 'string' && model.name.trim()) entry['name'] = model.name.trim()
    const context = typeof model.context === 'number' && Number.isFinite(model.context) && model.context > 0 ? model.context : undefined
    const output = typeof model.output === 'number' && Number.isFinite(model.output) && model.output > 0 ? model.output : undefined
    if (context || output) {
      entry['limit'] = {
        ...(context ? { context } : {}),
        ...(output ? { output } : {})
      }
    }
    models[id] = entry
    modelCount++
  }

  providers[providerId] = {
    ...(typeof input.npm === 'string' && input.npm.trim()
      ? { npm: input.npm.trim() }
      : { npm: '@ai-sdk/openai-compatible' }),
    name,
    options: { baseURL, ...(apiKey ? { apiKey } : {}) },
    models
  }
  config['provider'] = providers

  // Backup before overwriting, then prune old backups (keep the 5 newest).
  let backupPath: string | undefined
  if (original !== null) {
    backupPath = `${targetPath}.backup-${new Date().toISOString().replace(/[:.]/g, '-')}`
    copyFileSync(targetPath, backupPath)
    try {
      const dir = dirname(targetPath)
      const prefix = `${basename(targetPath)}.backup-`
      const backups = readdirSync(dir)
        .filter((entry) => entry.startsWith(prefix))
        .sort()
      while (backups.length > 5) {
        const oldest = backups.shift()
        if (oldest) rmSync(join(dir, oldest), { force: true })
      }
    } catch (err) {
      log.warn(`could not prune old OpenCode backups: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const temp = `${targetPath}.tmp-${process.pid}-${Date.now()}`
  try {
    writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', 'utf8')
    renameSync(temp, targetPath)
  } catch (err) {
    try { rmSync(temp, { force: true }) } catch { /* best effort */ }
    throw err
  }
  log.info(`provider ${providerId} written to ${targetPath} (${modelCount} models, backup: ${backupPath ?? 'n/a'})`)

  return { path: targetPath, backupPath, modelCount }
}
