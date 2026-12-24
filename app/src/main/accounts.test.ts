import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from './accounts'
import { keyFromSecret, openValue, sealValue, randomKey } from './crypto'

const fresh = (): Accounts => new Accounts(mkdtempSync(join(tmpdir(), 'simon-acc-')))

describe('encryption', () => {
  it('round-trips and rejects a wrong key or a changed value', () => {
    const k = randomKey(), sealed = sealValue(k, '{"a":"secret"}')
    expect(openValue(k, sealed)).toBe('{"a":"secret"}')
    expect(sealed.toString('utf8')).not.toContain('secret')
    expect(() => openValue(randomKey(), sealed)).toThrow()
    sealed[sealed.length - 1] ^= 1
    expect(() => openValue(k, sealed)).toThrow()
  })
})

describe('accounts', () => {
  it('registers, logs in with the password and refuses a wrong one', () => {
    const a = fresh()
    const r = a.register('Mohamed', 'correct horse')
    expect(a.list()).toEqual([{ id: r.id, name: 'Mohamed' }])
    expect(a.unlock(r.id, 'correct horse').equals(r.key)).toBe(true)
    expect(() => a.unlock(r.id, 'wrong password')).toThrow('WRONG_PASSWORD')
  })
  it('checks name and password length, and duplicate names', () => {
    const a = fresh()
    expect(() => a.register('', 'long enough pw')).toThrow('NAME_REQUIRED')
    expect(() => a.register('X', 'short')).toThrow('PASSWORD_SHORT')
    a.register('X', 'long enough pw')
    expect(() => a.register('x', 'long enough pw')).toThrow('NAME_TAKEN')
  })
  it('recovers with the recovery key and sets a new password', () => {
    const a = fresh(), r = a.register('Mo', 'first password')
    expect(r.recoveryKey).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/)
    expect(() => a.recover(r.id, 'AAAAA-AAAAA-AAAAA-AAAAA', 'new password!')).toThrow('WRONG_PASSWORD')
    expect(a.recover(r.id, r.recoveryKey.toLowerCase(), 'new password!').equals(r.key)).toBe(true)
    expect(() => a.unlock(r.id, 'first password')).toThrow()
    expect(a.unlock(r.id, 'new password!').equals(r.key)).toBe(true)
  })
  it('changes the password', () => {
    const a = fresh(), r = a.register('Mo', 'first password')
    a.changePassword(r.id, 'first password', 'second password')
    expect(() => a.unlock(r.id, 'first password')).toThrow()
    expect(a.unlock(r.id, 'second password').equals(r.key)).toBe(true)
  })
  it('makes a new recovery key and retires the old one', () => {
    const a = fresh(), r = a.register('Mo', 'first password')
    expect(() => a.newRecoveryKey(r.id, 'wrong password')).toThrow('WRONG_PASSWORD')
    const next = a.newRecoveryKey(r.id, 'first password')
    expect(next).not.toBe(r.recoveryKey); expect(next).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/)
    expect(() => a.recover(r.id, r.recoveryKey, 'another password')).toThrow('WRONG_PASSWORD')
    expect(a.recover(r.id, next, 'another password').equals(r.key)).toBe(true)
  })
  it('slows down after repeated wrong passwords', () => {
    const a = fresh(), r = a.register('Mo', 'first password')
    for (let i = 0; i < 5; i++) expect(() => a.unlock(r.id, 'nope nope nope')).toThrow('WRONG_PASSWORD')
    expect(() => a.unlock(r.id, 'first password')).toThrow('TOO_MANY_TRIES')
  })
  it('never writes the password or the key in clear', () => {
    const root = mkdtempSync(join(tmpdir(), 'simon-acc-')), a = new Accounts(root), r = a.register('Mo', 'unique-password-123')
    a.close()
    const file = readFileSync(join(root, 'app.db')).toString('latin1')
    expect(file).not.toContain('unique-password-123'); expect(file).not.toContain(r.key.toString('base64'))
  })
})

describe('accounts from before the database', () => {
  it('are copied in once, and the old password and recovery key still work', () => {
    const root = mkdtempSync(join(tmpdir(), 'simon-acc-')), key = randomKey(), salt = randomBytes(16), recoverySalt = randomBytes(16)
    const wrap = (secret: string, s: Buffer): string => sealValue(keyFromSecret(secret, s), key.toString('base64')).toString('base64')
    writeFileSync(join(root, 'accounts.json'), JSON.stringify([{ id: 'abc12345', name: 'Mo', salt: salt.toString('base64'), byPassword: wrap('old password', salt), recoverySalt: recoverySalt.toString('base64'), byRecovery: wrap('AAAAABBBBBCCCCCDDDDD', recoverySalt) }]))
    const a = new Accounts(root)
    expect(a.list()).toEqual([{ id: 'abc12345', name: 'Mo' }])
    expect(a.unlock('abc12345', 'old password').equals(key)).toBe(true)
    expect(existsSync(join(root, 'accounts.json'))).toBe(false)
    expect(existsSync(join(root, 'accounts.before-database.json'))).toBe(true)
    a.close()
    const again = new Accounts(root)
    expect(again.recover('abc12345', 'aaaaa-bbbbb-ccccc-ddddd', 'new password!').equals(key)).toBe(true)
  })
})
