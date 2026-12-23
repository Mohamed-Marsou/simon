import { useState } from 'react'
import type { Message } from '@shared/schema'
import s from './PlanCard.module.scss'

// What a reply did to files, with a way to take it back.
export function FileChanges({ sessionId, message, onChanged }: { sessionId: string; message: Message; onChanged: () => void }) {
  const [note, setNote] = useState<string | null>(null)
  const undone = message.filesState === 'undone'
  const run = async () => {
    const r = await window.simon.files.undo(sessionId, message.id, undone ? 'redo' : 'undo')
    setNote(!r.ok ? 'Could not do that.' : r.value!.skipped.length ? `Left alone because it changed since: ${r.value!.skipped.join(', ')}` : null)
    onChanged()
  }
  return (
    <div className={s.card} aria-label="Changed files">
      <p className={s.sum}>{undone ? 'Undone' : 'Created or changed'}: <b>{message.files!.join(', ')}</b></p>
      {note && <p className={s.warn}>{note}</p>}
      <div className={s.actions}><button onClick={() => void run()}>{undone ? 'Redo' : 'Undo'}</button></div>
    </div>
  )
}
