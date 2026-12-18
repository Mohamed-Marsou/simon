import { useState } from 'react'
import { Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

export function NewProjectModal({ onCreate, onClose }: { onCreate: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const go = () => { if (name.trim()) onCreate(name.trim()) }
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="New project">
        <div className={s.top}>
          <div><h3>New project</h3><small>Give it a working name. The master brain refines it when it writes the plan.</small></div>
          <button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} placeholder="Project name" aria-label="Project name" />
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!name.trim()} onClick={go}>Create project</button></div>
      </div>
    </div>
  )
}
