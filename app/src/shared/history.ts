// Work history: what an import file holds, and the numbers the statistics screen shows.
import { z } from 'zod'

const time = z.string().min(10)
const amount = z.number().min(0).default(0)

export const HistoryFileSchema = z.object({
  kind: z.literal('simon-history'),
  workspace: z.string(),
  lockedOn: z.string(), // the day the progress was recorded
  projects: z.array(z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
    name: z.string().min(1).max(80),
    type: z.string().optional(),
    createdAt: time,
    brief: z.string().default(''),
    decisions: z.array(z.string()).default([]),
    checklists: z.record(z.string(), z.array(z.object({ title: z.string().min(1), done: z.boolean() }))).default({})
  })),
  sessions: z.array(z.object({
    ref: z.string().min(1),
    projectId: z.string(),
    agentId: z.string(),
    title: z.string(),
    start: time,
    end: time,
    you: amount, // seconds you were reading, deciding and writing
    ai: amount, // seconds the agent was thinking and working
    messages: amount,
    tools: amount,
    tokens: amount,
    cost: amount, // US dollars at list price, an estimate
    first: z.string().default(''),
    last: z.string().default('')
  })).default([])
})
export type HistoryFile = z.infer<typeof HistoryFileSchema>

export interface Sum { sessions: number; you: number; ai: number; messages: number; tokens: number; cost: number }
export interface Stats {
  total: Sum
  activeDays: number
  byProject: (Sum & { id: string; name: string; last: string })[]
  byAgent: (Sum & { id: string })[]
  byMonth: (Sum & { month: string })[]
  byDay: Record<string, number> // active seconds, you and the agent together
}

export const hours = (seconds: number): string => (seconds >= 360 ? `${(seconds / 3600).toFixed(1)} h` : `${Math.round(seconds / 60)} min`)
