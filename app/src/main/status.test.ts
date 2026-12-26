import { describe, it, expect } from 'vitest'
import { isStatusQuestion, statusAnswer } from './status'
import { SEED_WORKSPACE as SEED } from '../shared/seed'
import { TEAM_PACK } from './testing/teamPack'
import type { Project } from '../shared/schema'

const SEED_WORKSPACE = { ...SEED, agents: TEAM_PACK.agents }

const step = (id: string, state: 'todo' | 'done') => ({ id, title: `t ${id}`, required: true, state })
const p: Project = { id: 'a', name: 'Clinic', createdAt: '', hasPlan: true, checklists: { scout: [step('SC-01', 'done'), step('SC-02', 'todo')] } }

describe('status', () => {
  it('recognises status questions only', () => {
    for (const q of ['where are we?', 'Where are we at', "what's the status", 'progress']) expect(isStatusQuestion(q), q).toBe(true)
    for (const q of ['where are we going to host it?', 'make the status page', 'hello']) expect(isStatusQuestion(q), q).toBe(false)
  })
  it('answers from the project files', () => {
    const a = statusAnswer(SEED_WORKSPACE, [p, { ...p, id: 'b', name: 'Cafe' }], 'a')
    expect(a).toContain('Clinic: 50% (1 of 2 steps).'); expect(a).toContain('Next: SC-02 t SC-02 (Scout).'); expect(a).toContain('- Cafe: 50%')
  })
  it('warns over the limit and handles no projects', () => {
    expect(statusAnswer(SEED_WORKSPACE, Array.from({ length: 7 }, (_, i) => ({ ...p, id: String(i) })), null)).toContain('above your limit of 5')
    expect(statusAnswer(SEED_WORKSPACE, [], null)).toContain('No projects yet')
  })
})
