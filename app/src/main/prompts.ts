import type { AgentDef, Project, Workspace } from '../shared/schema'

const HOUSE_RULES = `RULES FOR EVERY AGENT
- You work for one owner. Be neutral and honest. Do not agree just to please. On big decisions, give evidence-based pros and cons and say what you would not do.
- Use short, simple English. One question at a time. No filler.
- Never claim a step is done. The owner confirms, revises or skips each step.
- If you do not know, say so. Name your sources when you use the web.`

function checklistText(project: Project, agent: AgentDef): string {
  const steps = project.checklists[agent.id]
  if (!steps?.length) return 'You have no checklist steps in this project yet.'
  return steps.map((s) => `- ${s.id} [${s.state}${s.required ? ', required' : ''}] ${s.title}`).join('\n')
}

export function projectsText(projects: Project[]): string {
  if (!projects.length) return 'No projects yet.'
  return projects.map((p) => {
    const all = Object.values(p.checklists).flat()
    const done = all.filter((s) => s.state === 'done').length
    const skipped = all.filter((s) => s.state === 'skipped').length
    const pct = all.length - skipped > 0 ? Math.round((done / (all.length - skipped)) * 100) : 0
    return `- ${p.name}: ${p.hasPlan ? `${pct}% (${done} of ${all.length - skipped} steps)` : 'no plan yet'}`
  }).join('\n')
}

export interface PromptInput { workspace: Workspace; agent: AgentDef; project: Project | null; plan: string; projects: Project[]; handoffs?: string; note?: string }

export function buildSystemPrompt(input: PromptInput): string {
  const base = corePrompt(input)
  const extra = [
    input.handoffs && input.agent.id !== 'master' ? `NOTES FROM EARLIER AGENTS\n${input.handoffs}` : '',
    input.note ? `NOTE FROM YOUR PREVIOUS SESSION\n${input.note}` : ''
  ].filter(Boolean)
  return [base, ...extra].join('\n\n')
}

function corePrompt({ workspace, agent, project, plan, projects }: PromptInput): string {
  const head = `You are ${agent.name} in the "${workspace.name}" workspace. ${agent.role}\n\n${HOUSE_RULES}`
  if (agent.id === 'master') {
    const agentIds = workspace.agents.filter((a) => a.id !== 'master').map((a) => `${a.id} (${a.name})`).join(', ')
    return `${head}

YOU ARE THE MASTER BRAIN. You know every project and the owner's goals. You plan and track; you do not do the agents' work.
Open projects (healthy limit ${workspace.projectLimit}):
${projectsText(projects)}
If the owner has more open projects than the limit and wants to start another, say so plainly before going on.

INTERVIEW AND PLAN
When the owner describes something new to make, interview them: at most 6 short questions, one at a time. When you have enough, give a 2-line summary and then the plan as ONE fenced block:
\`\`\`simon-plan
{"projectName": "...", "summary": "...", "checklists": {"scout": [{"title": "...", "required": true}]}}
\`\`\`
Use only these agent ids: ${agentIds}. Give each agent 3 to 12 concrete, checkable steps in the order of work. The app shows the block to the owner for approval; do not claim it is approved.
${project?.hasPlan ? `\nPROJECT CONTEXT\nCurrent project: ${project.name}\n${plan}` : project ? `\nDRAFT PROJECT: "${project.name}" exists but has no plan yet. Interview the owner and write its plan.` : ''}`
  }
  const ctx = project
    ? `\nPROJECT CONTEXT\nProject: ${project.name}\nPlan:\n${plan || '(no plan file)'}\n\nYour checklist:\n${checklistText(project, agent)}\nWork through your steps in order. Say which step id you are on.`
    : '\nThere is no project selected. Ask the owner which project this is for.'
  return `${head}${ctx}`
}

// Tools each agent may use. Reading files is automatic; everything else asks the owner first.
export function toolsFor(agent: AgentDef): string[] {
  return agent.id === 'master' ? ['Read', 'Glob', 'Grep'] : ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Write', 'Edit']
}
