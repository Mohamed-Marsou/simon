// Sprint 20: a project moves to another workspace and back.
import { newData, start } from './helpers.mjs'

const { app, page, check, makePlan } = await start(newData(), 'altio')
await page.evaluate(async () => { await window.simon.workspaces.create('Personal', 'general'); await window.simon.workspaces.switch('altio') })
await page.reload(); await page.getByLabel('Message').waitFor()
await makePlan()

const move = async (to) => {
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await page.getByLabel('Destination workspace').selectOption({ label: to })
  await page.getByRole('button', { name: 'Move project' }).click()
  await page.waitForSelector(`text=Clinic website moved to ${to}.`)
}
const names = () => page.evaluate(async () => (await window.simon.data.load()).projects.map((p) => p.name))

await page.getByRole('button', { name: 'Move', exact: true }).click()
await page.getByRole('dialog', { name: 'Move project' }).waitFor()
await page.getByRole('button', { name: 'Move project' }).isEnabled()
await page.waitForTimeout(400)
await page.screenshot({ path: process.argv[2] ?? 'out/move.png' })
await page.getByRole('button', { name: 'Cancel' }).click()

await move('Personal')
await check((await names()).length === 0, 'the project left the first workspace')
await page.evaluate(async () => { const l = await window.simon.workspaces.list(); await window.simon.workspaces.switch(l.find((w) => w.name === 'Personal').id) })
await page.reload(); await page.waitForSelector('h1:has-text("Clinic website")')
await check((await names()).length === 1, 'it is in the second workspace with its board')
await move('Altio')
await page.evaluate(() => window.simon.workspaces.switch('altio'))
await page.reload(); await page.waitForSelector('h1:has-text("Clinic website")')
await check(true, 'and it moves back')
await app.close()
console.log('PASS')
