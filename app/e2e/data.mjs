// Sprint 3: empty state, project creation, persistence across restarts, files on disk, agent panel sessions.
import { _electron as electron } from 'playwright-core'
import { unlock, filesRoot } from './helpers.mjs'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'simon-data-'))
const launch = () => electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: data, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline' } })
const check = (ok, msg) => { if (!ok) { console.error('FAIL:', msg); process.exit(1) } console.log('ok  ', msg) }

let app = await launch()
let page = await app.firstWindow()
await unlock(page)
await page.waitForSelector('text=No projects yet')
check(true, 'empty state shown on first run')
check(await page.locator('button:has-text("Master brain")').first().isVisible(), 'workspace agents loaded')

await page.getByRole('button', { name: 'New project' }).first().click()
await page.getByLabel('Project name').fill('Clinic website')
await page.getByRole('button', { name: 'Create project' }).click()
await page.waitForSelector('h1:has-text("Clinic website")')
await page.waitForSelector('text=No plan yet')
check(true, 'project created and shown with "No plan yet"')
await app.close()
const db = join(filesRoot(data), '..', 'data.db')
const raw = [db, `${db}-wal`].filter(existsSync).map((f) => readFileSync(f).toString('latin1')).join('')
check(existsSync(db), 'state is kept in a local database file')
check(!raw.includes('Clinic website') && !raw.startsWith('SQLite format 3'), 'the whole database file is encrypted')

app = await launch(); page = await app.firstWindow()
await unlock(page)
await page.waitForSelector('h1:has-text("Clinic website")')
check(true, 'project is still there after restart')

await page.getByRole('button', { name: 'Skeptic', exact: false }).first().click()
await page.waitForSelector('text=No sessions yet')
await page.getByRole('button', { name: 'New session' }).click()
await page.waitForSelector('text=New session. Say what you want to work on.')
check(true, 'new session opens from the agent panel')
await app.close()
console.log('PASS')
