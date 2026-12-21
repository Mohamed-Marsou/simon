import { useEffect, useMemo, useState } from 'react'
import type { AgentDef } from '@shared/schema'
import type { FrameworkView } from '../../../preload'
import { useAppData } from '../data/AppData'
import { AGENT_ICONS, Icon } from './icons/Icon'
import s from './Settings.module.scss'

const MODELS: [string, string][] = [['', 'Default model'], ['claude-haiku-5-5', 'Haiku 5.5 (lightest, uses least of your limit)'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-fable-5-2', 'Fable 5.2']]
const TOOLS: [string, string][] = [['WebSearch', 'Search the web'], ['WebFetch', 'Read web pages'], ['Write', 'Save files in the project'], ['Edit', 'Edit files in the project']]
const DEFAULT_TOOLS = TOOLS.map(([t]) => t)

interface Draft { name: string; role: string; icon: string; kind: 'lead' | 'specialist'; parent: string; instructions: string; model: string; tools: string[]; reads: string[]; knowledge: string[]; playbooks: { name: string; text: string; isNew?: boolean }[] }

// Everything about one agent in one place: who it is, what it is told, what it reads, where it saves.
export function AgentSettings({ agentId, onBack, onRemoved }: { agentId: string; onBack: () => void; onRemoved: () => void }) {
  const { workspace, refresh } = useAppData()
  const agent = workspace.agents.find((a) => a.id === agentId)
  const [view, setView] = useState<FrameworkView | null>(null)
  const [d, setD] = useState<Draft | null>(null)
  const [msg, setMsg] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [newBook, setNewBook] = useState('')

  useEffect(() => {
    void window.simon.framework.get().then((v) => {
      setView(v)
      const c = v.config, a = workspace.agents.find((x) => x.id === agentId)
      if (!a) return
      setD({ name: a.name, role: a.role, icon: a.icon, kind: a.kind === 'lead' ? 'lead' : 'specialist', parent: a.parent ?? '', instructions: v.instructions[agentId] ?? '', model: c.models[agentId] ?? '', tools: c.tools[agentId] ?? DEFAULT_TOOLS, reads: c.reads[agentId] ?? [], knowledge: c.knowledge[agentId] ?? [], playbooks: (v.playbooks[agentId] ?? []).map((p) => ({ ...p })) })
    })
  }, [agentId, workspace.id])

  const master = agent?.kind === 'master'
  const others = useMemo(() => workspace.agents.filter((a) => a.id !== agentId && a.kind !== 'master'), [workspace.agents, agentId])
  const leads = workspace.agents.filter((a) => a.kind === 'lead' && a.id !== agentId)
  if (!agent || !d || !view) return <div className={s.page} />
  const set = (p: Partial<Draft>): void => { setD({ ...d, ...p }); setMsg('') }
  const toggle = (list: string[], v: string): string[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const save = async (): Promise<void> => {
    const c = view.config
    const r = await window.simon.agents.update(agentId, { name: d.name, role: d.role, icon: d.icon, ...(master ? {} : { kind: d.kind, parent: d.kind === 'lead' ? null : d.parent || null }) })
    if (!r.ok) { setMsg(r.error === 'NAME_REQUIRED' ? 'Give the agent a name.' : 'Could not save the agent.'); return }
    const rec = <T,>(cur: Record<string, T>, value: T, empty: boolean): Record<string, T> => { const n = { ...cur }; if (empty) delete n[agentId]; else n[agentId] = value; return n }
    await window.simon.framework.save({ instruction: { agentId, text: d.instructions }, config: {
      models: rec(c.models, d.model, !d.model), tools: rec(c.tools, d.tools, d.tools.length === DEFAULT_TOOLS.length && DEFAULT_TOOLS.every((t) => d.tools.includes(t))),
      reads: { ...c.reads, [agentId]: d.reads }, knowledge: { ...c.knowledge, [agentId]: d.knowledge } } })
    const had = new Set((view.playbooks[agentId] ?? []).map((p) => p.name)), keep = new Set<string>()
    for (const p of d.playbooks) { keep.add(p.name); await window.simon.framework.save({ playbook: { agentId, name: p.name, text: p.text } }) }
    for (const name of had) if (!keep.has(name)) await window.simon.framework.save({ deletePlaybook: { agentId, name } })
    await refresh(); setView(await window.simon.framework.get()); setMsg('Saved.')
  }

  const remove = async (): Promise<void> => {
    const r = await window.simon.agents.remove(agentId)
    if (r.ok) { await refresh(); onRemoved() } else setMsg(r.error === 'AGENT_IN_USE' ? 'This agent has steps in a project. Skip or finish them first.' : 'This agent cannot be removed.')
    setConfirm(false)
  }
  const a: AgentDef = agent
  const where = `${view.dir}\\agents\\${agentId}.md`

  return (
    <div className={s.page}>
      <div className={s.top}>
        <button className={s.back} onClick={onBack} aria-label="Back"><Icon name="back" size={18} /></button>
        <span className={s.big}><Icon agent={d.icon} name={master ? 'master' : undefined} size={26} /></span>
        <div><h1>{d.name || 'Agent'} settings</h1><small>{master ? 'Master brain' : a.kind === 'lead' ? 'Lead' : 'Specialist'} · step prefix {a.prefix}</small></div>
        <div className={s.saveBar}>{msg && <span role="status">{msg}</span>}<button className={s.primary} onClick={() => void save()}>Save changes</button></div>
      </div>

      <section className={s.card}><h3>Who it is</h3>
        <label>Name<input aria-label="Agent name" value={d.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>One line about its job (shown in the agent panel)<input aria-label="Agent role" value={d.role} onChange={(e) => set({ role: e.target.value })} /></label>
        <div className={s.icons} role="group" aria-label="Icon">{Object.entries(AGENT_ICONS).map(([id, v]) => <button key={id} type="button" title={v.label} className={id === d.icon ? s.on : ''} onClick={() => set({ icon: id })}><Icon agent={id} size={20} /></button>)}</div>
        {!master && <div className={s.two}>
          <label>Role in the team<select aria-label="Kind" value={d.kind} onChange={(e) => set({ kind: e.target.value as 'lead' | 'specialist' })}><option value="specialist">Specialist: does the work</option><option value="lead">Lead: coordinates a team</option></select></label>
          {d.kind === 'specialist' && <label>Works under<select aria-label="Lead" value={d.parent} onChange={(e) => set({ parent: e.target.value })}><option value="">No lead</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
        </div>}
      </section>

      <section className={s.card}><h3>Instructions (the pre-prompt)</h3>
        <p className={s.dim}>This text is put in front of everything you say to {d.name || 'this agent'}. Be specific about the job, how it judges, what it must never do, and what it leaves behind.</p>
        <textarea className={s.code} aria-label="Instructions" rows={14} value={d.instructions} onChange={(e) => set({ instructions: e.target.value })} />
      </section>

      {!master && <section className={s.card}><h3>Playbooks</h3>
        <p className={s.dim}>Short how-to files for one kind of task. The agent sees only their names and opens the one it needs, so they cost nothing until used.</p>
        {d.playbooks.map((p, i) => <details key={p.name} open={p.isNew}><summary>{p.name}</summary>
          <textarea className={s.code} aria-label={`Playbook ${p.name}`} rows={8} value={p.text} onChange={(e) => set({ playbooks: d.playbooks.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
          <button className={s.danger} onClick={() => set({ playbooks: d.playbooks.filter((_, j) => j !== i) })}>Remove playbook</button></details>)}
        <div className={s.inline}><input aria-label="New playbook name" placeholder="New playbook name" value={newBook} onChange={(e) => setNewBook(e.target.value)} />
          <button disabled={!newBook.trim()} onClick={() => { set({ playbooks: [...d.playbooks, { name: newBook.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'), text: `# ${newBook.trim()}\n\n`, isNew: true }] }); setNewBook('') }}>Add playbook</button></div>
      </section>}

      {!master && <section className={s.card}><h3>What it reads</h3>
        <p className={s.dim}>The short summaries of these agents are given to it at the start. Everything else it opens only when a step needs it.</p>
        <div className={s.checks}>{others.map((o) => <label key={o.id}><input type="checkbox" checked={d.reads.includes(o.id)} onChange={() => set({ reads: toggle(d.reads, o.id) })} />{o.name}</label>)}</div>
        {view.knowledge.length > 0 && <><p className={s.dim}>Facts files pasted into its instructions (keep them short):</p>
          <div className={s.checks}>{view.knowledge.map((k) => <label key={k.name}><input type="checkbox" checked={d.knowledge.includes(k.name)} onChange={() => set({ knowledge: toggle(d.knowledge, k.name) })} />{k.name}</label>)}</div></>}
      </section>}

      <section className={s.card}><h3>Model and tools</h3>
        <label>Model<select aria-label="Model" value={MODELS.some(([v]) => v === d.model) ? d.model : '__other'} onChange={(e) => set({ model: e.target.value === '__other' ? 'custom-model-id' : e.target.value })}>{MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="__other">Other (type the id)</option></select></label>
        {!MODELS.some(([v]) => v === d.model) && <input aria-label="Model id" value={d.model} onChange={(e) => set({ model: e.target.value })} />}
        {!master && <><p className={s.dim}>It can always read files inside Simon. It asks you before anything else unless free research is on.</p>
          <div className={s.checks}>{TOOLS.map(([t, l]) => <label key={t}><input type="checkbox" checked={d.tools.includes(t)} onChange={() => set({ tools: toggle(d.tools, t) })} />{l}</label>)}</div></>}
      </section>

      <section className={s.card}><h3>Where it saves</h3>
        <ul className={s.paths}>
          <li><b>Instructions</b><code>{where}</code></li>
          <li><b>Playbooks</b><code>{view.dir}\playbooks\{agentId}\</code></li>
          <li><b>In every project</b><code>projects\&lt;project&gt;\{agentId}\summary.md</code> short, and <code>report.md</code> full. Listed in the project's <code>INDEX.md</code>.</li>
        </ul>
        <div className={s.inline}><button onClick={() => void window.simon.data.openFramework()}>Open framework folder</button>{!master && <button onClick={() => void window.simon.agents.openFolder(agentId)}>Open playbooks folder</button>}</div>
      </section>

      {!master && <section className={s.card}><h3>Remove this agent</h3>
        {confirm ? <div className={s.inline}><span>Remove {d.name}? Its files in the framework are deleted.</span><button className={s.danger} onClick={() => void remove()}>Yes, remove</button><button onClick={() => setConfirm(false)}>Keep</button></div>
          : <button className={s.danger} onClick={() => setConfirm(true)}>Remove agent</button>}
      </section>}
    </div>
  )
}
