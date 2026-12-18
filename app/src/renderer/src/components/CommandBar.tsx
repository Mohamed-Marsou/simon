import { useLayoutEffect, useRef } from 'react'
import { Icon } from './icons/Icon'
import { clock, describeError } from '../lib/text'
import type { DictationState } from '../hooks/useDictation'
import s from './CommandBar.module.scss'

interface Props {
  onHover: (on: boolean) => void
  draft: string
  onDraft: (v: string) => void
  onSend: () => void
  voice: DictationState
  seconds: number
  preview: string
  error: string | null
  onVoice: () => void
  placeholder: string
  running?: boolean
  onStop?: () => void
}

export function CommandBar({ onHover, draft, onDraft, onSend, voice, seconds, preview, error, onVoice, placeholder, running, onStop }: Props) {
  const rec = voice === 'recording'
  const busy = voice === 'transcribing'
  const ph = rec ? 'Listening…' : busy ? 'Finishing…' : placeholder
  const box = useRef<HTMLTextAreaElement>(null)
  // The box grows with the text, up to about eight lines, then scrolls.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 190)}px`
    if (voice !== 'idle') el.scrollTop = el.scrollHeight
  }, [draft, voice])
  return (
    <div className={s.wrap} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      {error && <div className={s.toast} role="alert">{describeError(error)}</div>}
      {(rec || busy) && <div className={s.hearing} aria-live="polite"><b>{clock(seconds)} / 3:00</b><span>{preview || (rec ? 'Speak; your words appear here.' : 'Finishing…')}</span></div>}
      <div className={`${s.bar} ${rec ? s.live : ''}`}>
        <textarea
          ref={box}
          rows={1}
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!running && voice === 'idle') onSend() } }}
          placeholder={ph}
          aria-label="Message"
        />
        <button className={`${s.round} ${s.voice} ${rec ? s.voiceOn : ''} ${busy ? s.busy : ''}`} aria-label="Voice activation" aria-pressed={rec}
          title={rec ? 'Stop and transcribe' : 'Voice activation (Ctrl+Space)'} onClick={onVoice} disabled={busy}>
          <Icon name="voice" size={20} />
        </button>
        {running
          ? <button className={`${s.round} ${s.send}`} aria-label="Stop" title="Stop" onClick={onStop}><Icon name="stop" size={18} /></button>
          : <button className={`${s.round} ${s.send}`} aria-label="Send" title="Send (Enter)" onClick={onSend} disabled={!draft.trim() || voice !== 'idle'}><Icon name="send" size={18} /></button>}
      </div>
    </div>
  )
}
