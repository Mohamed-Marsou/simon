import { useState } from 'react'
import { parseSkill, skillLabel, skillSlug, type Skill } from '@shared/skills'
import s from './Settings.module.scss'

export type DraftSkill = Skill & { key: string; open?: boolean }

let n = 0
export const draftSkill = (skill: Skill, open = false): DraftSkill => ({ ...skill, key: `skill-${++n}`, open })

// Each agent's skills: written in the form, pasted, or imported from a .md file.
export function SkillsEditor({ skills, onChange, agentName }: { skills: DraftSkill[]; onChange: (s: DraftSkill[]) => void; agentName: string }) {
  const [name, setName] = useState('')
  const [pasted, setPasted] = useState('')
  const [error, setError] = useState('')
  const add = (skill: Skill): boolean => {
    const slug = skillSlug(skill.name)
    if (!slug) { setError('The skill needs a name.'); return false }
    if (skills.some((x) => skillSlug(x.name) === slug)) { setError(`There is already a skill called ${slug}.`); return false }
    setError('')
    onChange([...skills, draftSkill({ ...skill, name: slug }, true)])
    return true
  }
  const edit = (key: string, patch: Partial<Skill>): void => onChange(skills.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const importFiles = async (files: FileList | null): Promise<void> => {
    const next = [...skills]
    const skipped: string[] = []
    for (const file of Array.from(files ?? [])) {
      if (file.size > 60_000) { skipped.push(`${file.name} (too big)`); continue }
      const skill = parseSkill(await file.text(), file.name.toLowerCase() === 'skill.md' ? '' : file.name.replace(/\.(md|markdown)$/i, ''))
      const slug = skillSlug(skill.name)
      if (!slug || next.some((x) => skillSlug(x.name) === slug)) { skipped.push(`${file.name} (${slug ? 'name already used' : 'no name'})`); continue }
      next.push(draftSkill({ ...skill, name: slug }, true))
    }
    onChange(next)
    setError(skipped.length ? `Not added: ${skipped.join(', ')}` : '')
  }

  return (
    <section className={s.card} aria-label="Skills"><h3>Skills</h3>
      <p className={s.dim}>A skill is a how-to for one kind of task. {agentName} sees each name and “Use when” line, and reads the steps only when a task matches. In a chat, type <code>/</code> to choose one yourself.</p>
      {!skills.length && <p className={s.dim}>No skills yet.</p>}
      {skills.map((k) => <details key={k.key} open={k.open}><summary>{skillLabel(skillSlug(k.name) || 'unnamed')}</summary>
        <label>Name (you type /{skillSlug(k.name)})<input aria-label="Skill name" value={k.name} onChange={(e) => edit(k.key, { name: e.target.value })} /></label>
        <label>Use when<input aria-label="Use when" value={k.use} placeholder="Showing how something will look: mockups, images, layouts" onChange={(e) => edit(k.key, { use: e.target.value })} /></label>
        <label>Not for<input aria-label="Not for" value={k.notFor} placeholder="Writing code, making logos" onChange={(e) => edit(k.key, { notFor: e.target.value })} /></label>
        <label>Steps and rules<textarea className={s.code} aria-label="Steps" rows={8} value={k.steps} onChange={(e) => edit(k.key, { steps: e.target.value })} /></label>
        <button className={s.danger} onClick={() => onChange(skills.filter((x) => x.key !== k.key))}>Remove skill</button>
      </details>)}
      <div className={s.inline}><input aria-label="New skill name" placeholder="New skill name" value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={!name.trim()} onClick={() => { if (add({ name, use: '', notFor: '', steps: '' })) setName('') }}>Add skill</button>
        <label className={s.filePick}>Import .md file<input type="file" accept=".md,.markdown" multiple aria-label="Import skill file" onChange={(e) => { void importFiles(e.target.files); e.target.value = '' }} /></label></div>
      <details><summary>Paste a skill</summary>
        <textarea className={s.code} aria-label="Paste skill" rows={6} value={pasted} placeholder={'---\nname: design\ndescription: What it does, and when to use it.\n---\nThe steps go here.'} onChange={(e) => setPasted(e.target.value)} />
        <div className={s.inline}><button disabled={!pasted.trim()} onClick={() => { if (add(parseSkill(pasted))) setPasted('') }}>Add pasted skill</button></div>
      </details>
      {error && <p className={s.warn} role="alert">{error}</p>}
      <p className={s.dim}>Read a skill from elsewhere before you save it: the agent follows what it says. Only its text is used, not extra files or scripts.</p>
    </section>
  )
}
