// Sprint 10: "where are we?" from files, project-load warning, inbox.
import { newData, start } from './helpers.mjs'
const { app, page, check, say, makePlan } = await start(newData())
await makePlan()
await say('where are we?')
await page.waitForSelector('text=From your files')
await check(await page.locator('text=Clinic website: 0% (0 of 5 steps).').first().isVisible(), 'status is answered from the files without the model')
for (let i = 1; i <= 4; i++) {
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill(`Extra ${i}`); await page.getByRole('button', { name: 'Create project' }).click()
}
await page.getByRole('button', { name: 'New project' }).first().click()
await check(await page.getByRole('note').isVisible() && await page.getByRole('button', { name: 'Create anyway' }).count() === 1, 'a sixth project gets a load warning')
await page.getByRole('button', { name: 'Cancel' }).click()
await page.getByRole('button', { name: /^Inbox/ }).click(); await page.waitForSelector('h1:has-text("Inbox")')
await page.getByRole('button', { name: /SC-01 Competitor list/ }).click()
await page.waitForSelector('h1:has-text("Clinic website")')
await check(true, 'inbox lists the next step and jumps to its board')
await app.close()
console.log('PASS')
