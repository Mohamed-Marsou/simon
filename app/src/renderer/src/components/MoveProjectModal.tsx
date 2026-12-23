import { useEffect, useState } from 'react'
import type { Project } from '@shared/schema'
import type { MovePreview } from '../../../main/move'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

const reason = (code?: string): string => {
  if (code === 'PROJECT_BUSY') return 'An agent is still working on this project. Stop it or wait.'
  if (code === 'FOLDER_IN_USE') return 'The project folder is open somewhere. Close it and try again.'
  return 'Could not move the project.'
}

export function MoveProjectModal({ project, onMoved, onClose }: { project: Project; onMoved: (workspaceName: string) => void; onClose: () => void }) {
  const { workspace } = useAppData()
  const [others, setOthers] = useState<{ id: string; name: string }[] | null>(null)
  const [to, setTo] = useState('')
  const [preview, setPreview] = useState<MovePreview | null>(null)
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void window.simon.workspaces.list().then((l) => { const rest = l.filter((w) => w.id !== workspace.id); setOthers(rest); setTo(rest[0]?.id ?? '') }) }, [workspace.id])
  useEffect(() => {
    setPreview(null); setError(null)
    if (!to) return
    void window.simon.move.preview(project.id, to).then((r) => {
      if (!r.ok || !r.value) { setError(reason(r.error)); return }
      setPreview(r.value)
      setChoices(Object.fromEntries(r.value.agents.map((a) => [a.id, a.match ?? 'new'])))
    })
  }, [project.id, to])
  const name = others?.find((w) => w.id === to)?.name ?? ''
  const move = async () => {
    setBusy(true)
    const r = await window.simon.move.run(project.id, to, choices)
    if (r.ok) onMoved(name)
    else { setError(reason(r.error)); setBusy(false) }
  }
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Move project">
        <div className={s.top}><div><h3>Move {project.name}</h3><small>Steps, chats, notes and files go with it.</small></div><button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        {others?.length === 0 && <p className={s.warn}>You have only one workspace. Create a second one first.</p>}
        {to && <label>To<select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Destination workspace">{others!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
        {preview?.agents.map((a) => <label key={a.id}>{a.name}&apos;s work goes to
          <select value={choices[a.id] ?? 'new'} onChange={(e) => setChoices({ ...choices, [a.id]: e.target.value })} aria-label={`${a.name} goes to`}>
            {!preview.targets.some((t) => t.id === a.id) && <option value="new">{a.name} (add to {name})</option>}
            {preview.targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>)}
        {error && <p className={s.warn} role="alert">{error}</p>}
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!preview || busy} onClick={() => void move()}>Move project</button></div>
      </div>
    </div>
  )
}
