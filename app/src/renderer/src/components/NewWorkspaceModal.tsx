import { useEffect, useState } from 'react'
import s from './AddAgentModal.module.scss'
import f from './Settings.module.scss'

// A workspace starts from a framework: pick a bundled one, or import a file.
export function NewWorkspaceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('')
  const [templates, setTemplates] = useState<{ id: string; name: string; description: string; agents: number }[]>([])
  const [pick, setPick] = useState('general')
  const [error, setError] = useState('')
  useEffect(() => { void window.simon.workspaces.templates().then(setTemplates) }, [])
  const create = async (): Promise<void> => {
    const r = await window.simon.workspaces.create(name, pick)
    if (r.ok) onCreated(); else setError('Could not create it.')
  }
  const load = async (): Promise<void> => {
    const r = await window.simon.workspaces.importFramework(name)
    if (r.ok) onCreated(); else if (r.error) setError('That file is not a Simon framework.')
  }
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="New workspace" style={{ width: 560 }}>
        <div className={s.top}><div><h3>New workspace</h3><small>It gets its own agents, projects, colour and voice.</small></div></div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Workspace name" aria-label="Workspace name" />
        <div className={f.templates} role="radiogroup" aria-label="Framework">
          {templates.map((t) => <button key={t.id} role="radio" aria-checked={t.id === pick} className={t.id === pick ? f.on : ''} onClick={() => setPick(t.id)}>
            <b>{t.name}</b><small>{t.description}</small><small>{t.agents} agent{t.agents === 1 ? '' : 's'} besides the master brain</small></button>)}
        </div>
        {error && <p style={{ color: 'var(--bad)', margin: 0 }} role="alert">{error}</p>}
        <div className={s.foot}><button onClick={() => void load()}>Import a framework file</button><span style={{ flex: 1 }} /><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!name.trim()} onClick={() => void create()}>Create workspace</button></div>
      </div>
    </div>
  )
}
