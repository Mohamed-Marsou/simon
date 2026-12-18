import { useState } from 'react'
import type { AgentDef } from '@shared/schema'
import { Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

export function AddStepModal({ agents, onAdd, onClose }: { agents: AgentDef[]; onAdd: (agentId: string, title: string, required: boolean) => void; onClose: () => void }) {
  const [agentId, setAgent] = useState(agents[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [required, setRequired] = useState(true)
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Add step">
        <div className={s.top}><div><h3>Add step</h3><small>It goes to the end of that agent&apos;s list.</small></div><button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <select value={agentId} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What has to be done" aria-label="Step title" />
        <label><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required (blocks the next stage)</label>
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!title.trim()} onClick={() => onAdd(agentId, title, required)}>Add step</button></div>
      </div>
    </div>
  )
}
