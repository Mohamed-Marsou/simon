import { useEffect, useState } from 'react'
import type { ProjectEvent } from '@shared/schema'
import { useAppData } from '../data/AppData'
import { when } from '../lib/text'
import { Markdown } from './Markdown'
import s from './Pages.module.scss'

export type Tab = 'Board' | 'Timeline' | 'Sessions' | 'Notes' | 'Decisions' | 'Files'
export const TABS: Tab[] = ['Board', 'Timeline', 'Sessions', 'Notes', 'Decisions', 'Files']

export function ProjectTab({ tab, projectId, onOpenSession }: { tab: Exclude<Tab, 'Board'>; projectId: string; onOpenSession: (id: string, agentId: string) => void }) {
  const { workspace, sessions } = useAppData()
  const [events, setEvents] = useState<ProjectEvent[]>([])
  const [docs, setDocs] = useState<{ notes: string; files: { name: string; text: string }[] } | null>(null)
  useEffect(() => {
    setDocs(null)
    void window.simon.steps.events(projectId).then((e) => setEvents([...e].reverse()))
    void window.simon.data.docs(projectId).then(setDocs)
  }, [projectId, tab])
  const list = tab === 'Decisions' ? events.filter((e) => e.type === 'plan' || e.type === 'skip' || e.type === 'revise') : events
  if (tab === 'Sessions') {
    const mine = sessions.filter((x) => x.projectId === projectId)
    return <div className={s.page}>{mine.length === 0 && <p className={s.dim}>No sessions for this project yet.</p>}
      {mine.map((x) => <button key={x.id} className={s.row} onClick={() => onOpenSession(x.id, x.agentId)}>
        <b>{x.title}</b><span>{workspace.agents.find((a) => a.id === x.agentId)?.name}</span><small>{when(x.updatedAt)} · {x.messageCount} msgs</small></button>)}</div>
  }
  if (tab === 'Notes') return <div className={s.page}>
    {docs && <textarea key={projectId} className={s.notes} defaultValue={docs.notes} placeholder="Your notes for this project. Saved when you click away." aria-label="Project notes" onBlur={(e) => void window.simon.data.saveNotes(projectId, e.target.value)} />}
  </div>
  if (tab === 'Files') return <div className={s.page}>
    <button className={s.row} onClick={() => void window.simon.data.openFolder(projectId)}><b>Open project folder</b></button>
    <button className={s.row} onClick={() => void window.simon.data.exportDocs(projectId)}><b>Export documents</b></button>
    {docs?.files.length === 0 && <p className={s.dim}>No files yet. They are written when you approve a plan.</p>}
    {docs?.files.map((f) => <details key={f.name}><summary>{f.name}</summary><Markdown text={f.text} /></details>)}
  </div>
  return <div className={s.page}>{list.length === 0 && <p className={s.dim}>Nothing yet.</p>}
    {list.map((e, i) => <div key={i} className={s.row}><b>{e.stepId ? `${e.stepId} · ` : ''}{e.text}</b><span className={s.tag}>{e.type}</span><small>{when(e.ts)}</small></div>)}</div>
}
