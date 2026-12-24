// Local accounts. Each account has its own random data key. The key is stored only wrapped:
// once by the password and once by a recovery key shown a single time. No password, no data.
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { keyFromSecret, openValue, randomKey, sealValue } from './crypto'
import { openDb, type Db } from './db'

interface Account { id: string; name: string; salt: string; byPassword: string; recoverySalt: string; byRecovery: string }

export interface AccountInfo { id: string; name: string }
export const MIN_PASSWORD = 8

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newRecoveryKey(): string {
  const raw = Array.from(randomBytes(20), (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('')
  return raw.match(/.{5}/g)!.join('-')
}
const normaliseRecovery = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export class Accounts {
  private fails = new Map<string, { count: number; until: number }>()
  private db: Db

  // app.db has to be readable before anyone logs in, so it is not encrypted as a whole. It holds names and wrapped keys only.
  constructor(private root: string) {
    mkdirSync(root, { recursive: true })
    this.db = openDb(join(root, 'app.db'))
    this.db.exec(`
      create table if not exists accounts (id text primary key, name text not null, salt text not null, by_password text not null,
        recovery_salt text not null, by_recovery text not null);
      create table if not exists sign_ins (id text primary key, account_id text not null, created_at text not null, expires_at text not null);
    `)
    this.importOldFile()
  }

  close(): void { this.db.close() }

  private all(): Account[] {
    return this.db.prepare('select id, name, salt, by_password as byPassword, recovery_salt as recoverySalt, by_recovery as byRecovery from accounts order by rowid').all() as Account[]
  }

  private write(a: Account): void {
    this.db.prepare(`insert into accounts values (@id, @name, @salt, @byPassword, @recoverySalt, @byRecovery)
      on conflict(id) do update set name = @name, salt = @salt, by_password = @byPassword, recovery_salt = @recoverySalt, by_recovery = @byRecovery`).run(a)
  }

  // Accounts from before the database: copied in once, checked, then the old file is kept as a backup.
  private importOldFile(): void {
    const old = join(this.root, 'accounts.json')
    if (!existsSync(old) || this.all().length) return
    const list = JSON.parse(readFileSync(old, 'utf8')) as Account[]
    this.db.transaction(() => {
      list.forEach((a) => this.write(a))
      const got = this.all()
      if (got.length !== list.length || got.some((a, i) => a.byPassword !== list[i].byPassword || a.byRecovery !== list[i].byRecovery)) throw new Error('MIGRATION_FAILED')
    })()
    // The old file must not stay in use: it would keep opening the data with an old password.
    renameSync(old, join(this.root, 'accounts.before-database.json'))
  }

  list(): AccountInfo[] { return this.all().map(({ id, name }) => ({ id, name })) }
  userDir(id: string): string { return join(this.root, 'users', id) }

  // Creates the account and returns the recovery key. Show it once.
  register(name: string, password: string): { id: string; recoveryKey: string; key: Buffer } {
    const clean = name.trim().slice(0, 40)
    if (!clean) throw new Error('NAME_REQUIRED')
    if (password.length < MIN_PASSWORD) throw new Error('PASSWORD_SHORT')
    const list = this.all()
    if (list.some((a) => a.name.toLowerCase() === clean.toLowerCase())) throw new Error('NAME_TAKEN')
    const key = randomKey(), salt = randomBytes(16), recoverySalt = randomBytes(16), recoveryKey = newRecoveryKey()
    const account: Account = {
      id: randomUUID().slice(0, 8), name: clean,
      salt: salt.toString('base64'), byPassword: sealValue(keyFromSecret(password, salt), key.toString('base64')).toString('base64'),
      recoverySalt: recoverySalt.toString('base64'), byRecovery: sealValue(keyFromSecret(normaliseRecovery(recoveryKey), recoverySalt), key.toString('base64')).toString('base64')
    }
    this.write(account)
    mkdirSync(this.userDir(account.id), { recursive: true })
    return { id: account.id, recoveryKey, key }
  }

  private find(id: string): Account {
    const a = this.all().find((x) => x.id === id)
    if (!a) throw new Error('NO_ACCOUNT')
    return a
  }

  private throttle(id: string): void {
    const f = this.fails.get(id)
    if (f && f.until > Date.now()) throw new Error('TOO_MANY_TRIES')
  }

  private failed(id: string): never {
    const count = (this.fails.get(id)?.count ?? 0) + 1
    this.fails.set(id, { count, until: count >= 5 ? Date.now() + Math.min(300_000, 2 ** (count - 4) * 5000) : 0 })
    throw new Error('WRONG_PASSWORD')
  }

  unlock(id: string, password: string): Buffer {
    this.throttle(id)
    const a = this.find(id)
    try {
      const key = Buffer.from(openValue(keyFromSecret(password, Buffer.from(a.salt, 'base64')), Buffer.from(a.byPassword, 'base64')), 'base64')
      this.fails.delete(id)
      return key
    } catch { return this.failed(id) }
  }

  // Forgot the password: the recovery key opens the data and a new password is set.
  recover(id: string, recoveryKey: string, newPassword: string): Buffer {
    if (newPassword.length < MIN_PASSWORD) throw new Error('PASSWORD_SHORT')
    this.throttle(id)
    const a = this.find(id)
    let key: Buffer
    try {
      key = Buffer.from(openValue(keyFromSecret(normaliseRecovery(recoveryKey), Buffer.from(a.recoverySalt, 'base64')), Buffer.from(a.byRecovery, 'base64')), 'base64')
    } catch { return this.failed(id) }
    this.rewrap(a, key, newPassword)
    return key
  }

  changePassword(id: string, oldPassword: string, newPassword: string): void {
    if (newPassword.length < MIN_PASSWORD) throw new Error('PASSWORD_SHORT')
    const key = this.unlock(id, oldPassword)
    this.rewrap(this.find(id), key, newPassword)
  }

  // A fresh recovery key. The old one stops working. Needs the password, so a shown key cannot be swapped by someone else.
  newRecoveryKey(id: string, password: string): string {
    const key = this.unlock(id, password), a = this.find(id)
    const recoveryKey = newRecoveryKey(), recoverySalt = randomBytes(16)
    const next: Account = { ...a, recoverySalt: recoverySalt.toString('base64'), byRecovery: sealValue(keyFromSecret(normaliseRecovery(recoveryKey), recoverySalt), key.toString('base64')).toString('base64') }
    this.write(next)
    return recoveryKey
  }

  private rewrap(a: Account, key: Buffer, password: string): void {
    const salt = randomBytes(16)
    const next = { ...a, salt: salt.toString('base64'), byPassword: sealValue(keyFromSecret(password, salt), key.toString('base64')).toString('base64') }
    this.write(next)
    this.fails.delete(a.id)
  }
}
