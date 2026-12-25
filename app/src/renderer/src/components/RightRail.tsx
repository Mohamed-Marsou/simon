import { useAppData } from '../data/AppData'
import { deriveBoard } from '../lib/board'
import { Icon } from './icons/Icon'
import { untilReset } from '../lib/text'
import type { Limits } from '../hooks/useChat'
import s from './RightRail.module.scss'

export interface Approval { id: string; agentName: string; title: string; detail: string }

const k = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))

export function RightRail({ expanded, onToggle, approval, onApproval, limits, onOpenSession }: {
  expanded: boolean; onToggle: () => void; approval: Approval | null; onApproval: (id: string, allow: boolean) => void; limits: Limits
  onOpenSession: (id: string, agentId: string) => void
}) {
  const { workspace, projects, sessions } = useAppData()
  const open = projects.length
  const limit = workspace.projectLimit
  const tokens = sessions.reduce((n, x) => n + x.tokens.input + x.tokens.output, 0)
  const perAgent = workspace.agents.map((a) => ({ a, t: sessions.filter((x) => x.agentId === a.id).reduce((n, x) => n + x.tokens.input + x.tokens.output, 0) })).filter((r) => r.t > 0)
  const maxT = Math.max(1, ...perAgent.map((r) => r.t))
  const over = open > limit
  return (
    <aside className={`${s.rail} ${expanded ? s.wide : ''}`}>
      <div className={s.bar}>
        <span>{expanded ? 'Overview' : 'Summary'}</span>
        <button onClick={onToggle} title={expanded ? 'Shrink panel' : 'Expand for more detail'} aria-label="Toggle panel size"><Icon name={expanded ? 'shrink' : 'expand'} size={16} /></button>
      </div>
      <div className={s.scroll}>
        <div className={s.card}><div className={s.h}><span className={s.tag}><Icon name="master" size={15} /> MASTER BRAIN</span><span>{workspace.name}</span></div>
          <div className={s.seg}>{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < Math.min(open, limit) ? s.on : i < open ? s.warnSeg : ''} />)}</div>
          <div className={s.h}><small>{open} open project{open === 1 ? '' : 's'}</small><small>healthy limit {limit}</small></div>
          <p>{over ? `You have ${open} projects open, above your limit of ${limit}. Finish or pause one before adding more.` : open === 0 ? 'Nothing open yet. Tell me what you want to make.' : `Room for ${limit - open} more before you reach your limit of ${limit}.`}</p></div>
        {approval && <div className={`${s.card} ${s.ask}`} role="alertdialog" aria-label="Needs your OK"><div className={s.warnText}>Needs your OK</div><b>{approval.agentName} {approval.title}</b>
          <code>{approval.detail}</code>
          <div className={s.two}><button className={s.primary} onClick={() => onApproval(approval.id, true)}>Allow</button><button onClick={() => onApproval(approval.id, false)}>Deny</button></div></div>}
        {sessions.some((x) => x.mission?.state === 'running') && <div className={s.card} aria-label="Working now"><div className={s.h}><span>WORKING NOW</span></div>
          {sessions.filter((x) => x.mission?.state === 'running').map((x) => <div key={x.id} className={s.working}><b>{workspace.agents.find((a) => a.id === x.agentId)?.name}</b><small>{x.mission!.task}</small>
            <button onClick={() => onOpenSession(x.id, x.agentId)}>Watch</button></div>)}</div>}
        <div className={s.card}><div className={s.h}><span>USAGE</span><span>{k(tokens)} tokens</span></div>
          {(['five_hour', 'seven_day'] as const).map((kind) => { const l = limits[kind]; return l
            ? <div key={kind}><div className={s.h}><b>{kind === 'five_hour' ? '5-hour limit' : 'Weekly limit'}</b><b>{Math.round(l.utilization)}%</b></div><div className={s.meter}><i style={{ width: `${Math.min(100, l.utilization)}%` }} /></div><small>{untilReset(l.resetsAt)}</small></div>
            : null })}
          {!limits.five_hour && !limits.seven_day && <small>Plan limits (5-hour and weekly) appear after the first reply.</small>}</div>
        {expanded && <>
          <div className={s.card}><div className={s.h}><span>TOKENS PER AGENT</span></div>
            {perAgent.length === 0 && <small>No sessions yet.</small>}
            {perAgent.map(({ a, t }) => <div key={a.id} className={s.line}><span>{a.name}</span><div className={s.meter}><i style={{ width: `${(t / maxT) * 100}%` }} /></div><small>{k(t)}</small></div>)}</div>
          <div className={s.card}><div className={s.h}><span>PROJECTS</span><span>{open}</span></div>
            {projects.length === 0 && <small>No projects yet.</small>}
            {projects.map((p) => { const pr = deriveBoard(p, workspace.agents).progress; return <div key={p.id} className={s.line}><span>{p.name}</span><div className={s.meter}><i style={{ width: `${pr.pct}%` }} /></div><small>{pr.pct}%</small></div> })}</div>
        </>}
      </div>
    </aside>
  )
}
