import { useState } from 'react'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import { NewWorkspaceModal } from './NewWorkspaceModal'
import s from './LeftNav.module.scss'

export function WorkspaceMenu({ onFramework }: { onFramework: () => void }) {
  const { workspace, refresh } = useAppData()
  const [list, setList] = useState<{ id: string; name: string }[] | null>(null)
  const [creating, setCreating] = useState(false)
  const toggle = async () => setList(list ? null : await window.simon.workspaces.list())
  return (
    <div className={s.wsWrap}>
      <button className={s.wsButton} onClick={toggle} aria-haspopup="menu" aria-expanded={!!list} title="Switch workspace">
        <span className={s.dot} /> {workspace.name} <Icon name="chevronDown" size={14} />
      </button>
      {list && <div className={s.menu} role="menu">
        {list.map((w) => <button key={w.id} role="menuitem" onClick={async () => { await window.simon.workspaces.switch(w.id); setList(null); await refresh() }}>{w.name}{w.id === workspace.id && <Icon name="check" size={14} />}</button>)}
        <button role="menuitem" onClick={() => { setCreating(true); setList(null) }}><Icon name="plus" size={14} /> New workspace</button>
        <button role="menuitem" onClick={() => { setList(null); onFramework() }}><Icon name="settings" size={14} /> Edit framework</button>
      </div>}
      {creating && <NewWorkspaceModal onClose={() => setCreating(false)} onCreated={async () => { setCreating(false); await refresh() }} />}
    </div>
  )
}
