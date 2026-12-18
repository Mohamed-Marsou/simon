import { contextBridge, ipcRenderer } from 'electron'

export interface SttResult { ok: boolean; text?: string; error?: string }

const api = {
  version: (): Promise<string> => ipcRenderer.invoke('app:version'),
  stt: {
    status: (): Promise<{ installed: boolean }> => ipcRenderer.invoke('stt:status'),
    warmup: (): Promise<SttResult> => ipcRenderer.invoke('stt:warmup'),
    transcribe: (pcm: Float32Array): Promise<SttResult> => ipcRenderer.invoke('stt:transcribe', pcm)
  }
}

contextBridge.exposeInMainWorld('simon', api)
export type SimonApi = typeof api
