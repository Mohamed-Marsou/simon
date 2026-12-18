import { describe, it, expect } from 'vitest'
import { extractPlan } from './plan'

const ids = ['scout', 'skeptic', 'brand']
const block = (o: unknown): string => `Here is the plan.\n\n\`\`\`simon-plan\n${JSON.stringify(o)}\n\`\`\`\nApprove it.`

describe('extractPlan', () => {
  it('returns the plan and the text without the block', () => {
    const r = extractPlan(block({ projectName: 'Clinic', summary: 's', checklists: { scout: [{ title: 'A' }, { title: 'B', required: false }] } }), ids)
    expect(r.plan!.projectName).toBe('Clinic'); expect(r.plan!.checklists.scout[0].required).toBe(true); expect(r.plan!.checklists.scout[1].required).toBe(false)
    expect(r.display).not.toContain('simon-plan'); expect(r.display).toContain('Here is the plan.')
  })
  it('drops unknown agents and rejects plans with no usable steps', () => {
    expect(extractPlan(block({ projectName: 'X', checklists: { scout: [{ title: 'A' }], wizard: [{ title: 'Z' }] } }), ids).plan!.checklists).toEqual({ scout: [{ title: 'A', required: true }] })
    expect(extractPlan(block({ projectName: 'X', checklists: { wizard: [{ title: 'Z' }] } }), ids).plan).toBeNull()
  })
  it('survives broken JSON and plain text', () => {
    expect(extractPlan('```simon-plan\n{oops\n```', ids)).toMatchObject({ plan: null }); expect(extractPlan('```simon-plan\n{oops\n```', ids).display).toContain('malformed')
    expect(extractPlan('just talk', ids)).toEqual({ plan: null, display: 'just talk' })
  })
})
