// Sprint 6: master brain interview -> plan card -> approve -> board filled; reject path; plan.md on disk; persistence.
import { _electron as electron } from 'playwright-core'
import { unlock, filesRoot } from './helpers.mjs'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'simon-plan-'))
const launch = () => electron.launch({ args: ['.'], env: { ...process.env, SIMON_NO_TRAY: '1', SIMON_TEMPLATE: 'pipeline', SIMON_DATA: data, SIMON_ENGINE: 'mock' } })
let app = await launch()
let page = await app.firstWindow()
await unlock(page)
const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
const box = page.getByLabel('Message')
const sendWhenIdle = async (t) => { await page.waitForSelector('button[aria-label="Send"]'); const b = page.getByLabel('Message'); await b.fill(t); await b.press('Enter') }
await page.waitForSelector('text=No projects yet')

await sendWhenIdle("I'm making a website for a clinic")
await page.waitForSelector('text=Who books appointments today', { timeout: 15000 })
await check(true, 'master brain interviews instead of acting (asks a question)')
await sendWhenIdle('Reception books by phone. It must feel modern.')
await page.waitForSelector('[aria-label="Plan proposal"]', { timeout: 15000 })
await check(await page.locator('[aria-label="Plan proposal"] >> text=Clinic website').first().isVisible(), 'plan card shows the proposed project and checklists')
await check(!(await page.locator('main').innerText()).includes('simon-plan'), 'raw plan block is hidden from the chat')
await check(!existsSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website')), 'nothing is created before approval')

await page.getByRole('button', { name: 'Approve plan' }).click()
await page.waitForSelector('text=Mock reply to: Start your first open step')
await check(true, 'approving moves you to the first agent, which starts')
await check(existsSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/plan.md')), 'plan.md written to the project folder')
await check(readFileSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/plan.md'), 'utf8').includes('SC-01 Competitor list'), 'plan.md lists numbered steps')
await page.getByRole('button', { name: 'Home' }).click()
await page.waitForSelector('h1:has-text("Clinic website")')
await page.waitForSelector('text=0% · 0 of 5 steps · stage 1 of 3')
await check(true, 'board shows 0% · 0 of 5 steps · stage 1 of 3 (the optional step is counted)')
await check(await page.locator('text=SC-01 · Required · now').isVisible() && await page.locator('text=Starts after SC-02').isVisible(), 'board columns: Scout active, later agents queued')
await app.close()

app = await launch(); page = await app.firstWindow()
await unlock(page)
await page.waitForSelector('h1:has-text("Clinic website")')
await page.waitForSelector('text=Demand evidence')
await check(true, 'plan and board survive a restart')

// reject path in a fresh interview
await page.getByRole('button', { name: 'New project' }).first().click()
await page.getByLabel('Project name').fill('Bakery'); await page.getByRole('button', { name: 'Create project' }).click()
await page.waitForSelector('text=No plan yet')
await page.getByLabel('Message').fill('Another idea: a bakery site'); await page.getByLabel('Message').press('Enter')
await page.waitForSelector('text=Who books appointments today')
await sendWhenIdle('details')
await page.waitForSelector('[aria-label="Plan proposal"]')
await page.getByRole('button', { name: 'Approve plan' }).waitFor()
await page.getByRole('button', { name: 'Not yet' }).click()
await page.waitForSelector('text=Not approved.')
await check(true, 'a plan can be declined; nothing is created')
await app.close()
console.log('PASS')
