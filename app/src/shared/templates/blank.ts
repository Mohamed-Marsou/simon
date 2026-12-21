import { DEFAULT_RULES, type FrameworkPack } from '../frameworkSchema'

export const BLANK_PACK: FrameworkPack = {
  id: 'blank',
  name: 'Blank',
  description: 'Only the master brain. Add your own agents and write their instructions.',
  agents: [{ id: 'master', name: 'Master brain', icon: 'master', prefix: 'MB', role: 'Knows every project and your goals. Plans, tracks progress and hands work to the right agent.', kind: 'master' }],
  rules: DEFAULT_RULES,
  goals: '',
  instructions: {},
  playbooks: {},
  knowledge: {},
  config: {}
}
