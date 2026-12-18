import { useState } from 'react'
import { Icon } from './icons/Icon'
import s from './CommandBar.module.scss'

export function CommandBar({ onHover, voiceMode, onVoice, placeholder }: { onHover: (on: boolean) => void; voiceMode: boolean; onVoice: () => void; placeholder: string }) {
  const [text, setText] = useState('')
  return (
    <div className={s.wrap} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div className={`${s.bar} ${voiceMode ? s.live : ''}`}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={voiceMode ? 'Listening…' : placeholder} />
        <button className={`${s.round} ${s.voice} ${voiceMode ? s.voiceOn : ''}`} aria-label="Talk" title="Talk" onClick={onVoice}><Icon name="voice" size={20} /></button>
        <button className={`${s.round} ${s.send}`} aria-label="Send" title="Send"><Icon name="send" size={18} /></button>
      </div>
    </div>
  )
}
