// Sprint 11: voice choice, theme, limits, sound pack, workspace switching.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { newData, start } from './helpers.mjs'
const data = newData()
const { app, page, check } = await start(data)
const read = (f) => JSON.parse(readFileSync(join(data, f), 'utf8'))
await page.getByRole('button', { name: 'Settings' }).click()
await page.getByRole('radio').nth(1).check(); await page.getByLabel('Theme').selectOption('light'); await page.getByLabel('Sound pack').selectOption('chime')
await page.getByLabel('Project limit').fill('3'); await page.getByLabel('Memory limit').click(); await page.waitForTimeout(500)
await check(read('workspaces/altio/workspace.json').voiceId === 'female-1' && read('workspaces/altio/workspace.json').projectLimit === 3, 'voice and limit saved to the workspace')
await check(read('settings.json').theme === 'light' && read('settings.json').soundPack === 'chime', 'theme and sound pack saved')
await check(await page.evaluate(() => document.documentElement.dataset.theme) === 'light', 'light theme applied')
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
await page.getByTitle('Switch workspace').click(); await page.getByRole('menuitem', { name: 'New workspace' }).click()
await page.getByLabel('Workspace name').fill('Personal'); await page.getByRole('button', { name: 'Create workspace' }).click()
await page.getByRole('button', { name: /Personal/ }).waitFor()
await check(read('settings.json').workspaceId === 'personal', 'new workspace created and selected')
await page.getByTitle('Switch workspace').click(); await page.getByRole('menuitem', { name: 'Altio' }).click()
await page.getByTitle('Switch workspace').filter({ hasText: 'Altio' }).waitFor()
await check(true, 'switching back works')
await app.close()
console.log('PASS')
