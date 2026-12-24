import { z } from 'zod'

export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string(),
  prefix: z.string(), // step id prefix, e.g. SK
  role: z.string(),
  kind: z.enum(['master', 'lead', 'specialist']).default('specialist'),
  parent: z.string().optional() // the lead this specialist works under
})
export type AgentDef = z.infer<typeof AgentSchema>

export const WorkspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  voiceId: z.string(),
  accent: z.string().default('#5b9dff'),
  projectLimit: z.number().default(5),
  memoryLimit: z.number().default(70),
  framework: z.string().default('altio'), // name of the framework this workspace uses
  agents: z.array(AgentSchema)
})
export type Workspace = z.infer<typeof WorkspaceSchema>

export const SettingsSchema = z.object({
  workspaceId: z.string().default('altio'),
  theme: z.enum(['dark', 'light']).default('dark'),
  soundPack: z.enum(['off', 'soft', 'chime']).default('soft'),
  speakReplies: z.boolean().default(false),
  introDone: z.boolean().default(false),
  lockOnClose: z.boolean().default(true) // ask for the password again when the window is reopened
})
export type Settings = z.infer<typeof SettingsSchema>

export const StepSchema = z.object({
  id: z.string(),
  title: z.string(),
  required: z.boolean().default(true),
  state: z.enum(['todo', 'done', 'skipped']).default('todo'),
  note: z.string().optional(),
  skipReason: z.string().optional(),
  doneAt: z.string().optional()
})
export type Step = z.infer<typeof StepSchema>

export const EventSchema = z.object({
  ts: z.string(),
  type: z.enum(['plan', 'confirm', 'skip', 'revise', 'reopen', 'add-step', 'handoff']),
  stepId: z.string().optional(),
  text: z.string()
})
export type ProjectEvent = z.infer<typeof EventSchema>
export type StepActionName = 'confirm' | 'skip' | 'revise' | 'reopen'

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  hasPlan: z.boolean().default(false),
  type: z.string().optional(), // project type from the framework, e.g. landing-page
  checklists: z.record(z.string(), z.array(StepSchema)).default({}),
  order: z.array(z.string()).optional(), // the owner's order of agents, when it differs from the workspace
  side: z.array(z.string()).optional() // agents working on the side: they block nobody
})
export type Project = z.infer<typeof ProjectSchema>

// What the master brain proposes at the end of the interview.
export const PlanProposalSchema = z.object({
  projectName: z.string().min(1),
  summary: z.string().default(''),
  type: z.string().optional(),
  brief: z.string().optional(), // short: every agent reads it
  details: z.string().optional(), // long: opened only when needed
  checklists: z.record(z.string(), z.array(z.object({ title: z.string().min(1), required: z.boolean().default(true) }))).default({})
})
export type PlanProposal = z.infer<typeof PlanProposalSchema>

// Things the master brain can do when the owner asks: move them to an agent, send agents to work on their own.
export const ActionsSchema = z.object({
  open: z.string().optional(),
  dashboard: z.boolean().optional(), // build the dashboard report
  background: z.array(z.object({ agent: z.string(), task: z.string().min(1) })).default([])
})
export type Actions = z.infer<typeof ActionsSchema>

export const MessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'tool']),
  text: z.string(),
  ts: z.string(),
  chip: z.string().optional(),
  plan: PlanProposalSchema.optional(),
  planState: z.enum(['pending', 'approved', 'rejected']).optional(),
  actions: ActionsSchema.optional(),
  actionsState: z.enum(['pending', 'done', 'dismissed']).optional(),
  files: z.array(z.string()).optional(), // files this reply created or changed
  filesState: z.enum(['done', 'undone']).optional(),
  skills: z.array(z.string()).optional() // skills used to write this reply
})
export type Message = z.infer<typeof MessageSchema>

export const SessionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  sdkSessionId: z.string().optional(),
  handoffNote: z.string().optional(),
  skill: z.string().optional(), // the skill the owner chose for this chat with /
  tokens: z.object({ input: z.number().default(0), output: z.number().default(0) }).prefault({}),
  memoryPct: z.number().default(0),
  mission: z.object({ task: z.string(), state: z.enum(['running', 'done', 'failed']), seen: z.boolean().default(false) }).optional(),
  messages: z.array(MessageSchema).default([])
})
export type Session = z.infer<typeof SessionSchema>
export type SessionSummary = Omit<Session, 'messages'> & { messageCount: number }
