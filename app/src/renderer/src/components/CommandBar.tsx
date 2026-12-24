import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { skillLabel } from '@shared/skills'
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
  skills: { name: string; summary: string }[] // of the agent you are talking to
  skill: string | null
  onSkill: (name: string | null) => void
}

export function CommandBar({ onHover, draft, onDraft, onSend, voice, preview, levels, secondsLeft, canExtend, onExtend, onAttach, error, onVoice, placeholder, running, onStop, skills, skill, onSkill }: Props) {
  const rec = voice === 'recording'
  const busy = voice === 'transcribing'
  const live = rec || busy
  const value = live && preview ? `${draft}${draft ? ' ' : ''}${preview}` : draft
  const wrap = useRef<HTMLDivElement>(null)
  // "/" and part of a name, nothing else yet: show the skills that match.
  const typed = !live ? /^\/([a-z0-9-]*)$/i.exec(draft)?.[1].toLowerCase() : undefined
  const [hidden, setHidden] = useState(false)
  const [at, setAt] = useState(0)
  useEffect(() => { setAt(0); if (typed === undefined) setHidden(false) }, [typed])
  const matches = typed === undefined || hidden ? null : skills.filter((k) => k.name.includes(typed))
  const pick = (name: string): void => { onSkill(name); onDraft(''); box.current?.focus() }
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
      {matches && <div className={s.skillMenu} role="listbox" aria-label="Skills">
        {matches.length === 0 && <p>{skills.length ? 'No skill with that name.' : 'This agent has no skills yet. Add them in its settings.'}</p>}
        {matches.map((k, i) => <button key={k.name} role="option" aria-selected={i === at} className={i === at ? s.skillOn : ''} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(k.name) }}><b>/{k.name}</b><span>{k.summary}</span></button>)}
      </div>}
      <div className={s.bar}>
        {skill && <div className={s.skillTag}>Skill: {skillLabel(skill)}<button aria-label="Remove skill" title="Remove skill" onClick={() => onSkill(null)}>×</button></div>}
        <textarea
          ref={box}
          rows={1}
          value={value}
          readOnly={live}
          className={live ? s.hearing : undefined}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (matches?.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length); return }
            if (matches?.length && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) { e.preventDefault(); pick(matches[Math.min(at, matches.length - 1)].name); return }
            if (matches && e.key === 'Escape') { setHidden(true); return }
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!running) onSend() } }}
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
