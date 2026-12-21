import { useState } from 'react'
import { AGENT_ICONS, Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

export function AddAgentModal({ onClose, onAdd, leads }: { onClose: () => void; onAdd: (name: string, icon: string, role: string, opts: { kind: 'lead' | 'specialist'; parent?: string }) => void; leads: { id: string; name: string }[] }) {
  const [kind, setKind] = useState<'lead' | 'specialist'>('specialist')
  const [parent, setParent] = useState('')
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
        <div style={{ display: 'flex', gap: 8 }}>
          <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as 'lead' | 'specialist')} style={{ flex: 1 }}><option value="specialist">Specialist</option><option value="lead">Lead of a team</option></select>
          {kind === 'specialist' && leads.length > 0 && <select aria-label="Works under" value={parent} onChange={(e) => setParent(e.target.value)} style={{ flex: 1 }}><option value="">No lead</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
        </div>
        <div className={s.grid}>
          {Object.entries(AGENT_ICONS).map(([id, v]) => (
            <button key={id} title={v.label} className={id === icon ? s.on : ''} onClick={() => setIcon(id)}><Icon agent={id} size={22} /></button>
          ))}
        </div>
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!name.trim()} onClick={() => onAdd(name, icon, role, { kind, parent: parent || undefined })}>Add agent</button></div>
      </div>
    </div>
  )
}
