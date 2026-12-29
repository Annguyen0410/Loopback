import { dialog } from 'electron'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type {
  AutomationFormField,
  PresetFileResult,
  ProviderPreset,
  RunAutomationInput,
  WriteOpencodeProviderInput
} from '@shared/types'
import { primaryWindow } from './windows'
import { createLogger } from '../utils/logger'

const log = createLogger('preset')

function dialogTarget() {
  return primaryWindow()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseField(raw: unknown, path: string): AutomationFormField {
  if (!isRecord(raw)) throw new Error(`Preset ${path} must be an object`)
  const { label, selector, value } = raw
  if (typeof label !== 'string' || typeof selector !== 'string' || typeof value !== 'string') {
    throw new Error(`Preset ${path} must have string label, selector and value`)
  }
  return { label, selector, value }
}

function parseOpencode(raw: unknown): WriteOpencodeProviderInput {
  if (!isRecord(raw)) throw new Error('Preset "opencode" section must be an object')
  for (const key of ['providerId', 'name', 'baseURL'] as const) {
    if (typeof raw[key] !== 'string') throw new Error(`Preset opencode.${key} must be a string`)
  }
  if (raw.npm !== undefined && typeof raw.npm !== 'string') {
    throw new Error('Preset opencode.npm must be a string')
  }
  if (raw.apiKey !== undefined && typeof raw.apiKey !== 'string') {
    throw new Error('Preset opencode.apiKey must be a string')
  }
  if (raw.apiKeyCredentialId !== undefined && typeof raw.apiKeyCredentialId !== 'string') {
    throw new Error('Preset opencode.apiKeyCredentialId must be a string')
  }
  if (!Array.isArray(raw.models)) throw new Error('Preset opencode.models must be an array')
  const models = raw.models.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.id !== 'string') {
      throw new Error(`Preset opencode.models[${index}] must have a string id`)
    }
    if (entry.name !== undefined && typeof entry.name !== 'string') {
      throw new Error(`Preset opencode.models[${index}].name must be a string`)
    }
    if (entry.context !== undefined && typeof entry.context !== 'number') {
      throw new Error(`Preset opencode.models[${index}].context must be a number`)
    }
    if (entry.output !== undefined && typeof entry.output !== 'number') {
      throw new Error(`Preset opencode.models[${index}].output must be a number`)
    }
    return {
      id: entry.id,
      ...(entry.name !== undefined ? { name: entry.name } : {}),
      ...(entry.context !== undefined ? { context: entry.context } : {}),
      ...(entry.output !== undefined ? { output: entry.output } : {})
    }
  })
  return {
    providerId: raw.providerId as string,
    name: raw.name as string,
    baseURL: raw.baseURL as string,
    ...(typeof raw.npm === 'string' ? { npm: raw.npm } : {}),
    ...(typeof raw.apiKey === 'string' ? { apiKey: raw.apiKey } : {}),
    ...(typeof raw.apiKeyCredentialId === 'string' ? { apiKeyCredentialId: raw.apiKeyCredentialId } : {}),
    models
  }
}

function parseAutomation(raw: unknown): RunAutomationInput {
  if (!isRecord(raw)) throw new Error('Preset "automation" section must be an object')
  if (typeof raw.url !== 'string') throw new Error('Preset automation.url must be a string')
  if (!Array.isArray(raw.fields)) throw new Error('Preset automation.fields must be an array')
  if (!Array.isArray(raw.modelEntries)) throw new Error('Preset automation.modelEntries must be an array')
  if (raw.addButtonSelector !== undefined && typeof raw.addButtonSelector !== 'string') {
    throw new Error('Preset automation.addButtonSelector must be a string')
  }
  if (raw.submitSelector !== undefined && typeof raw.submitSelector !== 'string') {
    throw new Error('Preset automation.submitSelector must be a string')
  }
  if (raw.headless !== undefined && typeof raw.headless !== 'boolean') {
    throw new Error('Preset automation.headless must be a boolean')
  }
  if (raw.clickSubmit !== undefined && typeof raw.clickSubmit !== 'boolean') {
    throw new Error('Preset automation.clickSubmit must be a boolean')
  }
  return {
    url: raw.url,
    fields: raw.fields.map((field, index) => parseField(field, `automation.fields[${index}]`)),
    modelEntries: raw.modelEntries.map((entry, index) => {
      if (!isRecord(entry) || typeof entry.label !== 'string' || !Array.isArray(entry.fields)) {
        throw new Error(`Preset automation.modelEntries[${index}] must have a string label and fields array`)
      }
      return {
        label: entry.label,
        fields: entry.fields.map((field, fieldIndex) =>
          parseField(field, `automation.modelEntries[${index}].fields[${fieldIndex}]`)
        )
      }
    }),
    ...(typeof raw.addButtonSelector === 'string' ? { addButtonSelector: raw.addButtonSelector } : {}),
    ...(typeof raw.submitSelector === 'string' ? { submitSelector: raw.submitSelector } : {}),
    clickSubmit: raw.clickSubmit === true,
    ...(typeof raw.headless === 'boolean' ? { headless: raw.headless } : {})
  }
}

function parsePreset(raw: unknown): ProviderPreset {
  if (!isRecord(raw)) throw new Error('Preset root must be a JSON object')
  const preset: ProviderPreset = {}
  if (raw.opencode !== undefined) preset.opencode = parseOpencode(raw.opencode)
  if (raw.automation !== undefined) preset.automation = parseAutomation(raw.automation)
  if (!preset.opencode && !preset.automation) {
    throw new Error('Preset must contain an "opencode" and/or "automation" section')
  }
  return preset
}

/**
 * Provider presets are plain JSON files combining an optional `opencode`
 * section (written straight into the OpenCode config) and an optional
 * `automation` section (executed by the Playwright form filler).
 */

export async function openPreset(): Promise<PresetFileResult> {
  const win = dialogTarget()
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Open provider preset',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile']
      })
    : await dialog.showOpenDialog({
        title: 'Open provider preset',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile']
      })
  if (result.canceled || result.filePaths.length === 0) throw new Error('Canceled')
  const path = result.filePaths[0]

  let preset: ProviderPreset
  try {
    preset = parsePreset(JSON.parse(readFileSync(path, 'utf8')))
  } catch (err) {
    throw new Error(`Invalid preset JSON: ${err instanceof Error ? err.message : String(err)}`)
  }
  log.info(`preset loaded from ${path}`)
  return { path, preset }
}

export async function savePreset(preset: ProviderPreset): Promise<{ path: string }> {
  const win = dialogTarget()
  const result = win
    ? await dialog.showSaveDialog(win, {
        title: 'Save provider preset',
        defaultPath: 'provider-preset.json',
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })
    : await dialog.showSaveDialog({
        title: 'Save provider preset',
        defaultPath: 'provider-preset.json',
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })
  if (result.canceled || !result.filePath) throw new Error('Canceled')
  const temp = `${result.filePath}.tmp-${process.pid}-${Date.now()}`
  try {
    writeFileSync(temp, JSON.stringify(preset, null, 2) + '\n', 'utf8')
    renameSync(temp, result.filePath)
  } catch (err) {
    try { rmSync(temp, { force: true }) } catch { /* best effort */ }
    throw err
  }
  log.info(`preset saved to ${result.filePath}`)
  return { path: result.filePath }
}
