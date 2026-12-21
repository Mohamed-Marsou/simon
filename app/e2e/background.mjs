// Closing the window with X hides it, locks it, and agents keep working.
import { _electron as electron } from 'playwright-core'
import { newData, unlock } from './helpers.mjs'
const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: newData(), SIMON_ENGINE: 'mock' } })
const page = await app.firstWindow(); page.setDefaultTimeout(20000)
const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
await unlock(page)
const box = page.getByLabel('Message'); await box.fill('slow please, who am I talking to'); await box.press('Enter')
await page.waitForSelector('text=slow please')
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
await page.waitForTimeout(500)
await check(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()) === false, 'the X button hides the window instead of quitting')
await page.waitForTimeout(6000) // the slow reply finishes while hidden
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
await page.locator('form[aria-label="Log in"]').waitFor()
await check(true, 'reopening asks for the password again')
await page.getByLabel('Password').fill('test-pass-123'); await page.getByRole('button', { name: 'Log in' }).click()
await page.getByLabel('Message').waitFor()
await page.getByRole('button', { name: 'Master brain', exact: true }).first().click()
await page.waitForSelector('aside[aria-label="Master brain panel"][aria-hidden="false"]'); await page.waitForTimeout(500)
await page.locator('aside[aria-label="Master brain panel"] button:has(b)').first().click()
await page.waitForSelector('text=Who books appointments today')
await check(true, 'the agent finished its reply while the window was hidden')
await app.close()
console.log('PASS')
