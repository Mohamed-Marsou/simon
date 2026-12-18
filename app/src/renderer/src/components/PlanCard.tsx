import { useState } from 'react'
import type { Message } from '@shared/schema'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import { ActionList } from './ActionList'
import s from './PlanCard.module.scss'

export function PlanCard({ sessionId, message, onChanged, onOpenBoard }: { sessionId: string; message: Message; onChanged: () => void; onOpenBoard: () => void }) {
  const { workspace, projects, refresh, setActiveId } = useAppData()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const plan = message.plan
  if (!plan) return null
  const total = Object.values(plan.checklists).reduce((n, x) => n + x.length, 0)
  const crowded = projects.length >= workspace.projectLimit
  const approve = async () => {
    setBusy(true); setErr(null)
    const r = await window.simon.chat.approvePlan(sessionId, message.id)
    if (!r.ok || !r.project) { setErr(r.error ?? 'FAILED'); setBusy(false); return }
    await refresh(); setActiveId(r.project.id); onChanged(); setBusy(false)
  }
  const reject = async () => { await window.simon.chat.rejectPlan(sessionId, message.id); onChanged() }
  return (
    <div className={s.card} aria-label="Plan proposal">
      <div className={s.head}><span className={s.ic}><Icon name="master" size={18} /></span>
        <div><h4>{plan.projectName}</h4><small>{total} steps across {Object.keys(plan.checklists).length} agents</small></div></div>
      {plan.summary && <p className={s.sum}>{plan.summary}</p>}
      {plan.brief && <p className={s.sum}><b>Brief: </b>{plan.brief}</p>}
      <div className={s.cols}>
        {workspace.agents.filter((a) => plan.checklists[a.id]).map((a) => (
          <div key={a.id} className={s.col}><b><Icon agent={a.icon} size={14} /> {a.name}</b>
            <ol>{plan.checklists[a.id].map((st, i) => <li key={i}>{st.title}{!st.required && <em> optional</em>}</li>)}</ol></div>
        ))}
      </div>
      {message.planState === 'pending' && <>
        {message.actions && <ActionList actions={message.actions} />}
        {crowded && <p className={s.warn}>You already have {projects.length} open projects, above your limit of {workspace.projectLimit}. Starting this one will slow the others.</p>}
        {err && <p className={s.warn}>Could not approve: {err}</p>}
        <div className={s.actions}><button className={s.primary} onClick={approve} disabled={busy}>{message.actions ? 'Approve and start' : 'Approve plan'}</button><button onClick={reject} disabled={busy}>Not yet</button></div>
      </>}
      {message.planState === 'approved' && <div className={s.actions}><span className={s.ok}><Icon name="check" size={16} /> Approved. The board is ready.</span><button onClick={onOpenBoard}>Open board</button></div>}
      {message.planState === 'rejected' && <p className={s.dim}>Not approved. Tell the master brain what to change and it will write a new plan.</p>}
    </div>
  )
}
