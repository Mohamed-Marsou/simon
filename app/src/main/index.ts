import { importHistory, stats } from './history'
import { app, BrowserWindow, ipcMain, session, shell, dialog, Tray, Menu, nativeImage } from 'electron'
import { join } from 'node:path'
import { modelInstalled, transcribe, warmUp } from './stt'
import { DataStore } from './store'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { FrameworkPackSchema } from '../shared/frameworkSchema'
import { TEMPLATES, templateById } from '../shared/templates'
import { ChatService } from './chat'
import { movePreview } from './move'
import { ClaudeEngine, MockEngine } from './engine'
import { Accounts } from './accounts'
import { openDb } from './db'
import { migrateAccount } from './migrate'
import { APP_ICON, TRAY_ICON } from './icon'

// Test hook: feed a wav file to the microphone instead of a real device.
if (process.env['SIMON_FAKE_MIC']) {
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env['SIMON_FAKE_MIC'])
}

// The speech model sits next to the app: ./models in development, resources/models in the installed app.
const root = (): string => process.env['SIMON_ROOT'] ?? (app.isPackaged ? process.resourcesPath : app.getAppPath())
let store: DataStore
let chat: ChatService
const dataRoot = (): string => process.env['SIMON_DATA'] ?? join(app.getPath('userData'), 'data')
const accounts = new Accounts(dataRoot())
let session_: { id: string; name: string } | null = null
let unlocked = false
let quitting = false
let tray: Tray | null = null
let trayTold = false

// Everything that touches data refuses to run while the app is locked.
function secure(channel: string, fn: (e: Electron.IpcMainInvokeEvent, ...a: any[]) => unknown): void {
  ipcMain.handle(channel, (e, ...a) => {
    if (!unlocked) throw new Error('LOCKED')
    return fn(e, ...a)
  })
}

const broadcast = (channel: string, payload?: unknown): void => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload) }

function startSession(id: string, key: Buffer): void {
  if (session_ && session_.id === id) { unlocked = true; return }
  if (session_) { chat.stopAll(); store.db.close(); session_ = null }
  const info = accounts.list().find((a) => a.id === id)!
  const dir = accounts.userDir(id)
  try { migrateAccount(dir, key) } catch (e) { // data from before the database is copied in once
    console.error(e)
    throw new Error('MIGRATION_FAILED')
  }
  store = new DataStore(join(dir, 'files'), openDb(join(dir, 'data.db'), key), undefined, templateById(process.env['SIMON_TEMPLATE']))
  session_ = { id, name: info.name }
  chat = new ChatService(store, process.env['SIMON_ENGINE'] === 'mock' ? new MockEngine() : new ClaudeEngine(app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe') : undefined), (ev) => broadcast('chat:event', ev))
  chat.closeStaleMissions()
  unlocked = true
}

const authState = (): { accounts: { id: string; name: string }[]; unlocked: boolean; user: string | null } => ({ accounts: accounts.list(), unlocked, user: unlocked ? session_?.name ?? null : null })
const attempt = <T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } => { try { return { ok: true, value: fn() } } catch (e) { return { ok: false, error: (e as Error).message } } }

ipcMain.handle('auth:state', () => authState())
ipcMain.handle('auth:register', (_e, name: string, password: string) => attempt(() => {
  const r = accounts.register(String(name), String(password))
  startSession(r.id, r.key)
  return { recoveryKey: r.recoveryKey }
}))
ipcMain.handle('auth:login', (_e, id: string, password: string) => attempt(() => { startSession(String(id), accounts.unlock(String(id), String(password))) }))
ipcMain.handle('auth:recover', (_e, id: string, recoveryKey: string, password: string) => attempt(() => { startSession(String(id), accounts.recover(String(id), String(recoveryKey), String(password))) }))
ipcMain.handle('auth:lock', () => { unlocked = false; broadcast('auth:locked') })
ipcMain.handle('auth:newRecovery', (_e, password: string) => attempt(() => {
  if (!unlocked || !session_) throw new Error('LOCKED')
  return { recoveryKey: accounts.newRecoveryKey(session_.id, String(password)) }
}))
ipcMain.handle('auth:password', (_e, oldPassword: string, newPassword: string) => attempt(() => {
  if (!unlocked || !session_) throw new Error('LOCKED')
  accounts.changePassword(session_.id, String(oldPassword), String(newPassword))
}))

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0a0a0d',
    icon: nativeImage.createFromDataURL(APP_ICON),
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win.show())
  // The X button hides the window. Agents keep working. Quit from the tray icon.
  win.on('close', (e) => {
    if (quitting || process.env['SIMON_NO_TRAY']) return
    e.preventDefault()
    win.hide()
    if (unlocked && store?.settings().lockOnClose) { unlocked = false; broadcast('auth:locked') }
    if (!trayTold) { trayTold = true; tray?.displayBalloon({ title: 'Simon is still running', content: 'Agents keep working in the background. Use the tray icon to open or quit.' }) }
  })

  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

ipcMain.handle('app:version', () => app.getVersion())
ipcMain.handle('stt:status', () => ({ installed: modelInstalled(root()) }))
ipcMain.handle('stt:warmup', async () => {
  try { await warmUp(root()); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('stt:transcribe', async (_e, pcm: Float32Array) => {
  try { return { ok: true, text: await transcribe(root(), pcm, store.wordList()) } } catch (e) { return { ok: false, error: (e as Error).message } }
})

secure('data:load', () => ({ workspace: store.workspace(), projects: store.listProjects() }))
secure('project:create', (_e, name: string) => store.createProject(String(name).slice(0, 80)))
const guard = <T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } => {
  try { return { ok: true, value: fn() } } catch (e) { return { ok: false, error: (e as Error).message } }
}
secure('step:action', (_e, pid: string, sid: string, action, text?: string) => guard(() => chat.stepAction(pid, sid, action, text)))
secure('step:add', (_e, pid: string, agentId: string, title: string, required: boolean) => guard(() => store.addStep(pid, agentId, title, required)))
secure('project:events', (_e, pid: string) => store.events(pid))
secure('project:docs', (_e, pid: string) => ({ notes: store.readNotes(pid), files: store.listDocs(pid).filter((f) => f !== 'notes.md').map((name) => ({ name, text: store.readDoc(pid, name) })) }))
secure('project:folder', (_e, pid: string) => { if (store.getProject(pid)) void shell.openPath(store.projectDir(pid)) })
secure('project:export', async (_e, pid: string) => {
  const p = store.getProject(pid)
  if (!p) return { ok: false }
  const r = await dialog.showOpenDialog({ title: 'Export documents to', properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled || !r.filePaths[0]) return { ok: false }
  const folder = join(r.filePaths[0], `${p.id}-documents`)
  return guard(() => ({ path: folder, count: store.exportDocs(pid, folder) }))
})
secure('project:notes', (_e, pid: string, text: string) => guard(() => store.saveNotes(pid, String(text))))
secure('settings:get', () => store.settings())
secure('settings:set', (_e, patch) => store.saveSettings(patch))
secure('workspace:list', () => store.listWorkspaces())
secure('workspace:switch', (_e, id: string) => guard(() => store.switchWorkspace(id)))
secure('workspace:create', (_e, name: string, template?: string) => guard(() => store.createWorkspace(name, template || 'general')))
secure('workspace:update', (_e, patch: { voiceId?: string; projectLimit?: number; memoryLimit?: number; name?: string }) => guard(() => {
  const w = store.workspace()
  const clamp = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d)
  store.saveWorkspace({ ...w, name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 30) : w.name, voiceId: typeof patch.voiceId === 'string' ? patch.voiceId : w.voiceId, projectLimit: clamp(patch.projectLimit, 1, 99, w.projectLimit), memoryLimit: clamp(patch.memoryLimit, 30, 95, w.memoryLimit) })
}))
secure('session:list', (_e, filter) => store.listSessions(filter ?? {}))
secure('session:get', (_e, id: string) => store.getSession(id))
secure('session:seen', (_e, id: string) => chat.markSeen(id))
secure('usage:get', () => store.usage())
secure('file:attach', async (_e, projectId: string | null) => {
  const r = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })
  return r.canceled ? [] : r.filePaths.slice(0, 10).map((f) => store.attach(projectId, f))
})
secure('words:get', () => store.readWords())
secure('words:set', (_e, text: string) => store.saveWords(String(text).slice(0, 5000)))
secure('link:open', (_e, url: string) => { if (/^https?:\/\//i.test(String(url))) void shell.openExternal(String(url)) })
secure('actions:run', (_e, sessionId: string, messageId: string) => {
  try { void chat.runActions(sessionId, messageId).catch(() => undefined); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('actions:dismiss', (_e, sessionId: string, messageId: string) => guard(() => chat.dismissActions(sessionId, messageId)))
secure('session:create', (_e, agentId: string, projectId: string | null, title?: string) => store.createSession(agentId, projectId, title))

secure('chat:send', async (_e, sessionId: string, text: string) => {
  try { await chat.send(sessionId, String(text)); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('session:skill', (_e, id: string, name: string | null) => guard(() => chat.setSkill(String(id), name ? String(name) : null)))
secure('skills:list', (_e, agentId: string) => store.framework().playbooks(String(agentId)).map((p) => ({ name: p.name, summary: p.summary })))
secure('workspace:contents', () => store.workspaceContents())
secure('workspace:delete', async () => {
  if (chat.busy() > 0) return { ok: false, error: 'AGENTS_BUSY' }
  const r = guard(() => store.deleteWorkspace())
  if (r.ok && existsSync(r.value)) await shell.trashItem(r.value).catch(() => undefined)
  return { ok: r.ok, error: r.ok ? undefined : r.error }
})
secure('history:stats', () => stats(store))
secure('history:import', (_e, data: unknown) => guard(() => importHistory(store, data)))
secure('chat:stop', (_e, sessionId: string) => chat.stop(sessionId))
secure('plan:approve', (_e, sessionId: string, messageId: string) => {
  try {
    const project = chat.approvePlan(sessionId, messageId)
    const proposed = store.getSession(sessionId)?.messages.find((m) => m.id === messageId)?.actionsState === 'pending'
    // What the owner asked for wins over the usual first agent. Runs after the screen has the project.
    setImmediate(() => void (proposed ? chat.runActions(sessionId, messageId) : chat.handover(project.id, null)).catch(() => undefined))
    return { ok: true, project }
  } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('plan:reject', (_e, sessionId: string, messageId: string) => {
  try { chat.rejectPlan(sessionId, messageId); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('session:fresh', async (_e, id: string) => {
  try { return { ok: true, session: await chat.freshSession(id) } } catch (e) { return { ok: false, error: (e as Error).message } }
})
secure('agent:add', (_e, name: string, icon: string, role?: string, opts?: { kind?: 'lead' | 'specialist'; parent?: string }) => guard(() => store.addAgent(name, icon, role, opts)))
secure('agent:update', (_e, id: string, patch) => guard(() => store.updateAgent(String(id), patch)))
secure('agent:remove', (_e, id: string) => guard(() => store.removeAgent(String(id))))
secure('framework:get', () => store.frameworkView())
secure('framework:save', (_e, patch) => guard(() => store.saveFramework(patch)))
secure('framework:export', async () => {
  const pack = store.exportFramework()
  const r = await dialog.showSaveDialog({ defaultPath: `${pack.id}-framework.json`, filters: [{ name: 'Simon framework', extensions: ['json'] }] })
  if (r.canceled || !r.filePath) return { ok: false }
  writeFileSync(r.filePath, JSON.stringify(pack, null, 2), 'utf8')
  return { ok: true, path: r.filePath }
})
secure('framework:import', async (_e, name: string) => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Simon framework', extensions: ['json'] }] })
  if (r.canceled || !r.filePaths[0]) return { ok: false }
  return guard(() => { const pack = FrameworkPackSchema.parse(JSON.parse(readFileSync(r.filePaths[0], 'utf8'))); return store.createWorkspace(String(name) || pack.name, pack) })
})
secure('templates:list', () => TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, agents: t.agents.filter((a) => a.kind !== 'master').length })))
secure('dashboard:make', () => store.writeDashboard())
secure('dashboard:open', (_e, path: string) => {
  // The report is a record; a copy is written only to show it in the browser.
  const html = /^reports\/dashboard-[\d-]+\.html$/.test(String(path)) ? store.getDoc('', String(path)) : null
  if (html === null) return
  const file = join(app.getPath('temp'), 'simon-dashboard.html')
  writeFileSync(file, html, 'utf8')
  void shell.openPath(file)
})
secure('files:undo', (_e, sessionId: string, messageId: string, direction: 'undo' | 'redo') => guard(() => chat.undo(String(sessionId), String(messageId), direction === 'redo' ? 'redo' : 'undo')))
secure('project:movePreview', (_e, id: string, to: string) => guard(() => movePreview(store, String(id), String(to))))
secure('project:move', (_e, id: string, to: string, choices: Record<string, string>) => guard(() => chat.move(String(id), String(to), choices ?? {})))
secure('project:convert', (_e, id: string) => guard(() => store.startDelivery(String(id))))
secure('inbox:list', () => chat.inbox())
secure('approval:list', () => chat.approvals())
secure('approval:respond', (_e, id: string, allow: boolean) => chat.respond(id, Boolean(allow)))
secure('limits:get', () => store.getLimits())
secure('chat:running', (_e, sessionId: string) => chat.isRunning(sessionId))

function showWindow(): void {
  const w = BrowserWindow.getAllWindows()[0] ?? createWindow()
  if (w.isMinimized()) w.restore()
  w.show(); w.focus()
}

function quitApp(): void {
  if (chat && chat.busy() > 0) {
    const sure = dialog.showMessageBoxSync({ type: 'warning', buttons: ['Keep working', 'Quit anyway'], defaultId: 0, cancelId: 0, message: `${chat.busy()} agent${chat.busy() === 1 ? ' is' : 's are'} still working.`, detail: 'Quitting stops them.' })
    if (sure === 0) return
  }
  quitting = true
  app.quit()
}

if (!process.env['SIMON_DATA'] && !app.requestSingleInstanceLock()) app.quit()
else app.on('second-instance', showWindow)

app.on('before-quit', () => { quitting = true })

app.whenReady().then(() => {
  app.setAppUserModelId('com.mtm.simon')
  // Only the microphone is allowed, and only for our own pages.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media')
  if (!process.env['SIMON_NO_TRAY']) {
    tray = new Tray(nativeImage.createFromDataURL(TRAY_ICON))
    tray.setToolTip('Simon')
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Simon', click: showWindow }, { type: 'separator' }, { label: 'Quit Simon', click: quitApp }]))
    tray.on('click', showWindow)
  }
  createWindow()
  warmUp(root()).catch(() => undefined) // load the model in the background so the first press is fast
  app.on('activate', showWindow)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (quitting || process.env['SIMON_NO_TRAY'])) app.quit()
})
