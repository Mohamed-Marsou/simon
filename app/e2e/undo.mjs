// Sprint 21: take back what an agent wrote.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { filesRoot, newData, start } from './helpers.mjs'

const data = newData()
const { app, page, check, say } = await start(data, 'altio')
await page.getByRole('button', { name: 'Clients' }).first().click()
await page.getByRole('button', { name: 'New session' }).click()
await say('write a readme in x')
await page.getByRole('button', { name: 'Undo' }).waitFor()
const target = () => existsSync(join(filesRoot(data), 'x', 'README.md'))
await check(target(), 'the agent wrote the file')
await page.screenshot({ path: process.argv[2] ?? 'out/undo.png' })
await page.getByRole('button', { name: 'Undo' }).click()
await page.getByRole('button', { name: 'Redo' }).waitFor()
await check(!target(), 'Undo takes it back')
await page.getByRole('button', { name: 'Redo' }).click()
await page.getByRole('button', { name: 'Undo' }).waitFor()
await check(target(), 'Redo puts it back')
await say('undo that')
await page.waitForSelector('text=Undone: x/README.md')
await check(!target(), 'typing "undo that" works too')
await app.close()
console.log('PASS')
