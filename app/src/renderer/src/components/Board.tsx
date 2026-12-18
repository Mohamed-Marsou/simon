import type { ColumnView, StepView } from '../lib/board'
import { Icon } from './icons/Icon'
import s from './Board.module.scss'

export type OnStep = (stepId: string, action: 'confirm' | 'skip' | 'revise' | 'reopen') => void

function StepCard({ st, onStep }: { st: StepView; onStep: OnStep }) {
  if (st.view === 'now') return (
    <div className={`${s.step} ${s.now}`}>
      <div className={s.accent}>{st.id} {st.required && '· Required · '}now</div>
      <h4>{st.title}</h4>{st.note && <p>{st.note}</p>}
      <div className={s.actions}><button className={s.primary} onClick={() => onStep(st.id, 'confirm')}>Confirm</button><button onClick={() => onStep(st.id, 'revise')}>Revise</button><button className={s.ghost} onClick={() => onStep(st.id, 'skip')}>Skip</button></div>
    </div>
  )
  return (
    <div className={`${s.step} ${st.view === 'locked' ? s.locked : ''}`}>
      <div className={s.row}><code>{st.id}</code><span>{st.title}</span>
        {st.view === 'skipped' && <em className={s.warn}>Skipped</em>}
        {st.view === 'done' && <em className={s.ok}><Icon name="check" size={15} /></em>}
        {st.view === 'locked' && <em className={s.lockIc}><Icon name="lock" size={14} /></em>}</div>
      {st.view === 'skipped' && st.skipReason && <p>Skipped: {st.skipReason}</p>}
      {(st.view === 'done' || st.view === 'skipped') && <button className={s.reopen} onClick={() => onStep(st.id, 'reopen')}>Reopen</button>}
      {st.view === 'locked' && st.needs && <p>Needs {st.needs}</p>}
    </div>
  )
}

function Col({ c, onStep, hideDone }: { c: ColumnView; onStep: OnStep; hideDone: boolean }) {
  const ic = <span className={s.ic}><Icon agent={c.agent.icon} size={18} /></span>
  if (c.mode === 'collapsed') return <div className={`${s.col} ${s.collapsed}`}>{ic}<span className={s.vert}>{c.agent.name} · done {c.done}/{c.total}</span></div>
  return (
    <section className={`${s.col} ${c.mode === 'active' ? s.active : ''}`}>
      <header>{ic}<b>{c.agent.name}</b><code>{c.done}/{c.total}</code></header>
      <div className={s.bar}><i style={{ width: `${(c.done / c.total) * 100}%` }} /></div>
      {c.startsAfter && <p className={s.warn}>Starts after {c.startsAfter}</p>}
      {c.steps.filter((st) => !hideDone || (st.view !== 'done' && st.view !== 'skipped')).map((st) => <StepCard key={st.id} st={st} onStep={onStep} />)}
    </section>
  )
}

export function Board({ columns, onStep, hideDone }: { columns: ColumnView[]; onStep: OnStep; hideDone: boolean }) {
  return <div className={s.board}>{columns.map((c) => <Col key={c.agent.id} c={c} onStep={onStep} hideDone={hideDone} />)}</div>
}
