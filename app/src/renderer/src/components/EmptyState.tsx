import { Icon } from './icons/Icon'
import s from './EmptyState.module.scss'

export function EmptyState({ kind, onNew }: { kind: 'no-project' | 'no-plan'; onNew: () => void }) {
  return (
    <div className={s.wrap}>
      <span className={s.tile}><Icon name="master" size={30} /></span>
      {kind === 'no-project' ? <>
        <h2>No projects yet</h2>
        <p>Tell the master brain what you want to make. It will ask a few questions and write a plan with a checklist for each agent.</p>
        <button className={s.primary} onClick={onNew}><Icon name="plus" size={16} stroke={2.4} />New project</button>
      </> : <>
        <h2>No plan yet</h2>
        <p>Open the master brain and tell it what this project is. When the plan is approved, the board fills with each agent&apos;s steps.</p>
      </>}
    </div>
  )
}
