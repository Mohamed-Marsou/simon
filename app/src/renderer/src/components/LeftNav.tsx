import { projects, agents } from '../data/sample'
import s from './LeftNav.module.scss'

const nav = [['⌂', 'Home', ''], ['▭', 'Projects', '7'], ['✉', 'Inbox', '2'], ['▥', 'Analytics', ''], ['⏻', 'Connectors', '3'], ['⚙', 'Settings', '']]

export function LeftNav({ open }: { open: boolean }) {
  if (!open) return (
    <nav className={`${s.nav} ${s.rail}`}>
      <span className={s.dot} />
      {nav.map(([i, n]) => <button key={n} title={n} className={n === 'Home' ? s.sel : ''}>{i}</button>)}
    </nav>
  )
  return (
    <nav className={s.nav}>
      <div className={s.ws}><span className={s.dot} /> Altio ⌄</div>
      {nav.map(([i, n, c]) => <button key={n} className={n === 'Home' ? s.sel : ''}><span>{i}</span>{n}<small>{c}</small></button>)}
      <h5>Projects</h5>
      {projects.map((p, i) => <button key={p.name} className={i === 0 ? s.sel : ''}><span>◌</span>{p.name}<small>{p.pct}</small></button>)}
      <h5>Agents</h5>
      {agents.map((a) => <button key={a.name} className={a.name === 'Skeptic' ? s.sel : ''}><span>◉</span>{a.name}<small>{a.count}</small></button>)}
    </nav>
  )
}
