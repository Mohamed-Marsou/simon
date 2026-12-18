import { useAppData } from '../data/AppData'
import { deriveBoard } from '../lib/board'
import { Icon, Ring } from './icons/Icon'
import s from './Pages.module.scss'

export function ProjectsPage({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const { workspace, projects } = useAppData()
  return (
    <div className={s.page}>
      <div className={s.head}><h1>Projects</h1><button onClick={onNew}><Icon name="plus" size={14} /> New project</button></div>
      {projects.length === 0 && <p className={s.dim}>No projects yet.</p>}
      <div className={s.cards}>{projects.map((p) => { const pr = deriveBoard(p, workspace.agents).progress; return (
        <button key={p.id} className={s.card} onClick={() => onOpen(p.id)}>
          <Ring pct={pr.pct} size={38} /><b>{p.name}</b>
          <small>{p.hasPlan ? `${pr.pct}% · ${pr.done} of ${pr.total - pr.skipped} steps · stage ${pr.stage} of ${pr.stages}` : 'No plan yet'}</small>
        </button>) })}</div>
    </div>
  )
}
