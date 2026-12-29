import { safeStorage } from 'electron'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { MASTER_KEY_FILE } from '@shared/constants'
import { automationRoot } from '../paths'
import { createLogger } from './logger'

const log = createLogger('encryption')

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const KEY_LENGTH = 32
// Explicit format marker so the file records how it was encrypted instead of
// guessing from the current OS keystore state on read.
const KEY_PREFIX = 'taskorbit-key-v1:'

let cachedKey: Buffer | null = null

function keystoreAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

function writeKeyFileAtomic(keyPath: string, content: string): void {
  mkdirSync(dirname(keyPath), { recursive: true })
  const temp = `${keyPath}.tmp-${process.pid}-${Date.now()}`
  try {
    writeFileSync(temp, content, { encoding: 'utf8', mode: 0o600 })
    renameSync(temp, keyPath)
  } catch (err) {
    try { rmSync(temp, { force: true }) } catch { /* best effort */ }
    throw err
  }
}

function decodeKeyFile(stored: Buffer): Buffer {
  const text = stored.toString('utf8').trim()
  if (text.startsWith(`${KEY_PREFIX}enc:`)) {
    if (!keystoreAvailable()) {
      throw new Error('Master key was saved with the system keystore, which is currently unavailable')
    }
    try {
      const encrypted = Buffer.from(text.slice(KEY_PREFIX.length + 4), 'base64')
      const base64 = safeStorage.decryptString(encrypted)
      const key = Buffer.from(base64, 'base64')
      if (key.length !== KEY_LENGTH) throw new Error('wrong key length')
      return key
    } catch (err) {
      throw new Error(
        `Master key could not be decrypted by the system keystore: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }
  if (text.startsWith(`${KEY_PREFIX}plain:`)) {
    const key = Buffer.from(text.slice(KEY_PREFIX.length + 6), 'base64')
    if (key.length !== KEY_LENGTH) throw new Error('Master key file is malformed')
    return key
  }

  // Legacy files had no format marker: either raw safeStorage ciphertext or a
  // base64 plaintext key (44 chars for 32 bytes).
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(text) && Buffer.from(text, 'base64').length === KEY_LENGTH) {
    log.warn('safeStorage unavailable marker missing — reading legacy plaintext master key')
    return Buffer.from(text, 'base64')
  }
  if (keystoreAvailable()) {
    try {
      const base64 = safeStorage.decryptString(stored)
      const key = Buffer.from(base64, 'base64')
      if (key.length === KEY_LENGTH) return key
    } catch {
      // fall through to the clear error below
    }
  }
  throw new Error(
    'Master key file is unreadable. It may have been created with a different OS keystore; restore the original vault.key file or re-enter saved credentials.'
  )
}

/**
 * Master key strategy:
 * - Generate a random 32-byte key on first run.
 * - Persist it OS-encrypted via Electron safeStorage (DPAPI on Windows,
 *   Keychain on macOS, libsecret on Linux), with an explicit format marker.
 * - Fallback (only when the OS keystore is unavailable): plaintext file with a
 *   loud warning — dev environments only.
 */
function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey

  const keyPath = join(automationRoot(), MASTER_KEY_FILE)

  if (existsSync(keyPath)) {
    cachedKey = decodeKeyFile(readFileSync(keyPath))
    return cachedKey
  }

  const key = randomBytes(KEY_LENGTH)
  if (keystoreAvailable()) {
    try {
      const encrypted = safeStorage.encryptString(key.toString('base64'))
      writeKeyFileAtomic(keyPath, `${KEY_PREFIX}enc:${encrypted.toString('base64')}`)
    } catch (err) {
      throw new Error(
        `Could not save the master key with the system keystore: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  } else {
    log.warn('safeStorage unavailable — writing PLAINTEXT master key (insecure)')
    writeKeyFileAtomic(keyPath, `${KEY_PREFIX}plain:${key.toString('base64')}`)
  }
  cachedKey = key
  log.info('generated new master key')
  return cachedKey
}

export function isEncryptionAvailable(): boolean {
  return keystoreAvailable()
}

/** Encrypt a secret → "iv.authTag.ciphertext" (all base64). */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, getMasterKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [iv.toString('base64'), authTag.toString('base64'), ciphertext.toString('base64')].join('.')
}

/** Decrypt a payload produced by encryptSecret. Throws if tampered. */
export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split('.')
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted payload')
  }
  const decipher = createDecipheriv(ALGORITHM, getMasterKey(), Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  const plaintext = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()])
  return plaintext.toString('utf8')
}
