import { describe, it, expect } from 'vitest'
import { deriveBoard } from './board'
import { PIPELINE_PACK } from '@shared/templates'
const SEED_AGENTS = PIPELINE_PACK.agents
import type { Project } from '@shared/schema'

const step = (id: string, state: 'todo' | 'done' | 'skipped') => ({ id, title: id, required: true, state })
const project: Project = {
  id: 'p', name: 'P', createdAt: '', hasPlan: true,
  checklists: {
    scout: [step('SC-01', 'done'), step('SC-02', 'done')],
    skeptic: [step('SK-01', 'done'), step('SK-02', 'skipped'), step('SK-03', 'todo'), step('SK-04', 'todo')],
    brand: [step('BR-01', 'todo')]
  }
}
describe('deriveBoard', () => {
  const { columns, progress } = deriveBoard(project, SEED_AGENTS)
  it('collapses finished agents, activates the first unfinished, queues the rest', () => {
    expect(columns.map((c) => c.mode)).toEqual(['collapsed', 'active', 'queued'])
  })
  it('marks the first open step as now and later ones locked', () => {
    expect(columns[1].steps.map((s) => s.view)).toEqual(['done', 'skipped', 'now', 'locked'])
    expect(columns[2].startsAfter).toBe('SK-04')
  })
  it('computes progress excluding skipped steps', () => {
    expect(progress).toMatchObject({ done: 3, skipped: 1, total: 7, pct: 50, stage: 2, stages: 3 })
  })
  it('handles no project or no plan', () => {
    expect(deriveBoard(null, SEED_AGENTS).columns).toEqual([])
    expect(deriveBoard({ ...project, checklists: {} }, SEED_AGENTS).progress.pct).toBe(0)
  })
})
