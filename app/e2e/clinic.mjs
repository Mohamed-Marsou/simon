// Sprint 12: the whole clinic scenario, start to finish, in one run.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { newData, start, filesRoot } from './helpers.mjs'
const data = newData()
let { app, page, check, say, makePlan } = await start(data)
await makePlan()
await check(true, '1-3. interview, plan, approval')
await page.getByRole('button', { name: 'Scout' }).first().click(); await page.getByRole('button', { name: 'New session' }).click()
await say('start my first step'); await page.waitForSelector('text=Mock reply to: start my first step')
await check(true, '4. Scout session starts with the project loaded')
await page.getByRole('button', { name: 'Back to board' }).click()
await page.getByRole('button', { name: 'Confirm' }).first().click(); await page.waitForSelector('text=1 of 5 steps')
await app.close()
;({ app, page, check, say } = await start(data))
await page.waitForSelector('text=1 of 5 steps')
await check(true, '5-6. progress is kept after leaving and coming back')
await say('where are we?'); await page.waitForSelector('text=Clinic website: 20% (1 of 5 steps).')
await check(true, '7. "where are we?" matches the board')
await page.getByRole('button', { name: 'Back to board' }).click()
await page.getByRole('button', { name: 'Confirm' }).first().click()
await page.waitForSelector('text=Mock reply to: Start your first open step')
await check(existsSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/summaries/scout.md')), '8. Scout hands its notes to Skeptic, whose session opens by itself')
await check(existsSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/reports/scout.md')), '8b. Scout leaves a full report')
const home = async () => { await page.getByRole('button', { name: 'Home' }).click(); await page.waitForSelector('h1:has-text("Clinic website")') }
await home()
await page.getByRole('button', { name: 'Files', exact: true }).or(page.getByRole('tab', { name: 'Files' })).first().click()
await page.waitForSelector('text=reports/scout.md')
await check(true, '8c. the Files tab lists the project documents')
await page.getByRole('tab', { name: 'Board' }).click()
for (let i = 0; i < 3; i++) {
  await page.getByRole('button', { name: 'Confirm' }).first().click()
  if (i === 0) await page.waitForSelector(`text=${3 + i} of 5 steps`)
  else await page.waitForTimeout(1500) // a finished stage moves to the next agent
  await home()
}
await page.waitForSelector('text=100% · 5 of 5 steps')
await check(true, '9. every agent finishes: 100%')
await say('start now: send scout and take me to brand')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForSelector('text=Brand: Clinic website'); await page.waitForSelector('text=Scout finished: reports/scout-mission.md')
await check(existsSync(join(filesRoot(data), 'workspaces/altio/projects/clinic-website/reports/scout-mission.md')), '10. the master brain sends Scout on a side mission and moves you to Brand')
await app.close()
console.log('PASS')
