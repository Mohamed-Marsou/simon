import { useState } from 'react'
import type { Message } from '@shared/schema'
import { Icon } from './icons/Icon'
import s from './SessionView.module.scss'

// What the agent did on the way. Closed by default; open it only if you want to see.
export function Steps({ steps, live }: { steps: Message[]; live: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={s.steps}>
      <button className={s.thinking} aria-expanded={open} disabled={!steps.length} onClick={() => setOpen(!open)}>
        {live ? <><span className={s.dots}><i /><i /><i /></span>Thinking</> : `Thinking · ${steps.length} step${steps.length === 1 ? '' : 's'}`}
        {steps.length > 0 && <Icon name={open ? 'chevronDown' : 'chevron'} size={14} />}
      </button>
      {open && <ul>{steps.map((m) => <li key={m.id}>{m.text}</li>)}</ul>}
    </div>
  )
}

// Your long messages fold. Agent answers always show in full.
export function UserText({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 400 || text.split('\n').length > 6
  return (
    <>
      <p className={long && !open ? s.clamp : s.pre}>{text}</p>
      {long && <button className={s.more} onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show more'}</button>}
    </>
  )
}
