// The editable framework of a workspace: rules, agent instructions, project types and who reads what.
// Everything here is a plain file the owner can change without touching the app.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { AgentDef } from '../shared/schema'

export const FrameworkSchema = z.object({
  maxParallel: z.number().default(3),
  autoStart: z.boolean().default(true),
  // Agents search the web and save notes in their project folder without asking.
  freeResearch: z.boolean().default(true),
  briefChars: z.number().default(1500),
  summaryChars: z.number().default(1200),
  // Model per agent id. Empty means the default model. A lighter model uses less of the plan limit.
  models: z.record(z.string(), z.string()).default({}),
  // Which earlier summaries each agent gets. Everything else it opens only when it needs it.
  reads: z.record(z.string(), z.array(z.string())).default({
    scout: [], skeptic: ['scout'], brand: ['scout', 'skeptic'], designer: ['brand'], architect: ['designer'],
    builder: ['designer', 'architect'], guard: ['architect', 'builder'], launch: ['brand', 'builder', 'guard']
  }),
  projectTypes: z.array(z.object({ id: z.string(), name: z.string(), agents: z.array(z.string()) })).default([
    { id: 'full-website', name: 'Full website or app', agents: ['scout', 'skeptic', 'brand', 'designer', 'architect', 'builder', 'guard', 'launch'] },
    { id: 'landing-page', name: 'Landing page', agents: ['brand', 'designer', 'builder', 'launch'] },
    { id: 'idea-check', name: 'Idea check', agents: ['scout', 'skeptic'] }
  ]),
  interview: z.array(z.string()).default([
    'Who is the client and what do they do?', 'What must this achieve?', 'What do they have today (website, brand, content)?',
    'What is needed: pages, features, languages?', 'Deadline and budget?', 'Anything that must not happen?'
  ]),
  reportSections: z.array(z.string()).default(['Verdict', 'Evidence for', 'Evidence against', 'Sources', 'Cost and resources', 'What you missed', 'Next action'])
})
export type Framework = z.infer<typeof FrameworkSchema>

const RULES = `- You work for one owner. Be neutral and honest. Do not agree just to please.
- Judge every idea on evidence: what supports it, what goes against it, what it costs, and a clear verdict. Say what you would not do.
- Point out what the owner forgot or did not see, even if not asked.
- Name your sources when you use the web. If you do not know, say so. Never invent numbers.
- You are the expert in your own field. Keep your judgement even if the owner or an earlier agent disagrees, and say why.
- Use short, simple English. One question at a time. No filler.
- Save tokens: open a file only when the current step needs it.
- Never claim a step is done. The owner confirms, revises or skips each step.
`

const readText = (f: string): string => (existsSync(f) ? readFileSync(f, 'utf8').trim() : '')
const seed = (f: string, text: string): void => { if (!existsSync(f)) writeFileSync(f, text, 'utf8') }

export type LoadedFramework = Framework & { dir: string; rules: string; goals: string; words: string; role: (a: AgentDef) => string }

export function loadFramework(wsDir: string, agents: AgentDef[]): LoadedFramework {
  const dir = join(wsDir, 'framework')
  mkdirSync(join(dir, 'agents'), { recursive: true })
  const json = join(dir, 'framework.json')
  seed(json, JSON.stringify(FrameworkSchema.parse({}), null, 2))
  seed(join(dir, 'rules.md'), RULES)
  seed(join(dir, 'goals.md'), '')
  seed(join(dir, 'words.txt'), '')
  for (const a of agents) seed(join(dir, 'agents', `${a.id}.md`), `${a.role}\n`)
  return {
    ...FrameworkSchema.parse(JSON.parse(readFileSync(json, 'utf8'))),
    dir, rules: readText(join(dir, 'rules.md')), goals: readText(join(dir, 'goals.md')), words: readText(join(dir, 'words.txt')),
    role: (a) => readText(join(dir, 'agents', `${a.id}.md`)) || a.role
  }
}
