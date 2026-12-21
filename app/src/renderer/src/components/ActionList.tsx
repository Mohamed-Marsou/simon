import type { Actions } from '@shared/schema'
import { useAppData } from '../data/AppData'
import s from './PlanCard.module.scss'

// What the master brain is about to do, in plain words.
export function ActionList({ actions }: { actions: Actions }) {
  const { workspace } = useAppData()
  const name = (id: string): string => workspace.agents.find((a) => a.id === id)?.name ?? id
  return (
    <ul className={s.sum} aria-label="What will happen">
      {actions.background.map((b, i) => <li key={i}><b>{name(b.agent)}</b> works in the background: {b.task}</li>)}
      {actions.dashboard && <li><b>Simon</b> builds the dashboard report</li>}
      {actions.open && <li><b>You</b> go to {name(actions.open)} now</li>}
    </ul>
  )
}
