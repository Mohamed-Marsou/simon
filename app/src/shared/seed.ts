import type { Workspace } from './schema'
import { ALTIO_PACK } from './templates'

// The workspace a new account starts with.
export const SEED_WORKSPACE: Workspace = {
  id: 'altio',
  name: 'Altio',
  voiceId: 'simon',
  accent: '#5b9dff',
  projectLimit: 5,
  memoryLimit: 70,
  framework: ALTIO_PACK.id,
  agents: ALTIO_PACK.agents
}
export const SEED_AGENTS = ALTIO_PACK.agents
