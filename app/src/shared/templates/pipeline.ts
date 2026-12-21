import { DEFAULT_RULES, type FrameworkPack } from '../frameworkSchema'

// A plain website pipeline with eight specialists in a row and no leads.
const ag = (id: string, name: string, icon: string, prefix: string, role: string) => ({ id, name, icon, prefix, role, kind: id === 'master' ? ('master' as const) : ('specialist' as const) })

export const PIPELINE_PACK: FrameworkPack = {
  id: 'pipeline',
  name: 'Website pipeline',
  description: 'Eight specialists in a row: research, challenge, brand, design, architecture, build, check, launch. Good for making one product.',
  agents: [
    ag('master', 'Master brain', 'master', 'MB', 'Knows every project and your goals. Plans, tracks progress, hands work to the right agent.'),
    ag('scout', 'Scout', 'compass', 'SC', 'Researches the market, competitors and demand before anything is built.'),
    ag('skeptic', 'Skeptic', 'scales', 'SK', 'Challenges the idea. Lists risks and weighs evidence for and against.'),
    ag('brand', 'Brand', 'sparkle', 'BR', 'Shapes the persona, name, palette and voice.'),
    ag('designer', 'Designer', 'pencil', 'DE', 'Turns the brand into screens and checks them.'),
    ag('architect', 'Architect', 'layers', 'AR', 'Plans the structure, data and technology.'),
    ag('builder', 'Builder', 'code', 'BU', 'Writes and tests the code.'),
    ag('guard', 'Guard', 'shield', 'GU', 'Checks security, accessibility and tests.'),
    ag('launch', 'Launch', 'rocket', 'LA', 'Handles SEO, deployment and go-live checks.')
  ],
  rules: DEFAULT_RULES,
  goals: '',
  instructions: {},
  playbooks: {},
  knowledge: {},
  config: {
    reads: { scout: [], skeptic: ['scout'], brand: ['scout', 'skeptic'], designer: ['brand'], architect: ['designer'], builder: ['designer', 'architect'], guard: ['architect', 'builder'], launch: ['brand', 'builder', 'guard'] },
    projectTypes: [
      { id: 'full-website', name: 'Full website or app', agents: ['scout', 'skeptic', 'brand', 'designer', 'architect', 'builder', 'guard', 'launch'] },
      { id: 'landing-page', name: 'Landing page', agents: ['brand', 'designer', 'builder', 'launch'] },
      { id: 'idea-check', name: 'Idea check', agents: ['scout', 'skeptic'] }
    ]
  }
}
