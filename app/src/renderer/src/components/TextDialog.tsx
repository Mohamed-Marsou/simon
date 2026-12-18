import { useState } from 'react'
import { Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

export function TextDialog({ title, hint, placeholder, confirm, onSubmit, onClose }: { title: string; hint: string; placeholder: string; confirm: string; onSubmit: (t: string) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const go = () => { if (text.trim()) onSubmit(text.trim()) }
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className={s.top}><div><h3>{title}</h3><small>{hint}</small></div><button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} placeholder={placeholder} aria-label={placeholder} />
        <div className={s.foot}><button onClick={onClose}>Cancel</button><button className={s.primary} disabled={!text.trim()} onClick={go}>{confirm}</button></div>
      </div>
    </div>
  )
}
