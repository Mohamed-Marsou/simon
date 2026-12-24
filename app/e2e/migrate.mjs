// Data from before the database is moved over at the first log in, with a backup.
import { _electron as electron } from 'playwright-core'
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const seal = (key, text) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]) }
const wrap = (secret, salt, key) => seal(scryptSync(secret, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }), key.toString('base64')).toString('base64')

const data = mkdtempSync(join(tmpdir(), 'simon-migrate-'))
const fixture = JSON.parse(readFileSync('test/fixtures/old-data.json', 'utf8'))
const key = randomBytes(32), salt = randomBytes(16), recoverySalt = randomBytes(16), dir = join(data, 'users', 'old00001')
writeFileSync(join(data, 'accounts.json'), JSON.stringify([{ id: 'old00001', name: 'Tester', salt: salt.toString('base64'), byPassword: wrap('test-pass-123', salt, key), recoverySalt: recoverySalt.toString('base64'), byRecovery: wrap('AAAAABBBBBCCCCCDDDDD', recoverySalt, key) }]))
for (const [path, text] of Object.entries(fixture.files)) { mkdirSync(dirname(join(dir, 'files', path)), { recursive: true }); writeFileSync(join(dir, 'files', path), text) }
// The old database is written with the app's own database module, inside Electron's Node.
const rows = join(data, 'rows.json')
writeFileSync(rows, JSON.stringify(Object.entries(fixture.state).map(([k, v]) => [k, seal(key, JSON.stringify(v)).toString('base64')])))
const writer = "const D=require('better-sqlite3-multiple-ciphers');const db=new D(process.argv[1]);db.exec('create table kv (k text primary key, v blob not null)');const put=db.prepare('insert into kv values (?, ?)');for(const [k,v] of JSON.parse(require('fs').readFileSync(process.argv[2],'utf8')))put.run(k,Buffer.from(v,'base64'));db.close()"
execFileSync(createRequire(import.meta.url)('electron'), ['-e', writer, join(dir, 'simon.db'), rows], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })

const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: data, SIMON_ENGINE: 'mock', SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline' } })
const page = await app.firstWindow()
page.setDefaultTimeout(15000)
const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
await page.getByLabel('Password').fill('test-pass-123')
await page.getByRole('button', { name: 'Log in' }).click()
await page.getByLabel('Message').waitFor()
// The old data was left in the second workspace, so it opens there.
await check((await page.evaluate(() => window.simon.data.load())).projects[0].name === 'Side idea', 'the old password opens it, in the workspace it was left in')
await page.evaluate(() => window.simon.workspaces.switch('altio'))
await check((await page.evaluate(() => window.simon.data.load())).projects[0].name === 'Clinic website', 'the old project is there')
await check(existsSync(join(dir, 'data.db')) && !existsSync(join(dir, 'simon.db')), 'the new database took over')
await check(existsSync(join(dir, 'backup-before-database', 'simon.db')), 'a backup of the old data was kept')
const notes = await page.evaluate(async () => (await window.simon.data.docs((await window.simon.data.load()).projects[0].id)).notes)
await check(notes === 'Owner note: budget is small.', 'the notes came across')
await app.close()
console.log('PASS')
