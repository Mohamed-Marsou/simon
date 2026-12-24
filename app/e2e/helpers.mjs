import { _electron as electron } from 'playwright-core'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Creates the test account the first time and logs in afterwards. Skips the intro.
export async function unlock(page, name = 'Tester', password = 'test-pass-123') {
  const form = page.locator('form[aria-label="Create account"], form[aria-label="Log in"]').first()
  await form.waitFor()
  if (await page.locator('form[aria-label="Create account"]').count()) {
    await page.getByLabel('Your name').fill(name)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Repeat password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.getByLabel('I saved it').check()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
  } else {
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Log in' }).click()
  }
  await page.getByLabel('Message').waitFor()
}

// A document of the newest project, read from the app's records. Null when there is none.
export const readDoc = (page, name) => page.evaluate(async (n) => {
  const p = (await window.simon.data.load()).projects.at(-1)
  if (!p) return null
  const d = await window.simon.data.docs(p.id)
  return n === 'notes.md' ? d.notes || null : d.files.find((f) => f.name === n)?.text ?? null
}, name)

// Where one account keeps its ordinary files (attachments, files an agent was asked to make).
export function filesRoot(data) {
  const users = join(data, 'users')
  return join(users, readdirSync(users)[0], 'files')
}

export const newData = () => mkdtempSync(join(tmpdir(), 'simon-e2e-'))

export async function start(data, template = 'pipeline') {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: data, SIMON_ENGINE: 'mock', SIMON_NO_TRAY: '1', ...(template ? { SIMON_TEMPLATE: template } : { SIMON_TEMPLATE: '' }) } })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  await unlock(page)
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
