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
  error: string | null
  onVoice: () => void
  placeholder: string
  running?: boolean
  onStop?: () => void
}

export function CommandBar({ onHover, draft, onDraft, onSend, voice, seconds, error, onVoice, placeholder, running, onStop }: Props) {
  const rec = voice === 'recording'
  const busy = voice === 'transcribing'
  const ph = rec ? `Listening… ${clock(seconds)}  ·  press the voice button again to stop` : busy ? 'Transcribing…' : placeholder
  return (
    <div className={s.wrap} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      {error && <div className={s.toast} role="alert">{describeError(error)}</div>}
      <div className={`${s.bar} ${rec ? s.live : ''}`}>
        <input
          value={draft}
          disabled={busy}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !running) { e.preventDefault(); onSend() } }}
          placeholder={ph}
          aria-label="Message"
        />
        <button className={`${s.round} ${s.voice} ${rec ? s.voiceOn : ''} ${busy ? s.busy : ''}`} aria-label="Voice activation" aria-pressed={rec}
          title={rec ? 'Stop and transcribe' : 'Voice activation (Ctrl+Space)'} onClick={onVoice} disabled={busy}>
          <Icon name="voice" size={20} />
        </button>
        {running
          ? <button className={`${s.round} ${s.send}`} aria-label="Stop" title="Stop" onClick={onStop}><Icon name="stop" size={18} /></button>
          : <button className={`${s.round} ${s.send}`} aria-label="Send" title="Send (Enter)" onClick={onSend} disabled={!draft.trim()}><Icon name="send" size={18} /></button>}
      </div>
    </div>
  )
}
