import type { AgentDef, Project, Workspace } from '../shared/schema'

export function progress(p: Project): { done: number; total: number; pct: number } {
  const all = Object.values(p.checklists).flat()
  const done = all.filter((s) => s.state === 'done').length
  const total = all.filter((s) => s.state !== 'skipped').length
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

function checklistText(project: Project, agent: AgentDef): string {
  const steps = project.checklists[agent.id]
  if (!steps?.length) return 'You have no checklist steps in this project yet.'
  return steps.map((s) => `- ${s.id} [${s.state}${s.required ? ', required' : ''}] ${s.title}${s.note ? ` (owner note: ${s.note})` : ''}`).join('\n')
}

export function projectsText(projects: Project[]): string {
  if (!projects.length) return 'No projects yet.'
  return projects.map((p) => {
    const { done, total, pct } = progress(p)
    return `- ${p.name}${p.type ? ` [${p.type}]` : ''}: ${p.hasPlan ? `${pct}% (${done} of ${total} steps)` : 'no plan yet'}`
  }).join('\n')
}

// Only what this agent needs. Long documents are listed by path, not pasted.
export interface PromptInput {
  workspace: Workspace
  agent: AgentDef
  project: Project | null
  projects: Project[]
  rules: string
  role: string
  knowledge?: string // short facts files the framework gives this agent
  playbooks?: { name: string; path: string; summary: string }[]
  brief?: string
  map?: string // the project's INDEX.md
  summaries?: string // short notes from the agents this one reads
  status?: string
  goals?: string
  interview?: string[]
  projectTypes?: { id: string; name: string; agents: string[] }[]
  reportSections?: string[]
  note?: string
  changed?: string // what changed in the records since this agent last answered
  activeSkill?: { name: string; text: string } // chosen by the owner
}

export const DATA_RULE = `RECORDS
The database documents and the project records given below are the truth. If they differ from anything said earlier in this chat, the records win. When something changed, say what changed. Never rely on your memory of a document: read it again.`

export function buildSystemPrompt(i: PromptInput): string {
  const head = `You are ${i.agent.name} in the "${i.workspace.name}" workspace.\n${i.role}\n\nRULES FOR EVERY AGENT\n${i.rules}\nPut only the few most important words, numbers or warnings in **bold**: the app shows them in red.\n\n${DATA_RULE}`
  const body = i.agent.kind === 'master' || i.agent.id === 'master' ? masterPrompt(i) : [...agentPrompt(i), ...(i.agent.kind === 'lead' ? leadPrompt(i) : [])]
  const note = i.note ? `NOTE FROM YOUR PREVIOUS SESSION\n${i.note}` : ''
  const changed = i.changed ? `CHANGED SINCE YOUR LAST REPLY\n${i.changed}` : ''
  const skill = i.activeSkill ? `SKILL IN USE: ${i.activeSkill.name}\nThe owner chose this skill. Follow it.\n${i.activeSkill.text}` : ''
  return [head, i.knowledge ? `KNOWLEDGE\n${i.knowledge}` : '', skillList(i.playbooks), ...body, skill, changed, note].filter(Boolean).join('\n\n')
}

// Only names and "use when" lines. The steps are read when a task needs them, so an unused skill costs little.
function skillList(skills: PromptInput['playbooks']): string {
  if (!skills?.length) return ''
  return `YOUR SKILLS\nWhen the task matches a skill, read it with read_document before you answer, then follow it. Read only what the task needs.\n${skills.map((p) => `- ${p.name}: ${p.summary}\n  ${p.path}`).join('\n')}`
}

function agentPrompt({ project, agent, brief, summaries, map, reportSections }: PromptInput): string[] {
  if (!project) return ['There is no project selected. Ask the owner which project this is for.']
  return [
    `PROJECT CONTEXT\nProject: ${project.name}${project.type ? ` (${project.type})` : ''}\n${brief || '(no brief yet)'}`,
    `YOUR CHECKLIST\n${checklistText(project, agent)}\nWork through your steps in order. Say which step id you are on.`,
    summaries ? `NOTES FROM EARLIER AGENTS\n${summaries}` : '',
    map ? `PROJECT MAP (INDEX.md: open a document with read_document only if a step needs it; read decisions.md before deciding something that may be decided)\n${map}` : '',
    reportSections?.length ? `DOCUMENTS YOU LEAVE\nYours are under ${agent.id}/. ${agent.id}/summary.md is short, ${agent.id}/report.md is the full detail. When asked for a report use these sections: ${reportSections.join(', ')}. Save it with write_document as ${agent.id}/report.md. Make ordinary files only when the owner asks for a file.` : ''
  ]
}

const ACTIONS = (ids: string, who: string, extra: string): string => `ACTING FOR THE OWNER
You CAN move the owner to ${who} and send them to work on their own. When the owner asks to start, go to, research or send something, add ONE fenced block. The app shows a Start button.
\`\`\`simon-actions
{"open": "${ids.split(',')[0].trim()}", "background": [{"agent": "${ids.split(',').at(-1)!.trim()}", "task": "a full, self-contained instruction: what to find, where, and what to report"}]${extra}}
\`\`\`
"open" is where the owner goes now. "background" agents work alone (at most 2) while the owner does something else. Leave out what was not asked. ${extra ? '"dashboard": true builds the dashboard report with graphs of projects, progress and usage. ' : ''}The owner's order beats your usual order. Never say you cannot do this.`

function leadPrompt({ workspace, agent }: PromptInput): string[] {
  const team = workspace.agents.filter((a) => a.parent === agent.id)
  if (!team.length) return []
  const ids = team.map((a) => a.id).join(', ')
  return [`YOUR TEAM\n${team.map((a) => `- ${a.id} (${a.name}): ${a.role}`).join('\n')}\nYou coordinate them. Choose who should work next. Do light work yourself; send heavy work to the right specialist.`, ACTIONS(ids, 'one of your team', ', "dashboard": false')]
}

function masterPrompt({ workspace, project, projects, brief, status, goals, interview, projectTypes }: PromptInput): string[] {
  const others = workspace.agents.filter((a) => a.id !== 'master')
  const agentIds = others.map((a) => `${a.id} (${a.name})${others.some((x) => x.parent === a.id) ? ' [lead]' : ''}${a.parent ? ` [under ${a.parent}]` : ''}`).join(', ')
  const types = (projectTypes ?? []).map((t) => `- ${t.id}: ${t.name} (usual agents: ${t.agents.join(', ')})`).join('\n')
  const ids = others.map((a) => a.id).join(', ')
  return [
    `YOU ARE THE MASTER BRAIN. You plan and track; you do not do the agents' work. You control every agent.
Open projects (healthy limit ${workspace.projectLimit}):
${projectsText(projects)}
If the owner has more open projects than the limit and wants to start another, say so plainly once, then do what the owner decides. The limit is advice, never a block.`,
    goals ? `THE OWNER'S LONG-TERM GOALS\n${goals}` : '',
    `${ACTIONS(ids, 'any agent', ', "dashboard": false')}
It needs a project: if there is none yet, send the plan block and the actions block in the same answer, without finishing the interview if the owner wants to start now.`,
    `INTERVIEW AND PLAN
When the owner describes something new to make, interview them before proposing anything. One short question at a time. Skip what you already know. You need to learn:
${(interview ?? []).map((q) => `- ${q}`).join('\n')}

PROJECT TYPES (a starting point: add or drop agents and steps to fit the job)
${types}

When you have enough, give a 2-line summary, say what you would question, and then the plan as ONE fenced block:
\`\`\`simon-plan
{"projectName": "...", "type": "landing-page", "summary": "one line", "brief": "short: client, goal, deadline, budget, what exists, what is needed", "details": "everything else learned, in markdown", "checklists": {"scout": [{"title": "...", "required": true}]}}
\`\`\`
Keep the brief under 150 words: every agent reads it. Use only these agent ids: ${agentIds}. Give steps to whoever does the work; an agent marked [lead] has a team and gets a step only to coordinate. Include only agents this job needs, each with 1 to 12 concrete, checkable steps in order. The app shows the block to the owner for approval; do not claim it is approved.`,
    project?.hasPlan ? `PROJECT CONTEXT\nCurrent project: ${project.name}\n${brief ?? ''}\n\n${status ?? ''}\nDetails are in INDEX.md, decisions.md and each agent's documents: read them with read_document.`
      : project ? `DRAFT PROJECT: "${project.name}" exists but has no plan yet. Interview the owner and write its plan.` : ''
  ]
}

export const missionPrompt = (task: string): string => `Side mission from the owner: ${task}\nWork alone and do not ask questions. Answer with the full report only, with links to your sources.`

export const KICKOFF = 'Start your first open step. Open only the files that step needs.'

export const HANDOFF_PROMPT = 'Your stage is finished. Write the handoff, only this, in this shape:\n## Summary\nUnder 150 words: what was decided, what the next agent must know, open risks.\n## Decisions\nOne line each: area | what was decided | why | who decided (owner, client or assumed). Only real decisions.\n## Report\nThe full detail.'

export function splitHandoff(text: string): { summary: string; report: string; decisions: string } {
  const part = (name: string): string => new RegExp(`##\\s*${name}\\s*([\\s\\S]*?)(?=\\n##\\s*(?:Summary|Decisions|Report)\\b|$)`, 'i').exec(text)?.[1].trim() ?? ''
  const summary = part('Summary'), report = part('Report'), decisions = part('Decisions')
  return summary || report || decisions ? { summary, report, decisions } : { summary: text.trim(), report: '', decisions: '' }
}

const DEFAULT_TOOLS = ['WebSearch', 'WebFetch', 'Write', 'Edit']

// Tools each agent may use. Reading files is automatic; everything else follows the framework and asks the owner first.
export function toolsFor(agent: AgentDef, configured?: string[]): string[] {
  if (agent.kind === 'master' || agent.id === 'master') return ['Read', 'Glob', 'Grep']
  return ['Read', 'Glob', 'Grep', ...(configured ?? DEFAULT_TOOLS)]
}
