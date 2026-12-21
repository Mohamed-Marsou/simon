// Sprint 9: timeline, sessions, notes (saved to disk), decisions, projects page.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { newData, start, filesRoot } from './helpers.mjs'
const data = newData()
const { app, page, check, makePlan } = await start(data)
await makePlan()
await page.getByRole('button', { name: 'Confirm' }).first().click(); await page.waitForSelector('text=1 of 5 steps')
await page.getByRole('tab', { name: 'Timeline' }).click(); await page.waitForSelector('text=SC-01 · Competitor list')
await check(true, 'timeline shows what happened')
await page.getByRole('tab', { name: 'Decisions' }).click(); await page.waitForSelector('text=Plan approved')
await check(true, 'decisions tab shows the plan approval')
await page.getByRole('tab', { name: 'Sessions' }).click(); await page.waitForSelector("text=I'm making a website for a clinic")
await check(true, 'sessions tab lists the project sessions')
await page.getByRole('tab', { name: 'Notes' }).click()
await page.getByLabel('Project notes').fill('Call the clinic on Monday'); await page.getByRole('tab', { name: 'Board' }).click()
await page.waitForTimeout(300)
await check(readFileSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/notes.md'), 'utf8') === 'Call the clinic on Monday', 'notes are saved to notes.md')
await page.getByRole('button', { name: /^Projects/ }).first().click(); await page.waitForSelector('h1:has-text("Projects")')
await check(await page.locator('text=20% · 1 of 5 steps').isVisible(), 'projects page shows progress per project')
await app.close()
console.log('PASS')
