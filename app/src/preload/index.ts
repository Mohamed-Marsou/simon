import { contextBridge, ipcRenderer } from 'electron'
import type { ChatEvent, PendingApproval } from '../main/chat'
import type { MovePreview } from '../main/move'
import type { Framework } from '../shared/frameworkSchema'
import type { Stats } from '../shared/history'
import type { Settings, ProjectEvent, StepActionName, Project, Session, SessionSummary, Workspace } from '../shared/schema'

export interface FrameworkView { dir: string; config: Framework; rules: string; goals: string; instructions: Record<string, string>; playbooks: Record<string, { name: string; text: string }[]>; knowledge: { name: string; text: string }[] }
export interface FrameworkPatch { config?: Partial<Framework>; rules?: string; goals?: string; instruction?: { agentId: string; text: string }; playbook?: { agentId: string; name: string; text: string }; deletePlaybook?: { agentId: string; name: string }; knowledge?: { name: string; text: string }; deleteKnowledge?: string }
export interface SttResult { ok: boolean; text?: string; error?: string }

const api = {
  auth: {
    state: (): Promise<{ accounts: { id: string; name: string }[]; unlocked: boolean; user: string | null }> => ipcRenderer.invoke('auth:state'),
    register: (name: string, password: string): Promise<{ ok: boolean; value?: { recoveryKey: string }; error?: string }> => ipcRenderer.invoke('auth:register', name, password),
    login: (id: string, password: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('auth:login', id, password),
    recover: (id: string, recoveryKey: string, password: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('auth:recover', id, recoveryKey, password),
    lock: (): Promise<void> => ipcRenderer.invoke('auth:lock'),
    newRecoveryKey: (password: string): Promise<{ ok: boolean; value?: { recoveryKey: string }; error?: string }> => ipcRenderer.invoke('auth:newRecovery', password),
    changePassword: (oldPassword: string, newPassword: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('auth:password', oldPassword, newPassword),
    onLocked: (cb: () => void): (() => void) => { const h = (): void => cb(); ipcRenderer.on('auth:locked', h); return () => ipcRenderer.removeListener('auth:locked', h) }
  },
  version: (): Promise<string> => ipcRenderer.invoke('app:version'),
  data: {
    load: (): Promise<{ workspace: Workspace; projects: Project[] }> => ipcRenderer.invoke('data:load'),
    docs: (projectId: string): Promise<{ notes: string; files: { name: string; text: string }[] }> => ipcRenderer.invoke('project:docs', projectId),
    saveNotes: (projectId: string, text: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('project:notes', projectId, text),
    openFolder: (projectId: string): Promise<void> => ipcRenderer.invoke('project:folder', projectId),
    exportDocs: (projectId: string): Promise<{ ok: boolean; value?: { path: string; count: number }; error?: string }> => ipcRenderer.invoke('project:export', projectId),
    createProject: (name: string): Promise<Project> => ipcRenderer.invoke('project:create', name)
  },
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch)
  },
  workspaces: {
    list: (): Promise<{ id: string; name: string }[]> => ipcRenderer.invoke('workspace:list'),
    switch: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('workspace:switch', id),
    create: (name: string, template?: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('workspace:create', name, template),
    templates: (): Promise<{ id: string; name: string; description: string; agents: number }[]> => ipcRenderer.invoke('templates:list'),
    importFramework: (name: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('framework:import', name),
    exportFramework: (): Promise<{ ok: boolean; path?: string }> => ipcRenderer.invoke('framework:export'),
    update: (patch: { voiceId?: string; projectLimit?: number; memoryLimit?: number; name?: string }): Promise<{ ok: boolean }> => ipcRenderer.invoke('workspace:update', patch),
    contents: (): Promise<{ projects: number; chats: number }> => ipcRenderer.invoke('workspace:contents'),
    remove: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('workspace:delete')
  },
  agents: {
    add: (name: string, icon: string, role?: string, opts?: { kind?: 'lead' | 'specialist'; parent?: string }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('agent:add', name, icon, role, opts),
    update: (id: string, patch: { name?: string; icon?: string; role?: string; kind?: 'lead' | 'specialist'; parent?: string | null }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('agent:update', id, patch),
    remove: (id: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('agent:remove', id)
  },
  skills: {
    list: (agentId: string): Promise<{ name: string; summary: string }[]> => ipcRenderer.invoke('skills:list', agentId),
    choose: (sessionId: string, name: string | null): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('session:skill', sessionId, name)
  },
  history: {
    stats: (): Promise<Stats> => ipcRenderer.invoke('history:stats'),
    import: (data: unknown): Promise<{ ok: boolean; value?: { projects: number; sessions: number }; error?: string }> => ipcRenderer.invoke('history:import', data)
  },
  steps: {
    action: (projectId: string, stepId: string, action: StepActionName, text?: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('step:action', projectId, stepId, action, text),
    add: (projectId: string, agentId: string, title: string, required: boolean): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('step:add', projectId, agentId, title, required),
    events: (projectId: string): Promise<ProjectEvent[]> => ipcRenderer.invoke('project:events', projectId)
  },
  sessions: {
    list: (filter?: { agentId?: string; projectId?: string | null }): Promise<SessionSummary[]> => ipcRenderer.invoke('session:list', filter),
    get: (id: string): Promise<Session | null> => ipcRenderer.invoke('session:get', id),
    seen: (id: string): Promise<void> => ipcRenderer.invoke('session:seen', id),
    create: (agentId: string, projectId: string | null, title?: string): Promise<Session> => ipcRenderer.invoke('session:create', agentId, projectId, title)
  },
  chat: {
    send: (sessionId: string, text: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('chat:send', sessionId, text),
    stop: (sessionId: string): Promise<void> => ipcRenderer.invoke('chat:stop', sessionId),
    approvePlan: (sessionId: string, messageId: string): Promise<{ ok: boolean; project?: Project; error?: string }> => ipcRenderer.invoke('plan:approve', sessionId, messageId),
    rejectPlan: (sessionId: string, messageId: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('plan:reject', sessionId, messageId),
    fresh: (sessionId: string): Promise<{ ok: boolean; session?: Session; error?: string }> => ipcRenderer.invoke('session:fresh', sessionId),
    inbox: (): Promise<{ kind: 'plan' | 'memory' | 'report'; sessionId: string; agentId: string; title: string; detail: string }[]> => ipcRenderer.invoke('inbox:list'),
    approvals: (): Promise<PendingApproval[]> => ipcRenderer.invoke('approval:list'),
    respond: (id: string, allow: boolean): Promise<void> => ipcRenderer.invoke('approval:respond', id, allow),
    limits: (): Promise<Record<string, { utilization: number; resetsAt?: number }>> => ipcRenderer.invoke('limits:get'),
    running: (sessionId: string): Promise<boolean> => ipcRenderer.invoke('chat:running', sessionId),
    onEvent: (cb: (e: ChatEvent) => void): (() => void) => {
      const h = (_: unknown, e: ChatEvent): void => cb(e)
      ipcRenderer.on('chat:event', h)
      return () => ipcRenderer.removeListener('chat:event', h)
    }
  },
  openLink: (url: string): Promise<void> => ipcRenderer.invoke('link:open', url),
  framework: {
    get: (): Promise<FrameworkView> => ipcRenderer.invoke('framework:get'),
    save: (patch: FrameworkPatch): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('framework:save', patch)
  },
  dashboard: {
    make: (): Promise<{ html: string; path: string }> => ipcRenderer.invoke('dashboard:make'),
    open: (path: string): Promise<void> => ipcRenderer.invoke('dashboard:open', path)
  },
  files: {
    undo: (sessionId: string, messageId: string, direction: 'undo' | 'redo'): Promise<{ ok: boolean; value?: { done: string[]; skipped: string[] }; error?: string }> => ipcRenderer.invoke('files:undo', sessionId, messageId, direction)
  },
  move: {
    preview: (projectId: string, to: string): Promise<{ ok: boolean; value?: MovePreview; error?: string }> => ipcRenderer.invoke('project:movePreview', projectId, to),
    run: (projectId: string, to: string, choices: Record<string, string>): Promise<{ ok: boolean; value?: Project; error?: string }> => ipcRenderer.invoke('project:move', projectId, to, choices)
  },
  convertProject: (id: string): Promise<{ ok: boolean; value?: Project; error?: string }> => ipcRenderer.invoke('project:convert', id),
  usage: (): Promise<Record<string, number>> => ipcRenderer.invoke('usage:get'),
  attach: (projectId: string | null): Promise<string[]> => ipcRenderer.invoke('file:attach', projectId),
  words: {
    get: (): Promise<string> => ipcRenderer.invoke('words:get'),
    set: (text: string): Promise<void> => ipcRenderer.invoke('words:set', text)
  },
  actions: {
    run: (sessionId: string, messageId: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('actions:run', sessionId, messageId),
    dismiss: (sessionId: string, messageId: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('actions:dismiss', sessionId, messageId)
  },
  stt: {
    status: (): Promise<{ installed: boolean }> => ipcRenderer.invoke('stt:status'),
    warmup: (): Promise<SttResult> => ipcRenderer.invoke('stt:warmup'),
    transcribe: (pcm: Float32Array): Promise<SttResult> => ipcRenderer.invoke('stt:transcribe', pcm)
  }
}

contextBridge.exposeInMainWorld('simon', api)
export type SimonApi = typeof api
