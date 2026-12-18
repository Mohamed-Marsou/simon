import { useEffect } from 'react'
import { agents, ROLES, sessionsFor } from '../data/sample'
import { Icon } from './icons/Icon'
import s from './AgentPanel.module.scss'

export function AgentPanel({ agent, open, left, onClose, onOpenSession }: {
  agent: string; open: boolean; left: number; onClose: () => void; onOpenSession: (agent: string, id: string, title: string) => void
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const master = agent === 'Master brain'
  const meta = agents.find((a) => a.name === agent)
  const sessions = sessionsFor(agent)
  return (
    <div className={s.clip} style={{ left }}>
      <div className={`${s.scrim} ${open ? s.scrimOn : ''}`} onMouseDown={onClose} />
      <aside className={`${s.panel} ${open ? s.open : ''} ${master ? s.master : ''}`} aria-hidden={!open}>
        <div className={s.head}>
          <span className={s.tile}>{master ? <Icon name="master" size={26} /> : <Icon agent={meta?.icon} size={24} />}</span>
          <div><h3>{agent}</h3><small>{master ? 'Altio workspace' : meta?.count ? `${meta.count} steps` : ''}</small></div>
          <button className={s.x} onClick={onClose} aria-label="Close panel"><Icon name="back" size={18} /></button>
        </div>
        <p className={s.role}>{ROLES[agent]}</p>
        <div className={s.stats}>
          <div><small>Sessions</small><b>{sessions.length}</b></div>
          <div><small>Hours</small><b>{master ? '2.5' : '4.5'}</b></div>
          <div><small>Tokens</small><b>181k</b></div>
        </div>
        <div className={s.sh}><span>SESSIONS</span><button><Icon name="plus" size={14} /> New session</button></div>
        <div className={s.list}>
          {sessions.map((x) => (
            <button key={x.id} className={s.session} onClick={() => onOpenSession(agent, x.id, x.title)}>
              <div className={s.row}><b>{x.title}</b>{x.live && <em>Live</em>}</div>
              <div className={s.row}><small>{x.when} · {x.tokens} tokens</small><small>Memory {x.memory}%</small></div>
              <div className={s.meter}><i className={x.memory > 60 ? s.hot : ''} style={{ width: `${x.memory}%` }} /></div>
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}
