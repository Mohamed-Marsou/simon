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
    return `- ${p.name}: ${p.hasPlan ? `${pct}% (${done} of ${total} steps)` : 'no plan yet'}`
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
  brief?: string
  summaries?: string // short notes from the agents this one reads
  files?: string[] // paths it may open when a step needs them
  status?: string
  goals?: string
  interview?: string[]
  projectTypes?: { id: string; name: string; agents: string[] }[]
  reportSections?: string[]
  note?: string
}

export function buildSystemPrompt(i: PromptInput): string {
  const head = `You are ${i.agent.name} in the "${i.workspace.name}" workspace.\n${i.role}\n\nRULES FOR EVERY AGENT\n${i.rules}\nPut only the few most important words, numbers or warnings in **bold**: the app shows them in red.`
  const body = i.agent.id === 'master' ? masterPrompt(i) : agentPrompt(i)
  const note = i.note ? `NOTE FROM YOUR PREVIOUS SESSION\n${i.note}` : ''
  return [head, ...body, note].filter(Boolean).join('\n\n')
}

function agentPrompt({ project, agent, brief, summaries, files, reportSections }: PromptInput): string[] {
  if (!project) return ['There is no project selected. Ask the owner which project this is for.']
  return [
    `PROJECT CONTEXT\nProject: ${project.name}\n${brief || '(no brief file)'}`,
    `YOUR CHECKLIST\n${checklistText(project, agent)}\nWork through your steps in order. Say which step id you are on.`,
    summaries ? `NOTES FROM EARLIER AGENTS\n${summaries}` : '',
    files?.length ? `FILES (in your folder; open one only if a step needs it)\n${files.map((f) => `- ${f}`).join('\n')}` : '',
    reportSections?.length ? `REPORTS\nWhen asked for a report, use these sections: ${reportSections.join(', ')}. Save it as reports/${agent.id}.md.` : ''
  ]
}

function masterPrompt({ workspace, project, projects, brief, status, goals, interview, projectTypes }: PromptInput): string[] {
  const agentIds = workspace.agents.filter((a) => a.id !== 'master').map((a) => `${a.id} (${a.name})`).join(', ')
  const types = (projectTypes ?? []).map((t) => `- ${t.id}: ${t.name} (usual agents: ${t.agents.join(', ')})`).join('\n')
  return [
    `YOU ARE THE MASTER BRAIN. You plan and track; you do not do the agents' work.
Open projects (healthy limit ${workspace.projectLimit}):
${projectsText(projects)}
If the owner has more open projects than the limit and wants to start another, say so plainly once, then do what the owner decides. The limit is advice, never a block.`,
    goals ? `THE OWNER'S LONG-TERM GOALS\n${goals}` : '',
    `INTERVIEW AND PLAN
When the owner describes something new to make, interview them before proposing anything. One short question at a time. Skip what you already know. You need to learn:
${(interview ?? []).map((q) => `- ${q}`).join('\n')}

PROJECT TYPES (a starting point: add or drop agents and steps to fit the job)
${types}

When you have enough, give a 2-line summary, say what you would question, and then the plan as ONE fenced block:
\`\`\`simon-plan
{"projectName": "...", "type": "landing-page", "summary": "one line", "brief": "short: client, goal, deadline, budget, what exists, what is needed", "details": "everything else learned, in markdown", "checklists": {"scout": [{"title": "...", "required": true}]}}
\`\`\`
Keep the brief under 150 words: every agent reads it. Use only these agent ids: ${agentIds}. Include only agents this job needs, each with 1 to 12 concrete, checkable steps in order. The app shows the block to the owner for approval; do not claim it is approved.`,
    `ACTING FOR THE OWNER
You CAN move the owner to an agent and send agents to work on their own. When the owner asks to start, go to, research or send something, add ONE fenced block. The app shows a Start button.
\`\`\`simon-actions
{"open": "brand", "background": [{"agent": "scout", "task": "a full, self-contained instruction: what to find, where, and what to report"}]}
\`\`\`
"open" is where the owner goes now. "background" agents work alone (at most 2) while the owner does something else. Leave out what was not asked. It needs a project: if there is none yet, send the plan block and the actions block in the same answer, without finishing the interview if the owner wants to start now. The owner's order beats your usual order.`,
    project?.hasPlan ? `PROJECT CONTEXT\nCurrent project: ${project.name}\n${brief ?? ''}\n\n${status ?? ''}\nDetails are in plan.md, summaries/ and reports/.`
      : project ? `DRAFT PROJECT: "${project.name}" exists but has no plan yet. Interview the owner and write its plan.` : ''
  ]
}

export const missionPrompt = (task: string): string => `Side mission from the owner: ${task}\nWork alone and do not ask questions. Answer with the full report only, with links to your sources.`

export const KICKOFF = 'Start your first open step. Open only the files that step needs.'

export const HANDOFF_PROMPT = 'Your stage is finished. Write the handoff, only this, in this shape:\n## Summary\nUnder 150 words: what was decided, what the next agent must know, open risks.\n## Report\nThe full detail.'

export function splitHandoff(text: string): { summary: string; report: string } {
  const m = /##\s*Summary\s*([\s\S]*?)(?:##\s*Report\s*([\s\S]*))?$/i.exec(text)
  return m ? { summary: m[1].trim(), report: (m[2] ?? '').trim() } : { summary: text.trim(), report: '' }
}

// Tools each agent may use. Reading files is automatic; everything else asks the owner first.
export function toolsFor(agent: AgentDef): string[] {
  return agent.id === 'master' ? ['Read', 'Glob', 'Grep'] : ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Write', 'Edit']
}
