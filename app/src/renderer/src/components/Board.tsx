import type { ColumnView, StepView } from '../lib/board'
import { Icon } from './icons/Icon'
import s from './Board.module.scss'

function StepCard({ st }: { st: StepView }) {
  if (st.view === 'now') return (
    <div className={`${s.step} ${s.now}`}>
      <div className={s.accent}>{st.id} {st.required && '· Required · '}now</div>
      <h4>{st.title}</h4>{st.note && <p>{st.note}</p>}
      <div className={s.actions}><button className={s.primary}>Confirm</button><button>Revise</button><button className={s.ghost}>Skip</button></div>
    </div>
  )
  return (
    <div className={`${s.step} ${st.view === 'locked' ? s.locked : ''}`}>
      <div className={s.row}><code>{st.id}</code><span>{st.title}</span>
        {st.view === 'skipped' && <em className={s.warn}>Skipped</em>}
        {st.view === 'done' && <em className={s.ok}><Icon name="check" size={15} /></em>}
        {st.view === 'locked' && <em className={s.lockIc}><Icon name="lock" size={14} /></em>}</div>
      {st.view === 'skipped' && st.skipReason && <p>Skipped: {st.skipReason}</p>}
      {st.view === 'locked' && st.needs && <p>Needs {st.needs}</p>}
    </div>
  )
}

function Col({ c }: { c: ColumnView }) {
  const ic = <span className={s.ic}><Icon agent={c.agent.icon} size={18} /></span>
  if (c.mode === 'collapsed') return <div className={`${s.col} ${s.collapsed}`}>{ic}<span className={s.vert}>{c.agent.name} · done {c.done}/{c.total}</span></div>
  return (
    <section className={`${s.col} ${c.mode === 'active' ? s.active : ''}`}>
      <header>{ic}<b>{c.agent.name}</b><code>{c.done}/{c.total}</code></header>
      <div className={s.bar}><i style={{ width: `${(c.done / c.total) * 100}%` }} /></div>
      {c.startsAfter && <p className={s.warn}>Starts after {c.startsAfter}</p>}
      {c.steps.map((st) => <StepCard key={st.id} st={st} />)}
    </section>
  )
}

export function Board({ columns }: { columns: ColumnView[] }) {
  return <div className={s.board}>{columns.map((c) => <Col key={c.agent.id} c={c} />)}</div>
}
