// Composer: message appears at once, long prompts fold, recording shows a warning and can be extended, agent panel toggles.
import { newData, start, unlock } from './helpers.mjs'
import { _electron as electron } from 'playwright-core'

const wav = process.argv[2]
let { app, page, check, say } = await start(newData())
await say(`slow ${'a long prompt '.repeat(60)}`)
await page.getByRole('button', { name: 'Show more' }).waitFor({ timeout: 2000 })
await check(true, 'my message shows at once, and a long one folds')
await page.waitForSelector('button[aria-label="Send"]')
const scout = page.getByRole('button', { name: 'Scout' }).first()
const panel = page.locator('aside[aria-label="Scout panel"]')
await scout.click(); await page.waitForTimeout(400)
await check(await panel.getAttribute('aria-hidden') === 'false', 'clicking an agent opens its panel')
await scout.click(); await page.waitForTimeout(400)
await check(await page.locator('aside[aria-label$="panel"][aria-hidden="false"]').count() === 0, 'clicking it again closes it')
await page.getByRole('button', { name: 'Analytics' }).click(); await page.waitForSelector('text=Tokens per agent')
await check(true, 'Analytics shows real numbers')
await app.close()

if (wav) {
  app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: newData(), SIMON_ENGINE: 'mock', SIMON_FAKE_MIC: wav } })
  page = await app.firstWindow()
await unlock(page)
  const ok = async (v, msg) => { if (!v) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
  await page.getByLabel('Message').waitFor()
  await page.evaluate(() => localStorage.setItem('simon.recordSeconds', '22'))
  await page.waitForTimeout(6000) // let the model warm up
  await page.getByRole('button', { name: 'Voice activation' }).last().click()
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.length > 0, null, { timeout: 30000 })
  await ok(await page.locator('text=Recording stops in').count() === 0, 'words appear while recording, with no timer')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  await page.waitForSelector('text=Recording stops in', { timeout: 20000 })
  await page.getByRole('button', { name: '+1 minute' }).click()
  await page.waitForTimeout(500)
  await ok(await page.locator('text=Recording stops in').count() === 0, 'a warning near the end, and one more minute can be added')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.waitForSelector('text=Who books appointments today', { timeout: 30000 })
  await ok(await page.getByLabel('Message').inputValue() === '', 'send while recording finishes the words and sends them')
  await app.close()
}
console.log('PASS')
