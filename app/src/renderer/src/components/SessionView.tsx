import { useEffect, useState } from 'react'
import type { Session } from '@shared/schema'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import s from './SessionView.module.scss'

export function SessionView({ sessionId, onBack, version, streaming }: { sessionId: string; onBack: () => void; version: number; streaming: string | null }) {
  const { workspace, projects } = useAppData()
  const [session, setSession] = useState<Session | null>(null)
  useEffect(() => { void window.simon.sessions.get(sessionId).then(setSession) }, [sessionId, version])
  if (!session) return <div className={s.wrap} />
  const agent = workspace.agents.find((a) => a.id === session.agentId)
  const master = session.agentId === 'master'
  const project = projects.find((p) => p.id === session.projectId)
  const tile = master ? <Icon name="master" size={20} /> : <Icon agent={agent?.icon} size={19} />
  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <button className={s.back} onClick={onBack} title="Back to board" aria-label="Back to board"><Icon name="back" size={18} /></button>
        <span className={`${s.tile} ${master ? s.masterTile : ''}`}>{tile}</span>
        <div><h2>{session.title}</h2><small>{agent?.name}{project ? ` · ${project.name}` : ''} · memory {session.memoryPct}%</small></div>
      </div>
      <div className={s.feed}>
        {session.messages.length === 0 && streaming === null && <div className={s.tool}>New session. Say what you want to work on.</div>}
        {session.messages.map((m) => m.role === 'tool'
          ? <div key={m.id} className={s.tool}><Icon name="search" size={14} />{m.text}</div>
          : <div key={m.id} className={`${s.msg} ${m.role === 'user' ? s.user : ''}`}>
              {m.role === 'assistant' && <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={agent?.icon} size={16} />}</span>}
              <div className={s.bubble}>{m.chip && <span className={s.chip}>{m.chip}</span>}<p>{m.text}</p></div>
            </div>)}
        {streaming !== null && <div className={s.msg}>
          <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={agent?.icon} size={16} />}</span>
          <div className={s.bubble} aria-live="polite">{streaming ? <p>{streaming}</p> : <span className={s.dots}><i /><i /><i /></span>}</div>
        </div>}
      </div>
    </div>
  )
}
