// With no model installed, pressing the voice button must show a clear message, not hang.
import { _electron as electron } from 'playwright-core'
import { newData, unlock } from './helpers.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const wav = process.argv[2]
const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: newData(), SIMON_FAKE_MIC: wav, SIMON_ROOT: mkdtempSync(join(tmpdir(), 'simon-')) } })
const page = await app.firstWindow()
await unlock(page)
await page.waitForSelector('textarea[aria-label="Message"]')
const mic = page.getByRole('button', { name: 'Voice activation' }).last()
await mic.click(); await page.waitForTimeout(2500); await mic.click()
const alert = await page.waitForSelector('[role=alert]', { timeout: 20000 }).then((e) => e.textContent()).catch(() => null)
await app.close()
if (alert && alert.includes('get-model')) { console.log('PASS:', alert); process.exit(0) }
console.error('FAIL: got', alert); process.exit(1)
