import { useAppData } from '../data/AppData'
import { deriveBoard } from '../lib/board'
import { Icon, Ring, type UiIcon } from './icons/Icon'
import { WorkspaceMenu } from './WorkspaceMenu'
import s from './LeftNav.module.scss'

const nav: [UiIcon, string][] = [['home', 'Home'], ['folder', 'Projects'], ['inbox', 'Inbox'], ['analytics', 'Analytics'], ['plug', 'Connectors']]

export function LeftNav({ open, onToggle, onAddAgent, onAgent, active, onHome, onNewProject, page, onPage, inboxCount }: { open: boolean; onToggle: () => void; onAddAgent: () => void; onAgent: (id: string) => void; active: string | null; onHome: () => void; onNewProject: () => void; page: string; onPage: (p: string) => void; inboxCount: number }) {
  const { workspace, projects, active: project, setActiveId } = useAppData()
  const agents = workspace.agents.filter((a) => a.id !== 'master')
  // Leads first with their team under them, then anyone without a lead.
  const leads = agents.filter((a) => a.kind === 'lead')
  const loose = agents.filter((a) => a.kind !== 'lead' && !leads.some((l) => l.id === a.parent))
  const groups = [...leads.flatMap((l) => [l, ...agents.filter((a) => a.parent === l.id)]), ...loose]
  const row = (a: (typeof agents)[number], rail = false) => rail
    ? <button key={a.id} title={a.name} onClick={() => onAgent(a.id)} className={`${a.id === active ? s.sel : ''} ${a.kind === 'lead' ? s.leadRail : ''}`}><Icon agent={a.icon} /></button>
    : <button key={a.id} onClick={() => onAgent(a.id)} className={`${a.id === active ? s.sel : ''} ${a.kind === 'lead' ? s.lead : a.parent ? s.child : ''}`}><span className={s.tile}><Icon agent={a.icon} size={16} /></span>{a.name}<small>{counts(a.id)}</small></button>
  const counts = (id: string): string => { const st = project?.checklists[id]; return st ? `${st.filter((x) => x.state === 'done').length}/${st.length}` : '' }
  if (!open) return (
    <nav className={`${s.nav} ${s.rail}`}>
      <button className={s.toggle} onClick={onToggle} title="Open sidebar (Ctrl+B)"><Icon name="sidebar" /></button>
      <span className={s.dot} />
      {nav.map(([i, n]) => <button key={n} title={n} onClick={() => (n === 'Home' ? onHome() : onPage(n))} className={n === page ? s.sel : ''}><Icon name={i} /></button>)}
      <i className={s.sep} />
      <button title="Master brain" className={`${s.masterRail} ${active === 'master' ? s.sel : ''}`} onClick={() => onAgent('master')}><Icon name="master" /></button>
      {groups.map((a) => (a.kind === 'lead' ? [<i key={`${a.id}-sep`} className={s.sep} />, row(a, true)] : row(a, true)))}
      <div className={s.grow} />
      <button title="Settings" className={s.settingsRail} onClick={() => onPage('Settings')}><Icon name="settings" /></button>
    </nav>
  )
  return (
    <nav className={s.nav}>
      <div className={s.head}>
        <WorkspaceMenu onFramework={() => onPage('Framework')} />
        <button className={s.toggle} onClick={onToggle} title="Collapse sidebar (Ctrl+B)"><Icon name="sidebar" /></button>
      </div>
      <div className={s.scrollArea}>
      {nav.map(([i, n]) => <button key={n} onClick={() => (n === 'Home' ? onHome() : onPage(n))} className={n === page && !active ? s.sel : ''}><Icon name={i} />{n}{n === 'Projects' && <small>{projects.length || ''}</small>}{n === 'Inbox' && <small>{inboxCount || ''}</small>}</button>)}
      <h5>Projects <button className={s.mini} title="New project" aria-label="New project" onClick={onNewProject}><Icon name="plus" size={14} /></button></h5>
      {projects.length === 0 && <p className={s.none}>No projects yet</p>}
      {projects.map((p) => { const pct = deriveBoard(p, workspace.agents).progress.pct; return <button key={p.id} className={p.id === project?.id && !active ? s.sel : ''} onClick={() => { setActiveId(p.id); onHome() }}><Ring pct={pct} />{p.name}<small>{pct}</small></button> })}
      <h5>Agents <button className={s.mini} title="Add agent" onClick={onAddAgent}><Icon name="plus" size={14} /></button></h5>
      <button className={`${s.master} ${active === 'master' ? s.sel : ''}`} onClick={() => onAgent('master')}><span className={s.tile}><Icon name="master" size={16} /></span>Master brain</button>
      {groups.map((a) => row(a))}
      </div>
      <button className={s.settings} onClick={() => onPage('Settings')}><Icon name="settings" />Settings</button>
    </nav>
  )
}
