import { useEffect, useLayoutEffect, useRef } from 'react'
import { Icon } from './icons/Icon'
import { describeError } from '../lib/text'
import type { DictationState } from '../hooks/useDictation'
import s from './CommandBar.module.scss'

interface Props {
  onHover: (on: boolean) => void
  draft: string
  onDraft: (v: string) => void
  onSend: () => void
  voice: DictationState
  preview: string
  levels: number[]
  secondsLeft: number | null // set only in the last 15 seconds
  canExtend: boolean
  onExtend: () => void
  onAttach: () => void
  error: string | null
  onVoice: () => void
  placeholder: string
  running?: boolean
  onStop?: () => void
}

export function CommandBar({ onHover, draft, onDraft, onSend, voice, preview, levels, secondsLeft, canExtend, onExtend, onAttach, error, onVoice, placeholder, running, onStop }: Props) {
  const rec = voice === 'recording'
  const busy = voice === 'transcribing'
  const live = rec || busy
  const value = live && preview ? `${draft}${draft ? ' ' : ''}${preview}` : draft
  const wrap = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  // The box grows with the text, up to about eight lines, then scrolls.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 190)}px`
    if (live) el.scrollTop = el.scrollHeight
  }, [value, live])
  // The chat leaves room for however tall the composer is.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const o = new ResizeObserver(() => el.parentElement?.style.setProperty('--composer-h', `${el.offsetHeight}px`))
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return (
    <div ref={wrap} className={s.wrap} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      {error && <div className={s.toast} role="alert">{describeError(error)}</div>}
      {secondsLeft !== null && <div className={s.timeWarn} role="status">Recording stops in {secondsLeft}s{canExtend && <button onClick={onExtend}>+1 minute</button>}</div>}
      <div className={s.bar}>
        <textarea
          ref={box}
          rows={1}
          value={value}
          readOnly={live}
          className={live ? s.hearing : undefined}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!running) onSend() } }}
          placeholder={live ? 'Listening…' : placeholder}
          aria-label="Message"
        />
        <div className={s.tools}>
          <button className={s.plain} aria-label="Attach file" title="Attach a file" onClick={onAttach}><Icon name="plus" size={18} /></button>
          <div className={s.wave} aria-hidden>{rec && [...Array<number>(Math.max(0, 160 - levels.length)).fill(0), ...levels].map((l, i) => <i key={i} style={{ height: `${Math.max(2, Math.round(l * 22))}px` }} />)}</div>
          <button className={s.square} aria-label="Voice activation" aria-pressed={rec} disabled={busy}
            title={rec ? 'Stop recording' : 'Voice activation (Ctrl+Space)'} onClick={onVoice}>
            {live ? <span className={`${s.stopDot} ${busy ? s.busy : ''}`} /> : <Icon name="mic" size={17} />}
          </button>
          {running
            ? <button className={`${s.square} ${s.send}`} aria-label="Stop" title="Stop" onClick={onStop}><Icon name="stop" size={16} /></button>
            : <button className={`${s.square} ${s.send}`} aria-label="Send" title="Send (Enter)" onClick={onSend} disabled={!value.trim() && !live}><Icon name="send" size={17} /></button>}
        </div>
      </div>
    </div>
  )
}
