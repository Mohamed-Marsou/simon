import { columns, type Column, type Step } from '../data/sample'
import s from './Board.module.scss'

function StepCard({ st }: { st: Step }) {
  if (st.state === 'now') return (
    <div className={`${s.step} ${s.now}`}>
      <div className={s.accent}>{st.id} {st.required && '· Required · '}now</div>
      <h4>{st.title}</h4><p>{st.note}</p>
      <div className={s.actions}><button className={s.primary}>Confirm</button><button>Revise</button><button className={s.ghost}>Skip</button></div>
    </div>
  )
  return (
    <div className={`${s.step} ${st.state === 'locked' ? s.locked : ''}`}>
      <div className={s.row}><code>{st.id}</code><span>{st.title}</span>
        {st.state === 'skipped' && <em className={s.warn}>Skipped</em>}{st.state === 'done' && <em className={s.ok}>✓</em>}{st.state === 'locked' && <em>🔒</em>}</div>
      {st.note && <p>{st.note}</p>}
    </div>
  )
}

function Col({ c }: { c: Column }) {
  if (c.mode === 'collapsed') return <div className={`${s.col} ${s.collapsed}`}><span>{c.agent} · done {c.done}/{c.total}</span></div>
  return (
    <section className={`${s.col} ${c.mode === 'active' ? s.active : ''}`}>
      <header><b>{c.agent}</b><code>{c.done}/{c.total}</code></header>
      <div className={s.bar}><i style={{ width: `${(c.done / c.total) * 100}%` }} /></div>
      {c.memory && <p className={s.meta}>{c.memory}</p>}
      {c.startsAfter && <p className={s.warn}>Starts after {c.startsAfter}</p>}
      {c.steps.map((st) => <StepCard key={st.id} st={st} />)}
    </section>
  )
}

export function Board() {
  return <div className={s.board}>{columns.map((c) => <Col key={c.agent} c={c} />)}</div>
}
