import { z } from 'zod'

// A workspace = one master brain + its agents + exactly one voice.
export const WorkspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  voiceId: z.string(),
  accent: z.string().default('#5b9dff'),
  agentIds: z.array(z.string()).default([])
})
export type Workspace = z.infer<typeof WorkspaceSchema>

export const DEFAULT_WORKSPACES: Workspace[] = [
  { id: 'altio', name: 'Altio', voiceId: 'simon', accent: '#5b9dff', agentIds: [] }
]
