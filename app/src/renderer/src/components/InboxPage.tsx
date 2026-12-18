import type { InboxItem } from '../hooks/useInbox'
import s from './Pages.module.scss'

const LABEL = { approval: 'needs OK', plan: 'plan', memory: 'memory', report: 'report', step: 'next step' }

export function InboxPage({ items, onOpen }: { items: InboxItem[]; onOpen: (i: InboxItem) => void }) {
  return (
    <div className={s.page}>
      <div className={s.head}><h1>Inbox</h1></div>
      {items.length === 0 && <p className={s.dim}>Nothing is waiting on you.</p>}
      {items.map((i) => <button key={i.key} className={s.row} onClick={() => onOpen(i)}><b>{i.title}</b><span>{i.detail}</span><small className={s.tag}>{LABEL[i.kind]}</small></button>)}
    </div>
  )
}
