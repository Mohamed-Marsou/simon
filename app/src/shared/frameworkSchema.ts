import { z } from 'zod'
import { AgentSchema } from './schema'

// Settings of a framework (stored as framework.json in the workspace). Everything has a default.
export const FrameworkSchema = z.object({
  maxParallel: z.number().default(3),
  autoStart: z.boolean().default(true),
  // Agents search the web and save notes in their project folder without asking.
  freeResearch: z.boolean().default(true),
  briefChars: z.number().default(1500),
  summaryChars: z.number().default(1200),
  // Model per agent id. Empty means the default model. A lighter model uses less of the plan limit.
  models: z.record(z.string(), z.string()).default({}),
  // Tools per agent id. Missing means the standard set. Reading files is always allowed.
  tools: z.record(z.string(), z.array(z.string())).default({}),
  // Which earlier summaries each agent gets. Everything else it opens only when it needs it.
  reads: z.record(z.string(), z.array(z.string())).default({}),
  // Short knowledge files (in framework/knowledge) each agent gets pasted into its instructions.
  knowledge: z.record(z.string(), z.array(z.string())).default({}),
  projectTypes: z.array(z.object({ id: z.string(), name: z.string(), agents: z.array(z.string()) })).default([]),
  interview: z.array(z.string()).default([
    'Who is the client and what do they do?', 'What must this achieve?', 'What do they have today (website, brand, content)?',
    'What is needed: pages, features, languages?', 'Deadline and budget?', 'Anything that must not happen?'
  ]),
  reportSections: z.array(z.string()).default(['Verdict', 'Evidence for', 'Evidence against', 'Sources', 'Cost and resources', 'What you missed', 'Next action'])
})
export type Framework = z.infer<typeof FrameworkSchema>

// A whole framework as one file: the roster, every instruction text, the settings. Used for the bundled
// templates and for export and import.
export const FrameworkPackSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(''),
  agents: z.array(AgentSchema),
  rules: z.string().default(''),
  goals: z.string().default(''),
  instructions: z.record(z.string(), z.string()).default({}),
  playbooks: z.record(z.string(), z.array(z.object({ name: z.string(), text: z.string() }))).default({}),
  knowledge: z.record(z.string(), z.string()).default({}),
  config: FrameworkSchema.partial().default({})
})
export type FrameworkPack = z.infer<typeof FrameworkPackSchema>

export const DEFAULT_RULES = `- You work for one owner. Be neutral and honest. Do not agree just to please.
- Judge every idea on evidence: what supports it, what goes against it, what it costs, and a clear verdict. Say what you would not do.
- Point out what the owner forgot or did not see, even if not asked.
- Name your sources when you use the web. If you do not know, say so. Never invent numbers.
- You are the expert in your own field. Keep your judgement even if the owner or an earlier agent disagrees, and say why.
- Use short, simple English. One question at a time. No filler.
- Save tokens: open a file only when the current step needs it.
- Never claim a step is done. The owner confirms, revises or skips each step.
`
