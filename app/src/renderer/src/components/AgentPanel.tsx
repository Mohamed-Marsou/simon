import { useEffect } from 'react'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import { when } from '../lib/text'
import s from './AgentPanel.module.scss'

export function AgentPanel({ agentId, open, left, onClose, onOpenSession, onNewSession, onSettings }: {
  agentId: string; open: boolean; left: number; onClose: () => void; onSettings: (id: string) => void
  onOpenSession: (sessionId: string) => void; onNewSession: (agentId: string) => void
}) {
  const { workspace, sessions, active } = useAppData()
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const agent = workspace.agents.find((a) => a.id === agentId)
  const master = agentId === 'master'
  const mine = sessions.filter((x) => x.agentId === agentId)
  const tokens = mine.reduce((n, x) => n + x.tokens.input + x.tokens.output, 0)
  const steps = active?.checklists[agentId]
  return (
    <div className={s.clip} style={{ left }}>
      <div className={`${s.scrim} ${open ? s.scrimOn : ''}`} onMouseDown={onClose} />
      <aside className={`${s.panel} ${open ? s.open : ''} ${master ? s.master : ''}`} aria-hidden={!open} aria-label={`${agent?.name ?? ''} panel`}>
        <div className={s.head}>
          <span className={s.tile}>{master ? <Icon name="master" size={26} /> : <Icon agent={agent?.icon} size={24} />}</span>
          <div><h3>{agent?.name}</h3><small>{master ? `${workspace.name} workspace` : agent?.kind === 'lead' ? 'Lead of a team' : steps ? `${steps.filter((x) => x.state === 'done').length}/${steps.length} steps` : 'No steps yet'}</small></div>
          <button className={s.x} style={{ marginLeft: 'auto' }} onClick={() => onSettings(agentId)} aria-label="Agent settings" title="Agent settings"><Icon name="settings" size={17} /></button>
          <button className={s.x} style={{ marginLeft: 0 }} onClick={onClose} aria-label="Close panel"><Icon name="back" size={18} /></button>
        </div>
        <p className={s.role}>{agent?.role}</p>
        <div className={s.stats}>
          <div><small>Sessions</small><b>{mine.length}</b></div>
          <div><small>Steps</small><b>{steps?.length ?? 0}</b></div>
          <div><small>Tokens</small><b>{tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : tokens}</b></div>
        </div>
        <div className={s.sh}><span>SESSIONS</span><button onClick={() => onNewSession(agentId)}><Icon name="plus" size={14} /> New session</button></div>
        <div className={s.list}>
          {mine.length === 0 && <p className={s.role}>No sessions yet. Start one to work with {agent?.name}.</p>}
          {mine.map((x, i) => (
            <button key={x.id} className={s.session} onClick={() => onOpenSession(x.id)}>
              <div className={s.row}><b>{x.title}</b>{i === 0 && <em>Latest</em>}</div>
              <div className={s.row}><small>{when(x.updatedAt)} · {x.messageCount} msgs · {Math.round((x.tokens.input + x.tokens.output) / 100) / 10}k tokens</small><small>Memory {x.memoryPct}%</small></div>
              <div className={s.meter}><i className={x.memoryPct > 60 ? s.hot : ''} style={{ width: `${x.memoryPct}%` }} /></div>
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}
