import { contextBridge, ipcRenderer } from 'electron'

const api = {
  version: (): Promise<string> => ipcRenderer.invoke('app:version')
}

contextBridge.exposeInMainWorld('simon', api)
export type SimonApi = typeof api
