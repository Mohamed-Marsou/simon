import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from './accounts'
import { openValue, sealValue, randomKey } from './crypto'
import { FileKv } from './kv'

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
    const file = readFileSync(join(root, 'accounts.json'), 'utf8')
    expect(file).not.toContain('unique-password-123'); expect(file).not.toContain(r.key.toString('base64'))
  })
})

describe('file state store', () => {
  it('lists keys by prefix', () => {
    const kv = new FileKv(mkdtempSync(join(tmpdir(), 'simon-kv-')))
    kv.set('ws:a:project:1', { x: 1 }); kv.set('ws:a:session:2', { y: 2 }); kv.set('settings', {})
    expect(kv.keys('ws:a:project:')).toEqual(['ws:a:project:1'])
    expect(kv.get('ws:a:session:2')).toEqual({ y: 2 }); kv.delete('settings'); expect(kv.get('settings')).toBeUndefined()
  })
})
