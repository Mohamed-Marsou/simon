import { useEffect, useState } from 'react'
import type { Session } from '@shared/schema'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import { PlanCard } from './PlanCard'
import { ActionList } from './ActionList'
import { Markdown } from './Markdown'
import card from './PlanCard.module.scss'
import s from './SessionView.module.scss'

export function SessionView({ sessionId, onBack, version, streaming, onFresh }: { sessionId: string; onBack: () => void; version: number; streaming: string | null; onFresh: () => Promise<void> }) {
  const { workspace, projects } = useAppData()
  const [session, setSession] = useState<Session | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => { void window.simon.sessions.get(sessionId).then(setSession) }, [sessionId, version, reload])
  const [writing, setWriting] = useState(false)
  useEffect(() => { if (session?.mission && !session.mission.seen) void window.simon.sessions.seen(session.id) }, [session])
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
      {session.memoryPct >= workspace.memoryLimit && <div className={s.warnBar}>Memory is {session.memoryPct}% full. Save a note and start fresh.
        <button disabled={writing} onClick={async () => { setWriting(true); await onFresh(); setWriting(false) }}>{writing ? 'Writing note…' : 'Start fresh'}</button></div>}
      <div className={s.feed}>
        {session.messages.length === 0 && streaming === null && <div className={s.tool}>New session. Say what you want to work on.</div>}
        {session.messages.map((m) => <div key={m.id} className={s.item}>{m.role === 'tool'
          ? <div className={s.tool}><Icon name="search" size={14} />{m.text}</div>
          : <div className={`${s.msg} ${m.role === 'user' ? s.user : ''}`}>
              {m.role === 'assistant' && <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={agent?.icon} size={16} />}</span>}
              <div className={s.bubble}>{m.chip && <span className={s.chip}>{m.chip}</span>}{m.text && (m.role === 'assistant' ? <Markdown text={m.text} /> : <p>{m.text}</p>)}</div>
            </div>}{m.plan && <PlanCard sessionId={session.id} message={m} onChanged={() => setReload((n) => n + 1)} onOpenBoard={onBack} />}
          {m.actions && !m.plan && <div className={card.card} aria-label="Proposed actions"><ActionList actions={m.actions} />
            {m.actionsState === 'pending' ? <div className={card.actions}><button className={card.primary} onClick={async () => { await window.simon.actions.run(session.id, m.id); setReload((n) => n + 1) }}>Start</button><button onClick={async () => { await window.simon.actions.dismiss(session.id, m.id); setReload((n) => n + 1) }}>Not now</button></div>
              : <p className={card.dim}>{m.actionsState === 'done' ? 'Started.' : 'Not started.'}</p>}</div>}</div>)}
        {streaming !== null && <div className={s.msg}>
          <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={agent?.icon} size={16} />}</span>
          <div className={s.bubble} aria-live="polite">{streaming ? <><Markdown text={streaming.split('```simon-')[0]} />{streaming.includes('```simon-plan') && <span className={s.chip}>Writing the plan…</span>}</> : <span className={s.dots}><i /><i /><i /></span>}</div>
        </div>}
      </div>
    </div>
  )
}
