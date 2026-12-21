import { useEffect, useState } from 'react'
import type { Framework } from '@shared/frameworkSchema'
import type { FrameworkView } from '../../../preload'
import { useAppData } from '../data/AppData'
import { Icon } from './icons/Icon'
import s from './Settings.module.scss'

const lines = (t: string): string[] => t.split('\n').map((x) => x.trim()).filter(Boolean)

// The framework of the current workspace: shared rules, goals, project types, facts files, and the team.
export function FrameworkPage({ onOpenAgent, onBack }: { onOpenAgent: (id: string) => void; onBack: () => void }) {
  const { workspace, refresh } = useAppData()
  const [view, setView] = useState<FrameworkView | null>(null)
  const [name, setName] = useState(workspace.name)
  const [rules, setRules] = useState(''), [goals, setGoals] = useState(''), [interview, setInterview] = useState(''), [sections, setSections] = useState('')
  const [cfg, setCfg] = useState<Framework | null>(null)
  const [facts, setFacts] = useState<{ name: string; text: string }[]>([])
  const [newFact, setNewFact] = useState('')
  const [msg, setMsg] = useState('')

  const load = async (): Promise<void> => {
    const v = await window.simon.framework.get()
    setView(v); setCfg(v.config); setRules(v.rules); setGoals(v.goals); setInterview(v.config.interview.join('\n')); setSections(v.config.reportSections.join('\n')); setFacts(v.knowledge)
  }
  useEffect(() => { setName(workspace.name); void load() }, [workspace.id])
  if (!view || !cfg) return <div className={s.page} />
  const specialists = workspace.agents.filter((a) => a.kind !== 'master')
  const patch = (p: Partial<Framework>): void => { setCfg({ ...cfg, ...p }); setMsg('') }

  const save = async (): Promise<void> => {
    await window.simon.workspaces.update({ name })
    await window.simon.framework.save({ rules, goals, config: { ...cfg, interview: lines(interview), reportSections: lines(sections) } })
    for (const f of facts) await window.simon.framework.save({ knowledge: f })
    await refresh(); await load(); setMsg('Saved.')
  }
  const lead = (id: string): string => workspace.agents.find((a) => a.id === id)?.name ?? id

  return (
    <div className={s.page}>
      <div className={s.top}>
        <button className={s.back} onClick={onBack} aria-label="Back"><Icon name="back" size={18} /></button>
        <div><h1>Framework</h1><small>{workspace.name} · built from the {workspace.framework} framework</small></div>
        <div className={s.saveBar}>{msg && <span role="status">{msg}</span>}<button className={s.primary} onClick={() => void save()}>Save changes</button></div>
      </div>

      <section className={s.card}><h3>The team</h3>
        <p className={s.dim}>Click an agent to edit its instructions, icon, playbooks and files.</p>
        <div className={s.checks}>{workspace.agents.map((a) => <button key={a.id} className={s.inline} style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', gap: 8, alignItems: 'center', padding: '6px 12px', border: '1px solid var(--line-2)', borderRadius: 999 }} onClick={() => onOpenAgent(a.id)}><Icon agent={a.icon} name={a.kind === 'master' ? 'master' : undefined} size={16} />{a.name}{a.kind === 'lead' ? ' (lead)' : ''}</button>)}</div>
      </section>

      <section className={s.card}><h3>Workspace</h3>
        <label>Name<input aria-label="Workspace name" value={name} onChange={(e) => { setName(e.target.value); setMsg('') }} /></label>
        <div className={s.inline}>
          <button onClick={async () => { const r = await window.simon.workspaces.exportFramework(); setMsg(r.ok ? `Saved to ${r.path}` : '') }}>Export this framework</button>
          <button onClick={() => void window.simon.data.openFramework()}>Open framework folder</button>
        </div>
      </section>

      <section className={s.card}><h3>Rules every agent follows</h3>
        <textarea className={s.code} aria-label="Rules" rows={10} value={rules} onChange={(e) => { setRules(e.target.value); setMsg('') }} /></section>

      <section className={s.card}><h3>Goals (only the master brain reads them)</h3>
        <textarea className={s.code} aria-label="Goals" rows={6} value={goals} onChange={(e) => { setGoals(e.target.value); setMsg('') }} /></section>

      <section className={s.card}><h3>Project types</h3>
        <p className={s.dim}>A starting route for the master brain. It can always add or drop agents to fit the job.</p>
        <div className={s.types}>{cfg.projectTypes.map((t, i) => <div key={i}>
          <div className={s.inline}><input aria-label="Project type name" value={t.name} onChange={(e) => patch({ projectTypes: cfg.projectTypes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <button onClick={() => patch({ projectTypes: cfg.projectTypes.filter((_, j) => j !== i) })}>Remove</button></div>
          <div className={s.checks}>{specialists.map((a) => <label key={a.id}><input type="checkbox" checked={t.agents.includes(a.id)} onChange={() => patch({ projectTypes: cfg.projectTypes.map((x, j) => (j === i ? { ...x, agents: x.agents.includes(a.id) ? x.agents.filter((y) => y !== a.id) : [...x.agents, a.id] } : x)) })} />{a.name}</label>)}</div>
        </div>)}</div>
        <button className={s.inline} style={{ all: 'unset', cursor: 'pointer', color: 'var(--accent)' }} onClick={() => patch({ projectTypes: [...cfg.projectTypes, { id: `type-${cfg.projectTypes.length + 1}`, name: 'New project type', agents: [] }] })}>+ Add a project type</button>
      </section>

      <section className={s.card}><h3>Interview and reports</h3>
        <label>What the master brain must learn before it plans (one per line)<textarea className={s.code} aria-label="Interview" rows={6} value={interview} onChange={(e) => { setInterview(e.target.value); setMsg('') }} /></label>
        <label>Sections of every report (one per line)<textarea className={s.code} aria-label="Report sections" rows={5} value={sections} onChange={(e) => { setSections(e.target.value); setMsg('') }} /></label>
      </section>

      <section className={s.card}><h3>Facts files</h3>
        <p className={s.dim}>Short files an agent can be given (offer, ideal client, brand facts). Choose which agent gets which in its settings. Keep each under about 1,500 characters.</p>
        {facts.map((f, i) => <details key={f.name}><summary>{f.name}</summary>
          <textarea className={s.code} aria-label={`Facts ${f.name}`} rows={8} value={f.text} onChange={(e) => { setFacts(facts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x))); setMsg('') }} /></details>)}
        <div className={s.inline}><input aria-label="New facts file" placeholder="New facts file name" value={newFact} onChange={(e) => setNewFact(e.target.value)} />
          <button disabled={!newFact.trim()} onClick={() => { setFacts([...facts, { name: `${newFact.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`, text: `# ${newFact.trim()}\n\n` }]); setNewFact('') }}>Add file</button></div>
      </section>

      <section className={s.card}><h3>Behaviour</h3>
        <div className={s.checks}>
          <label><input type="checkbox" checked={cfg.freeResearch} onChange={(e) => patch({ freeResearch: e.target.checked })} />Agents search the web and save notes without asking</label>
          <label><input type="checkbox" checked={cfg.autoStart} onChange={(e) => patch({ autoStart: e.target.checked })} />The next agent starts by itself after a stage</label>
        </div>
        <label>Agents working at once (most)<input aria-label="Parallel agents" type="number" min={1} max={8} value={cfg.maxParallel} onChange={(e) => patch({ maxParallel: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })} /></label>
        <p className={s.dim}>Leads: {workspace.agents.filter((a) => a.kind === 'lead').map((a) => lead(a.id)).join(', ') || 'none'}.</p>
      </section>
    </div>
  )
}
