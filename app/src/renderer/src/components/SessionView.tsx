import { useEffect, useRef, useState } from 'react'
import type { Message, Session } from '@shared/schema'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import { PlanCard } from './PlanCard'
import { ActionList } from './ActionList'
import { FileChanges } from './FileChanges'
import { Markdown } from './Markdown'
import { Steps, UserText } from './ChatParts'
import { groupMessages } from '../lib/group'
import card from './PlanCard.module.scss'
import { skillLabel } from '@shared/skills'
import s from './SessionView.module.scss'

export function SessionView({ sessionId, onBack, version, streaming, liveSkills, onFresh }: { sessionId: string; onBack: () => void; version: number; streaming: string | null; liveSkills: string[]; onFresh: () => Promise<void> }) {
  const { workspace, projects } = useAppData()
  const [session, setSession] = useState<Session | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => { void window.simon.sessions.get(sessionId).then(setSession) }, [sessionId, version, reload])
  const [writing, setWriting] = useState(false)
  useEffect(() => { if (session?.mission && !session.mission.seen) void window.simon.sessions.seen(session.id) }, [session])
  // Stay at the bottom while a reply arrives, unless you scrolled up to read. Your own message always scrolls down.
  const feed = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useEffect(() => { pinned.current = true }, [sessionId])
  useEffect(() => {
    const el = feed.current
    if (el && (pinned.current || session?.messages.at(-1)?.role === 'user')) el.scrollTop = el.scrollHeight
  }, [session, streaming])
  if (!session || session.id !== sessionId) return <div className={s.wrap} />
  const agent = workspace.agents.find((a) => a.id === session.agentId)
  const master = session.agentId === 'master'
  const project = projects.find((p) => p.id === session.projectId)
  const tile = master ? <Icon name="master" size={20} /> : <Icon agent={agent?.icon} size={19} />
  const avatar = <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={agent?.icon} size={16} />}</span>
  const items = groupMessages(session.messages)
  const working = streaming !== null
  const lastIsSteps = items.at(-1)?.kind === 'steps'
  const act = async (fn: () => Promise<unknown>) => { await fn(); setReload((n) => n + 1) }
  const bubble = (m: Message) => <div key={m.id} className={s.item}>
    <div className={`${s.msg} ${m.role === 'user' ? s.user : ''}`}>
      {m.role === 'assistant' && avatar}
      <div className={s.bubble}>{m.chip && <span className={s.chip}>{m.chip}</span>}{m.skills?.map((k) => <span key={k} className={s.chip}>Skill: {skillLabel(k)}</span>)}{m.text && (m.role === 'assistant' ? <Markdown text={m.text} /> : <UserText text={m.text} />)}</div>
    </div>
    {m.files && <FileChanges sessionId={session.id} message={m} onChanged={() => setReload((n) => n + 1)} />}
    {m.plan && <PlanCard sessionId={session.id} message={m} onChanged={() => setReload((n) => n + 1)} onOpenBoard={onBack} />}
    {m.actions && !m.plan && <div className={card.card} aria-label="Proposed actions"><ActionList actions={m.actions} />
      {m.actionsState === 'pending' ? <div className={card.actions}><button className={card.primary} onClick={() => void act(() => window.simon.actions.run(session.id, m.id))}>Start</button><button onClick={() => void act(() => window.simon.actions.dismiss(session.id, m.id))}>Not now</button></div>
        : <p className={card.dim}>{m.actionsState === 'done' ? 'Started.' : 'Not started.'}</p>}</div>}
  </div>
  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <button className={s.back} onClick={onBack} title="Back to board" aria-label="Back to board"><Icon name="back" size={18} /></button>
        <span className={`${s.tile} ${master ? s.masterTile : ''}`}>{tile}</span>
        <div><h2>{session.title}</h2><small>{agent?.name}{project ? ` · ${project.name}` : ''} · memory {session.memoryPct}%</small></div>
      </div>
      {session.memoryPct >= workspace.memoryLimit && <div className={s.warnBar}>Memory is {session.memoryPct}% full. Save a note and start fresh.
        <button disabled={writing} onClick={async () => { setWriting(true); await onFresh(); setWriting(false) }}>{writing ? 'Writing note…' : 'Start fresh'}</button></div>}
      <div className={s.feed} ref={feed} onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
        {session.messages.length === 0 && !working && <div className={s.tool}>New session. Say what you want to work on.</div>}
        {items.map((it, i) => it.kind === 'steps' ? <Steps key={it.messages[0].id} steps={it.messages} live={working && i === items.length - 1 && !streaming} />
          : it.kind === 'note' ? <div key={it.message.id} className={s.tool}>{it.message.text}</div>
          : bubble(it.message))}
        {working && liveSkills.length > 0 && <div className={s.using} role="status">{liveSkills.map((k) => <span key={k} className={s.chip}>Using skill: {skillLabel(k)}</span>)}</div>}
        {working && (streaming
          ? <div className={s.msg}>{avatar}<div className={s.bubble} aria-live="polite"><Markdown text={streaming.split('```simon-')[0]} />{streaming.includes('```simon-plan') && <span className={s.chip}>Writing the plan…</span>}</div></div>
          : !lastIsSteps && <Steps steps={[]} live />)}
      </div>
    </div>
  )
}
