import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const newData = () => mkdtempSync(join(tmpdir(), 'simon-e2e-'))

export async function start(data) {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: data, SIMON_ENGINE: 'mock' } })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  await page.getByLabel('Message').waitFor()
  const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
  const say = async (text) => { await page.waitForSelector('button[aria-label="Send"]'); const b = page.getByLabel('Message'); await b.fill(text); await b.press('Enter') }
  // Interview the mock master brain and approve its plan, leaving the board open.
  const makePlan = async () => {
    await say("I'm making a website for a clinic"); await page.waitForSelector('text=Who books appointments today')
    await say('Reception books by phone'); await page.getByRole('button', { name: 'Approve plan' }).click()
    await page.waitForSelector('text=Mock reply to: Start your first open step')
    await page.getByRole('button', { name: 'Home' }).click(); await page.waitForSelector('h1:has-text("Clinic website")')
  }
  return { app, page, check, say, makePlan }
}
