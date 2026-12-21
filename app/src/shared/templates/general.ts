import { DEFAULT_RULES, type FrameworkPack } from '../frameworkSchema'

const ag = (id: string, name: string, icon: string, prefix: string, role: string) => ({ id, name, icon, prefix, role, kind: id === 'master' ? ('master' as const) : ('specialist' as const) })

export const GENERAL_PACK: FrameworkPack = {
  id: 'general',
  name: 'Personal projects',
  description: 'Four agents for side projects and study: research, plan, make, review.',
  agents: [
    ag('master', 'Master brain', 'master', 'MB', 'Knows every project and your goals. Plans, tracks progress and hands work to the right agent.'),
    ag('researcher', 'Researcher', 'telescope', 'RE', 'Finds out what is true: market, options, prior work, with sources.'),
    ag('planner', 'Planner', 'flag', 'PL', 'Turns a goal into a short plan with milestones and a clear first step.'),
    ag('maker', 'Maker', 'wrench', 'MK', 'Does the work: writes, designs or builds, in small checkable pieces.'),
    ag('reviewer', 'Reviewer', 'scales', 'RV', 'Checks the work honestly against the goal and says what is missing.')
  ],
  rules: DEFAULT_RULES,
  goals: '',
  instructions: {},
  playbooks: {},
  knowledge: {},
  config: {
    reads: { researcher: [], planner: ['researcher'], maker: ['planner', 'researcher'], reviewer: ['maker', 'planner'] },
    projectTypes: [
      { id: 'project', name: 'Project', agents: ['researcher', 'planner', 'maker', 'reviewer'] },
      { id: 'study', name: 'Study topic', agents: ['researcher', 'planner', 'reviewer'] }
    ]
  }
}
