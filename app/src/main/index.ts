import { app, BrowserWindow, ipcMain, session } from 'electron'
import { join } from 'node:path'
import { modelInstalled, transcribe, warmUp } from './stt'

// Test hook: feed a wav file to the microphone instead of a real device.
if (process.env['SIMON_FAKE_MIC']) {
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env['SIMON_FAKE_MIC'])
}

const root = (): string => process.env['SIMON_ROOT'] ?? app.getAppPath()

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
  try { return { ok: true, text: await transcribe(root(), pcm) } } catch (e) { return { ok: false, error: (e as Error).message } }
})

app.whenReady().then(() => {
  // Only the microphone is allowed, and only for our own pages.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media')
  createWindow()
  warmUp(root()).catch(() => undefined) // load the model in the background so the first press is fast
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
