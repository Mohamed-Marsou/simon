import { app, BrowserWindow, ipcMain, session, shell, dialog } from 'electron'
import { join } from 'node:path'
import { modelInstalled, transcribe, warmUp } from './stt'
import { DataStore } from './store'
import { ChatService } from './chat'
import { ClaudeEngine, MockEngine } from './engine'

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

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0a0a0d',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win.show())

  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

ipcMain.handle('app:version', () => app.getVersion())
ipcMain.handle('stt:status', () => ({ installed: modelInstalled(root()) }))
ipcMain.handle('stt:warmup', async () => {
  try { await warmUp(root()); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('stt:transcribe', async (_e, pcm: Float32Array) => {
  try { return { ok: true, text: await transcribe(root(), pcm, store.wordList()) } } catch (e) { return { ok: false, error: (e as Error).message } }
})

ipcMain.handle('data:load', () => ({ workspace: store.workspace(), projects: store.listProjects() }))
ipcMain.handle('project:create', (_e, name: string) => store.createProject(String(name).slice(0, 80)))
const guard = <T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } => {
  try { return { ok: true, value: fn() } } catch (e) { return { ok: false, error: (e as Error).message } }
}
ipcMain.handle('step:action', (_e, pid: string, sid: string, action, text?: string) => guard(() => chat.stepAction(pid, sid, action, text)))
ipcMain.handle('step:add', (_e, pid: string, agentId: string, title: string, required: boolean) => guard(() => store.addStep(pid, agentId, title, required)))
ipcMain.handle('project:events', (_e, pid: string) => store.events(pid))
ipcMain.handle('project:docs', (_e, pid: string) => ({ notes: store.readNotes(pid), files: store.listDocs(pid).filter((f) => f !== 'notes.md').map((name) => ({ name, text: store.readDoc(pid, name) })) }))
ipcMain.handle('project:folder', (_e, pid: string) => { if (store.getProject(pid)) void shell.openPath(store.projectDir(pid)) })
ipcMain.handle('framework:folder', () => { void shell.openPath(store.framework().dir) })
ipcMain.handle('project:notes', (_e, pid: string, text: string) => guard(() => store.saveNotes(pid, String(text))))
ipcMain.handle('settings:get', () => store.settings())
ipcMain.handle('settings:set', (_e, patch) => store.saveSettings(patch))
ipcMain.handle('workspace:list', () => store.listWorkspaces())
ipcMain.handle('workspace:switch', (_e, id: string) => guard(() => store.switchWorkspace(id)))
ipcMain.handle('workspace:create', (_e, name: string) => guard(() => store.createWorkspace(name)))
ipcMain.handle('workspace:update', (_e, patch: { voiceId?: string; projectLimit?: number; memoryLimit?: number }) => guard(() => {
  const w = store.workspace()
  const clamp = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d)
  store.saveWorkspace({ ...w, voiceId: typeof patch.voiceId === 'string' ? patch.voiceId : w.voiceId, projectLimit: clamp(patch.projectLimit, 1, 99, w.projectLimit), memoryLimit: clamp(patch.memoryLimit, 30, 95, w.memoryLimit) })
}))
ipcMain.handle('session:list', (_e, filter) => store.listSessions(filter ?? {}))
ipcMain.handle('session:get', (_e, id: string) => store.getSession(id))
ipcMain.handle('session:seen', (_e, id: string) => chat.markSeen(id))
ipcMain.handle('usage:get', () => store.usage())
ipcMain.handle('file:attach', async (_e, projectId: string | null) => {
  const r = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })
  return r.canceled ? [] : r.filePaths.slice(0, 10).map((f) => store.attach(projectId, f))
})
ipcMain.handle('words:get', () => store.readWords())
ipcMain.handle('words:set', (_e, text: string) => store.saveWords(String(text).slice(0, 5000)))
ipcMain.handle('link:open', (_e, url: string) => { if (/^https?:\/\//i.test(String(url))) void shell.openExternal(String(url)) })
ipcMain.handle('actions:run', (_e, sessionId: string, messageId: string) => {
  try { void chat.runActions(sessionId, messageId).catch(() => undefined); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('actions:dismiss', (_e, sessionId: string, messageId: string) => guard(() => chat.dismissActions(sessionId, messageId)))
ipcMain.handle('session:create', (_e, agentId: string, projectId: string | null, title?: string) => store.createSession(agentId, projectId, title))

ipcMain.handle('chat:send', async (_e, sessionId: string, text: string) => {
  try { await chat.send(sessionId, String(text)); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('chat:stop', (_e, sessionId: string) => chat.stop(sessionId))
ipcMain.handle('plan:approve', (_e, sessionId: string, messageId: string) => {
  try {
    const project = chat.approvePlan(sessionId, messageId)
    const proposed = store.getSession(sessionId)?.messages.find((m) => m.id === messageId)?.actionsState === 'pending'
    // What the owner asked for wins over the usual first agent. Runs after the screen has the project.
    setImmediate(() => void (proposed ? chat.runActions(sessionId, messageId) : chat.handover(project.id, null)).catch(() => undefined))
    return { ok: true, project }
  } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('plan:reject', (_e, sessionId: string, messageId: string) => {
  try { chat.rejectPlan(sessionId, messageId); return { ok: true } } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('session:fresh', async (_e, id: string) => {
  try { return { ok: true, session: await chat.freshSession(id) } } catch (e) { return { ok: false, error: (e as Error).message } }
})
ipcMain.handle('agent:add', (_e, name: string, icon: string, role?: string) => guard(() => store.addAgent(name, icon, role)))
ipcMain.handle('inbox:list', () => chat.inbox())
ipcMain.handle('approval:list', () => chat.approvals())
ipcMain.handle('approval:respond', (_e, id: string, allow: boolean) => chat.respond(id, Boolean(allow)))
ipcMain.handle('limits:get', () => store.getLimits())
ipcMain.handle('chat:running', (_e, sessionId: string) => chat.isRunning(sessionId))

app.whenReady().then(() => {
  store = new DataStore(dataRoot())
  chat = new ChatService(store, process.env['SIMON_ENGINE'] === 'mock' ? new MockEngine() : new ClaudeEngine(app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe') : undefined), (ev) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('chat:event', ev)
  })
  // Only the microphone is allowed, and only for our own pages.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media')
  createWindow()
  chat.closeStaleMissions()
  warmUp(root()).catch(() => undefined) // load the model in the background so the first press is fast
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
