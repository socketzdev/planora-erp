import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { backup, DatabaseSync } from 'node:sqlite'
import { createReadStream } from 'node:fs'
import { open, mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const MAGIC = Buffer.from('PLANORA-SQLITE-AESGCM-V1\n', 'ascii')
const IV_LENGTH = 12
const TAG_LENGTH = 16

function validKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('Backup encryption key must contain exactly 32 random bytes')
  }
}

async function encryptSnapshot(snapshotPath, outputPath, key) {
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const destination = await open(outputPath, 'wx', 0o600)
  try {
    await destination.writeFile(MAGIC)
    await destination.writeFile(iv)
    for await (const chunk of createReadStream(snapshotPath)) {
      await destination.writeFile(cipher.update(chunk))
    }
    await destination.writeFile(cipher.final())
    await destination.writeFile(cipher.getAuthTag())
  } finally {
    await destination.close()
  }
}

async function decryptedTemporaryCopy(encryptedPath, key, tempPath) {
  const metadata = await stat(encryptedPath)
  if (metadata.size < MAGIC.length + IV_LENGTH + TAG_LENGTH + 1) {
    throw new Error('Backup file is incomplete')
  }
  const source = await open(encryptedPath, 'r')
  let iv, tag
  try {
    const prefix = Buffer.alloc(MAGIC.length + IV_LENGTH)
    await source.read(prefix, 0, prefix.length, 0)
    if (!prefix.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new Error('Unknown backup format')
    }
    iv = prefix.subarray(MAGIC.length)
    tag = Buffer.alloc(TAG_LENGTH)
    await source.read(tag, 0, TAG_LENGTH, metadata.size - TAG_LENGTH)
  } finally {
    await source.close()
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const destination = await open(tempPath, 'wx', 0o600)
  try {
    const begin = MAGIC.length + IV_LENGTH
    const end = metadata.size - TAG_LENGTH - 1
    for await (const chunk of createReadStream(encryptedPath, { start: begin, end })) {
      await destination.writeFile(decipher.update(chunk))
    }
    await destination.writeFile(decipher.final())
  } finally {
    await destination.close()
  }
  // Do not trust authenticated encryption alone: also validate SQLite integrity.
  const db = new DatabaseSync(tempPath, { readOnly: true })
  try {
    const check = db.prepare('PRAGMA integrity_check').get()
    if (Object.values(check)[0] !== 'ok') throw new Error('SQLite integrity check failed')
    if (db.prepare('PRAGMA foreign_key_check').all().length > 0) {
      throw new Error('SQLite foreign-key check failed')
    }
  } finally {
    db.close()
  }
}

export async function createEncryptedBackup(sourcePath, destinationPath, key) {
  validKey(key)
  const source = resolve(sourcePath)
  const destination = resolve(destinationPath)
  if (source === destination) throw new Error('Backup destination cannot be the live database')
  const workDir = await mkdtemp(join(tmpdir(), 'planora-backup-'))
  const snapshot = join(workDir, 'snapshot.sqlite')
  const encryptedTemporary = join(workDir, 'snapshot.enc')
  let db
  try {
    db = new DatabaseSync(source, { readOnly: true })
    await backup(db, snapshot)
    db.close()
    db = null
    await encryptSnapshot(snapshot, encryptedTemporary, key)
    await decryptedTemporaryCopy(encryptedTemporary, key, join(workDir, 'verification.sqlite'))
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
    // Never silently overwrite a previously stored backup.
    const output = await open(destination, 'wx', 0o600)
    await output.close()
    try {
      const contents = createReadStream(encryptedTemporary)
      const target = await open(destination, 'w', 0o600)
      try {
        for await (const chunk of contents) await target.writeFile(chunk)
      } finally {
        await target.close()
      }
    } catch (error) {
      await rm(destination, { force: true })
      throw error
    }
    return { path: destination, bytes: (await stat(destination)).size }
  } finally {
    if (db) db.close()
    await rm(workDir, { recursive: true, force: true })
  }
}

export async function verifyEncryptedBackup(encryptedPath, key) {
  validKey(key)
  const workDir = await mkdtemp(join(tmpdir(), 'planora-verify-'))
  try {
    await decryptedTemporaryCopy(resolve(encryptedPath), key, join(workDir, 'verified.sqlite'))
    return { ok: true }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

export async function restoreEncryptedBackup(encryptedPath, destinationPath, key) {
  validKey(key)
  const destination = resolve(destinationPath)
  const workDir = await mkdtemp(join(tmpdir(), 'planora-restore-'))
  const output = join(workDir, 'restored.sqlite')
  try {
    await decryptedTemporaryCopy(resolve(encryptedPath), key, output)
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
    // Fail closed if the live database or target already exists.
    const target = await open(destination, 'wx', 0o600)
    await target.close()
    try {
      const source = createReadStream(output)
      const file = await open(destination, 'w', 0o600)
      try {
        for await (const chunk of source) await file.writeFile(chunk)
      } finally {
        await file.close()
      }
    } catch (error) {
      await rm(destination, { force: true })
      throw error
    }
    return { path: destination }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}
