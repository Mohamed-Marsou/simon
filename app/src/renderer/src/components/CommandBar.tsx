import { useState } from 'react'
import s from './CommandBar.module.scss'

export function CommandBar() {
  const [mode, setMode] = useState<'voice' | 'text'>('voice')
  const [text, setText] = useState('')
  return (
    <div className={s.bar}>
      <button className={s.mic} aria-label="Press to talk">🎤</button>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask, or tell the master brain what to do" />
      <div className={s.seg}>
        <button className={mode === 'voice' ? s.on : ''} onClick={() => setMode('voice')}>Voice</button>
        <button className={mode === 'text' ? s.on : ''} onClick={() => setMode('text')}>Text</button>
      </div>
      <button className={s.send} aria-label="Send">➤</button>
    </div>
  )
}
