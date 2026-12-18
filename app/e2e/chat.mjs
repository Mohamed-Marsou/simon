// Sprint 4: send from the board (opens a master brain session), streaming reply, saved on disk, stop button, resume.
import { _electron as electron } from 'playwright-core'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'simon-chat-'))
const app = await electron.launch({ args: ['.'], env: { ...process.env, SIMON_DATA: data, SIMON_ENGINE: 'mock' } })
const page = await app.firstWindow()
const check = async (ok, msg) => { if (!ok) { console.error('FAIL:', msg); await app.close(); process.exit(1) } console.log('ok  ', msg) }
const box = page.getByLabel('Message')
await page.waitForSelector('text=No projects yet')

await box.fill('Hello from the board'); await box.press('Enter')
await page.waitForSelector('text=Who books appointments today', { timeout: 15000 })
await check(true, 'board message opens a master brain session and streams its first question')
await check(await page.locator('h2:has-text("Hello from the board")').isVisible(), 'session titled from the first message')

await page.getByRole('button', { name: 'Scout' }).first().click()
await page.getByRole('button', { name: 'New session' }).click()
await box.fill('Find competitors'); await box.press('Enter')
await page.waitForSelector('text=Mock reply to: Find competitors', { timeout: 15000 })
await check(true, 'agent session streams a reply')
await page.waitForSelector('button[aria-label="Send"]')
await box.fill('second message'); await box.press('Enter')
await page.waitForSelector('text=Mock reply to: second message')
await check(true, 'follow-up reply in the same session')

await page.waitForSelector('button[aria-label="Send"]')
await box.fill('slow one'); await box.press('Enter')
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=[stopped]', { timeout: 10000 })
await check(true, 'stop button ends a running reply and marks it')

const dir = join(data, 'workspaces/altio/sessions')
const scout = readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).find((x) => x.agentId === 'scout')
const saved = scout
await check(saved.messages.length >= 6 && saved.tokens.input > 0 && saved.sdkSessionId, `session saved to disk (${saved.messages.length} messages, ${saved.tokens.input} tokens)`)
await app.close()
console.log('PASS')
