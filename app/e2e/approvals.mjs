// Sprint 5: Allow/Deny card, usage meters, new/resume sessions from the agent panel.
import { _electron as electron } from 'playwright-core'
import { unlock, filesRoot } from './helpers.mjs'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'simon-appr-'))
const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: data, SIMON_ENGINE: 'mock' } })
const page = await app.firstWindow()
await unlock(page)
// Ask before searching, so the Allow/Deny card shows.
mkdirSync(join(filesRoot(data), 'workspaces/altio/framework'), { recursive: true })
writeFileSync(join(filesRoot(data), 'workspaces/altio/framework/framework.json'), JSON.stringify({ freeResearch: false }))
const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
const box = page.getByLabel('Message')
await page.waitForSelector('text=No projects yet')

await page.getByRole('button', { name: 'Skeptic' }).first().click()
await page.getByRole('button', { name: 'New session' }).click()
await box.fill('please search the web for clinics'); await box.press('Enter')
await page.waitForSelector('[role=alertdialog]:has-text("Skeptic wants to search the web")', { timeout: 15000 })
await check(true, 'Allow/Deny card appears in the right rail with the agent and the search')
await page.getByRole('button', { name: 'Allow' }).click()
await page.getByRole('button', { name: /Thinking · / }).click()
await page.waitForSelector('text=Searched the web: dental clinic online booking adoption', { timeout: 15000 })
await page.waitForSelector('text=Mock reply to: please search')
await check(true, 'Allow lets the search run and logs it in the chat')

await page.waitForSelector('button[aria-label="Send"]')
await box.fill('search again'); await box.press('Enter')
await page.waitForSelector('[role=alertdialog]')
await page.getByRole('button', { name: 'Deny' }).click()
await page.waitForSelector('text=I will not search the web')
await check(true, 'Deny stops the search and the agent says so')

await page.waitForSelector('text=5-hour limit'); await page.waitForSelector('text=Weekly limit')
await check(true, 'usage meters for the 5-hour and weekly limits are shown')

await page.getByRole('button', { name: 'Skeptic' }).first().click()
const rows = page.locator('aside[aria-label="Skeptic panel"] button:has(b)')
await check(await rows.count() === 1, 'panel lists the session with its tokens')
await page.getByRole('button', { name: 'New session' }).click()
await page.waitForSelector('button[aria-label="Send"]')
await box.fill('a second session'); await box.press('Enter')
await page.waitForSelector('text=Mock reply to: a second session')
await page.getByRole('button', { name: 'Skeptic' }).first().click()
await check(await rows.count() === 2, 'a new session is added next to the old one')
await rows.nth(1).click()
await page.waitForSelector('text=Mock reply to: please search')
await check(true, 'an older session can be opened again with its messages')
await app.close()
console.log('PASS')
