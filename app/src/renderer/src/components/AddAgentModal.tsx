import { useState } from 'react'
import { AGENT_ICONS, Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

export function AddAgentModal({ onClose, onAdd }: { onClose: () => void; onAdd: (name: string, icon: string, role: string) => void }) {
  const [role, setRole] = useState('')
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('compass')
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Add agent">
        <div className={s.top}>
          <span className={s.preview}><Icon agent={icon} size={26} /></span>
          <div><h3>New agent</h3><small>Pick a name and an icon. The icon shows in the sidebar and on the board.</small></div>
          <button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Agent name" />
        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="What this agent does (optional)" aria-label="Agent role" />
        <div className={s.grid}>
          {Object.entries(AGENT_ICONS).map(([id, v]) => (
            <button key={id} title={v.label} className={id === icon ? s.on : ''} onClick={() => setIcon(id)}><Icon agent={id} size={22} /></button>
          ))}
        </div>
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!name.trim()} onClick={() => onAdd(name, icon, role)}>Add agent</button></div>
      </div>
    </div>
  )
}
