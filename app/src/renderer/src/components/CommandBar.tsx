import { useState } from 'react'
import { Icon } from './icons/Icon'
import s from './CommandBar.module.scss'

export function CommandBar({ onHover }: { onHover: (on: boolean) => void }) {
  const [text, setText] = useState('')
  const [voiceMode, setVoiceMode] = useState(false)
  return (
    <div className={s.wrap} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div className={`${s.bar} ${voiceMode ? s.live : ''}`}>
        <button className={s.mic} aria-label="Dictate" title="Press to talk"><Icon name="mic" size={20} /></button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={voiceMode ? 'Listening…' : 'Ask, or tell the master brain what to do'} />
        <button className={`${s.round} ${s.voice} ${voiceMode ? s.voiceOn : ''}`} aria-label="Voice mode" title="Voice mode" onClick={() => setVoiceMode(!voiceMode)}><Icon name="voice" size={20} /></button>
        <button className={`${s.round} ${s.send}`} aria-label="Send" title="Send"><Icon name="send" size={18} /></button>
      </div>
    </div>
  )
}
