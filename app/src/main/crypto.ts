import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'

// AES-256-GCM. A sealed value is: 12 byte nonce, 16 byte tag, then the encrypted bytes.
export function sealValue(key: Buffer, text: string): Buffer {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}

export function openValue(key: Buffer, sealed: Buffer): string {
  const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12))
  d.setAuthTag(sealed.subarray(12, 28))
  return Buffer.concat([d.update(sealed.subarray(28)), d.final()]).toString('utf8')
}

// A password becomes a key by scrypt, slow on purpose.
export function keyFromSecret(secret: string, salt: Buffer): Buffer {
  return scryptSync(secret.normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
}

export const randomKey = (): Buffer => randomBytes(32)
