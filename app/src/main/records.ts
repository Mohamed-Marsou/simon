// Turning database rows into the app's objects and back. Nothing here decides anything.
import { ProjectSchema, SessionSchema, WorkspaceSchema } from '../shared/schema'
import type { Project, ProjectEvent, Session, Step, Workspace } from '../shared/schema'
import type { Db } from './db'

type Row = Record<string, any>
const json = (v: unknown): string | null => (v === undefined || v === null ? null : JSON.stringify(v))
const parse = (v: unknown): any => (typeof v === 'string' ? JSON.parse(v) : undefined)
// SQLite says null where the app says "not set".
const set = (r: Row): Row => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined))

export function writeWorkspace(db: Db, w: Workspace): void {
  db.transaction(() => {
    db.prepare(`insert into workspaces values (?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set
      name = excluded.name, voice_id = excluded.voice_id, accent = excluded.accent, project_limit = excluded.project_limit,
      memory_limit = excluded.memory_limit, framework = excluded.framework`)
      .run(w.id, w.name, w.voiceId, w.accent, w.projectLimit, w.memoryLimit, w.framework)
    db.prepare('delete from agents where ws_id = ?').run(w.id)
    const add = db.prepare('insert into agents values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    w.agents.forEach((a, i) => add.run(w.id, a.id, i, a.name, a.icon, a.prefix, a.role, a.kind, a.parent ?? null))
  })()
}

export function readWorkspace(db: Db, id: string): Workspace | null {
  const w = db.prepare('select * from workspaces where id = ?').get(id) as Row | undefined
  if (!w) return null
  const agents = (db.prepare('select * from agents where ws_id = ? order by position').all(id) as Row[])
    .map((a) => set({ id: a.id, name: a.name, icon: a.icon, prefix: a.prefix, role: a.role, kind: a.kind, parent: a.parent }))
  return WorkspaceSchema.parse({ id: w.id, name: w.name, voiceId: w.voice_id, accent: w.accent, projectLimit: w.project_limit, memoryLimit: w.memory_limit, framework: w.framework, agents })
}

export function writeProject(db: Db, wsId: string, p: Project): void {
  db.transaction(() => {
    db.prepare(`insert into projects values (?, ?, ?, ?, ?, ?, ?, ?) on conflict(ws_id, id) do update set
      name = excluded.name, created_at = excluded.created_at, has_plan = excluded.has_plan, type = excluded.type,
      agent_order = excluded.agent_order, side = excluded.side`)
      .run(wsId, p.id, p.name, p.createdAt, p.hasPlan ? 1 : 0, p.type ?? null, json(p.order), json(p.side))
    db.prepare('delete from steps where ws_id = ? and project_id = ?').run(wsId, p.id)
    const add = db.prepare('insert into steps values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    for (const [agentId, steps] of Object.entries(p.checklists)) {
      steps.forEach((s, i) => add.run(wsId, p.id, agentId, i, s.id, s.title, s.required ? 1 : 0, s.state, s.note ?? null, s.skipReason ?? null, s.doneAt ?? null))
    }
  })()
}

export function readProject(db: Db, wsId: string, id: string): Project | null {
  const p = db.prepare('select * from projects where ws_id = ? and id = ?').get(wsId, id) as Row | undefined
  if (!p) return null
  const checklists: Record<string, Partial<Step>[]> = {}
  for (const s of db.prepare('select * from steps where ws_id = ? and project_id = ? order by rowid').all(wsId, id) as Row[]) {
    (checklists[s.agent_id] ??= []).push(set({ id: s.id, title: s.title, required: Boolean(s.required), state: s.state, note: s.note, skipReason: s.skip_reason, doneAt: s.done_at }))
  }
  return ProjectSchema.parse(set({ id: p.id, name: p.name, createdAt: p.created_at, hasPlan: Boolean(p.has_plan), type: p.type, checklists, order: parse(p.agent_order), side: parse(p.side) }))
}

export function writeEvent(db: Db, wsId: string, projectId: string, e: ProjectEvent): void {
  db.prepare('insert into events (ws_id, project_id, ts, type, step_id, text) values (?, ?, ?, ?, ?, ?)').run(wsId, projectId, e.ts, e.type, e.stepId ?? null, e.text)
}

export function readEvents(db: Db, wsId: string, projectId: string): ProjectEvent[] {
  return (db.prepare('select * from events where ws_id = ? and project_id = ? order by seq').all(wsId, projectId) as Row[])
    .map((e) => set({ ts: e.ts, type: e.type, stepId: e.step_id, text: e.text }) as ProjectEvent)
}

export function writeSession(db: Db, s: Session): void {
  db.transaction(() => {
    db.prepare(`insert into sessions values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set
      ws_id = excluded.ws_id, agent_id = excluded.agent_id, project_id = excluded.project_id, title = excluded.title,
      created_at = excluded.created_at, updated_at = excluded.updated_at, sdk_session_id = excluded.sdk_session_id,
      handoff_note = excluded.handoff_note, tokens_input = excluded.tokens_input, tokens_output = excluded.tokens_output,
      memory_pct = excluded.memory_pct, mission = excluded.mission, skill = excluded.skill`)
      .run(s.id, s.workspaceId, s.agentId, s.projectId, s.title, s.createdAt, s.updatedAt, s.sdkSessionId ?? null, s.handoffNote ?? null, s.tokens.input, s.tokens.output, s.memoryPct, json(s.mission), s.skill ?? null)
    db.prepare('delete from messages where session_id = ?').run(s.id)
    const add = db.prepare('insert into messages values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    s.messages.forEach((m, i) => add.run(s.id, i, m.id, m.role, m.text, m.ts, m.chip ?? null, json(m.plan), m.planState ?? null, json(m.actions), m.actionsState ?? null, json(m.files), m.filesState ?? null, json(m.skills)))
  })()
}

export function sessionFrom(s: Row, messages: Row[]): Session {
  return SessionSchema.parse({
    ...set({ id: s.id, workspaceId: s.ws_id, agentId: s.agent_id, title: s.title, createdAt: s.created_at, updatedAt: s.updated_at, sdkSessionId: s.sdk_session_id, handoffNote: s.handoff_note, memoryPct: s.memory_pct, mission: parse(s.mission), skill: s.skill }),
    projectId: s.project_id, tokens: { input: s.tokens_input, output: s.tokens_output },
    messages: messages.map((m) => set({ id: m.id, role: m.role, text: m.text, ts: m.ts, chip: m.chip, plan: parse(m.plan), planState: m.plan_state, actions: parse(m.actions), actionsState: m.actions_state, files: parse(m.files), filesState: m.files_state, skills: parse(m.skills) }))
  })
}

export function readSession(db: Db, wsId: string, id: string): Session | null {
  const s = db.prepare('select * from sessions where id = ? and ws_id = ?').get(id, wsId) as Row | undefined
  return s ? sessionFrom(s, db.prepare('select * from messages where session_id = ? order by position').all(id) as Row[]) : null
}
