// End-to-end: launches the built app with a wav file as the "microphone",
// presses the voice button, waits for the words to land in the text box, then presses Enter.
// Usage: npm run build && npm run e2e -- path/to/16k-mono.wav "expected words"
import { _electron as electron } from 'playwright-core'
import { newData, unlock } from './helpers.mjs'

const [, , wav, expected = ''] = process.argv
if (!wav) { console.error('usage: npm run e2e -- file.wav "expected words"'); process.exit(2) }

const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: newData(), SIMON_FAKE_MIC: wav } })
const page = await app.firstWindow()
await unlock(page)
const fail = async (msg) => { console.error('FAIL:', msg); await app.close(); process.exit(1) }
const log = []
page.on('console', (m) => log.push(m.text()))

await page.waitForSelector('textarea[aria-label="Message"]')
const mic = page.getByRole('button', { name: 'Voice activation' }).last() // prompt-bar button
await mic.click()
await page.waitForSelector('button[aria-pressed="true"]', { timeout: 10000 }).catch(() => fail('did not enter recording state'))
const t0 = Date.now()
await page.waitForTimeout(6500) // fake mic loops the wav; record about one full pass
await mic.click()
console.log('recording state ok; stopped after', ((Date.now() - t0) / 1000).toFixed(1), 's')

const input = page.locator('textarea[aria-label="Message"]')
await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.length > 0, null, { timeout: 60000 })
  .catch(async () => fail('no text arrived. toast: ' + (await page.locator('[role=alert]').allTextContents()).join('|') + ' log: ' + log.join(' | ')))
const text = await input.inputValue()
console.log('text box:', JSON.stringify(text))

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
if (expected) {
  const got = new Set(norm(text)); const want = norm(expected)
  const hit = want.filter((w) => got.has(w)).length
  console.log(`matched ${hit}/${want.length}`)
  if (hit / want.length < 0.8) await fail('too few expected words')
}
await page.screenshot({ path: process.env.SHOT ?? 'e2e-dictation.png' })
await input.press('Enter')
await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value === '', null, { timeout: 30000 }).catch(() => undefined)
const cleared = await input.inputValue()
if (cleared !== '') await fail('Enter did not clear the text box')
console.log('Enter sent and cleared the box. PASS')
await app.close()
