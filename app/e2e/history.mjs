// Importing earlier work: projects with progress, chats with their dates, and the hours in Analytics.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { newData, start } from './helpers.mjs'

const data = newData()
const { app, page, check } = await start(data, '')
const file = join(data, 'history.json')
writeFileSync(file, JSON.stringify({
  kind: 'simon-history', workspace: 'altio', lockedOn: '2026-12-25',
  projects: [{ id: 'cafe', name: 'Cafe demo', createdAt: '2026-11-01T10:00:00.000Z', checklists: { dev: [{ title: 'Front end', done: true }, { title: 'Back end', done: false }] } }],
  sessions: [{ ref: 'a1', projectId: 'cafe', agentId: 'dev', title: 'Build the cafe', start: '2026-11-02T10:00:00.000Z', end: '2026-11-02T12:00:00.000Z', you: 3600, ai: 7200, messages: 5, tokens: 5000, cost: 3, first: 'Build it', last: 'Done.' }]
}))

await page.getByRole('button', { name: 'Analytics' }).click()
await page.getByLabel('Import history file').setInputFiles(file)
await page.waitForSelector('text=Imported 1 projects and 1 chats.')
await page.getByRole('cell', { name: 'Cafe demo' }).waitFor()
await check(await page.getByRole('cell', { name: '3.0 h' }).count() === 1, 'the hours per project are shown')
await page.getByRole('button', { name: /^Projects/ }).first().click()
await page.waitForSelector('text=50% · 1 of 2 steps')
await check(await page.getByText('· 3.0 h').count() === 1, 'the project card shows progress and time')
await app.close()
console.log('PASS')
