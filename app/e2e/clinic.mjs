// Sprint 12: the whole clinic scenario, start to finish, in one run.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { newData, start } from './helpers.mjs'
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
await page.waitForSelector('text=Scout · done 2/2')
await check(existsSync(join(data, 'workspaces/altio/projects/clinic-website/handoffs/scout.md')), '8. Scout hands its notes to Skeptic')
for (let i = 0; i < 3; i++) {
  await page.getByRole('button', { name: 'Confirm' }).first().click()
  await page.waitForSelector(`text=${3 + i} of 5 steps`)
}
await page.waitForSelector('text=100% · 5 of 5 steps')
await check(true, '9. every agent finishes: 100%')
await app.close()
console.log('PASS')
