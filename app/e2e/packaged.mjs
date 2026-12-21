// Smoke test of the built installer payload: window opens, offline dictation works from the packaged model.
// Usage: node e2e/packaged.mjs path/to/16k-mono.wav   (after npm run dist)
import { _electron as electron } from 'playwright-core'
import { resolve } from 'node:path'
import { newData, unlock } from './helpers.mjs'

const app = await electron.launch({ executablePath: resolve('dist/win-unpacked/Simon.exe'), env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: newData(), SIMON_ENGINE: 'mock', SIMON_FAKE_MIC: process.argv[2] } })
const page = await app.firstWindow()
await unlock(page)
await page.getByLabel('Message').waitFor()
console.log('ok   installed app opens')
const mic = page.getByRole('button', { name: 'Voice activation' }).last()
await mic.click(); await page.waitForTimeout(5000); await mic.click()
await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.length > 0, null, { timeout: 60000 })
console.log('ok   dictation in the installed app:', JSON.stringify(await page.getByLabel('Message').inputValue()))
await app.close()
console.log('PASS')
