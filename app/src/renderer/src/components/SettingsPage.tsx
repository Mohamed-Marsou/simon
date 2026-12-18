import { useEffect, useState } from 'react'
import type { Settings } from '@shared/schema'
import { VOICES } from '@shared/voices'
import { useAppData } from '../data/AppData'
import { playSound, speak } from '../lib/sound'
import s from './Pages.module.scss'

export function SettingsPage({ settings, onSettings }: { settings: Settings; onSettings: (p: Partial<Settings>) => void }) {
  const { workspace, refresh } = useAppData()
  const [words, setWords] = useState<string | null>(null)
  useEffect(() => { void window.simon.words.get().then(setWords) }, [workspace.id])
  const update = async (patch: { voiceId?: string; projectLimit?: number; memoryLimit?: number }) => { await window.simon.workspaces.update(patch); await refresh() }
  return (
    <div className={s.page}>
      <div className={s.head}><h1>Settings</h1></div>
      <section className={s.set}><h3>Voice for {workspace.name}</h3>
        {VOICES.map((v) => <label key={v.id}><input type="radio" name="voice" checked={workspace.voiceId === v.id} onChange={() => void update({ voiceId: v.id })} />
          <b>{v.name}</b><span>{v.description}</span><button type="button" onClick={() => speak(`Hello, this is ${v.name}.`, v.id)}>Preview</button></label>)}
        <label><input type="checkbox" checked={settings.speakReplies} onChange={(e) => onSettings({ speakReplies: e.target.checked })} />Read replies aloud</label>
      </section>
      <section className={s.set}><h3>Names dictation should get right</h3>
        <p className={s.dim}>One per line, such as client names. Words that sound close are corrected to these.</p>
        {words !== null && <textarea aria-label="My words" rows={4} defaultValue={words} onBlur={(e) => void window.simon.words.set(e.target.value)} />}
      </section>
      <section className={s.set}><h3>Sounds</h3>
        <label>Sound pack<select aria-label="Sound pack" value={settings.soundPack} onChange={(e) => { const soundPack = e.target.value as Settings['soundPack']; onSettings({ soundPack }); playSound(soundPack, 'done') }}>
          <option value="off">Off</option><option value="soft">Soft</option><option value="chime">Chime</option></select></label>
      </section>
      <section className={s.set}><h3>Appearance</h3>
        <label>Theme<select aria-label="Theme" value={settings.theme} onChange={(e) => onSettings({ theme: e.target.value as Settings['theme'] })}><option value="dark">Dark</option><option value="light">Light</option></select></label>
      </section>
      <section className={s.set}><h3>Limits</h3>
        <label>Healthy number of open projects<input type="number" min={1} max={99} aria-label="Project limit" defaultValue={workspace.projectLimit} key={`p${workspace.id}${workspace.projectLimit}`} onBlur={(e) => void update({ projectLimit: Number(e.target.value) })} /></label>
        <label>Offer a fresh session at memory %<input type="number" min={30} max={95} aria-label="Memory limit" defaultValue={workspace.memoryLimit} key={`m${workspace.id}${workspace.memoryLimit}`} onBlur={(e) => void update({ memoryLimit: Number(e.target.value) })} /></label>
      </section>
      <section className={s.set}><h3>Framework for {workspace.name}</h3>
        <p className={s.dim}>Agent instructions, rules, goals, project types and reading lists are plain files you can edit.</p>
        <button type="button" onClick={() => void window.simon.data.openFramework()}>Open framework folder</button>
      </section>
      <p className={s.dim}>Data is plain files on this computer. Voice dictation is English and runs offline.</p>
    </div>
  )
}
