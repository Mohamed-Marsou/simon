import type { AgentDef, Workspace } from './schema'

// Placeholder agents. Real workflows are designed one agent at a time later.
export const SEED_AGENTS: AgentDef[] = [
  { id: 'master', name: 'Master brain', icon: 'master', prefix: 'MB', role: 'Knows every project and your goals. Plans, tracks progress, hands work to the right agent.' },
  { id: 'scout', name: 'Scout', icon: 'compass', prefix: 'SC', role: 'Researches the market, competitors and demand before anything is built.' },
  { id: 'skeptic', name: 'Skeptic', icon: 'scales', prefix: 'SK', role: 'Challenges the idea. Lists risks and weighs evidence for and against.' },
  { id: 'brand', name: 'Brand', icon: 'sparkle', prefix: 'BR', role: 'Shapes the persona, name, palette and voice.' },
  { id: 'designer', name: 'Designer', icon: 'pencil', prefix: 'DE', role: 'Turns the brand into screens and checks them.' },
  { id: 'architect', name: 'Architect', icon: 'layers', prefix: 'AR', role: 'Plans the structure, data and technology.' },
  { id: 'builder', name: 'Builder', icon: 'code', prefix: 'BU', role: 'Writes and tests the code.' },
  { id: 'guard', name: 'Guard', icon: 'shield', prefix: 'GU', role: 'Checks security, accessibility and tests.' },
  { id: 'launch', name: 'Launch', icon: 'rocket', prefix: 'LA', role: 'Handles SEO, deployment and go-live checks.' }
]

export const SEED_WORKSPACE: Workspace = {
  id: 'altio',
  name: 'Altio',
  voiceId: 'simon',
  accent: '#5b9dff',
  projectLimit: 5,
  memoryLimit: 70,
  agents: SEED_AGENTS
}
