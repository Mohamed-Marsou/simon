import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { openDb } from './db'
import { agentFiles } from './framework'
import { TEAM_PACK } from './testing/teamPack'

// An account made before the change is the three-lead roster saved under the framework name 'altio'.

describe('upgrade to four leads', () => {
  it('a new account starts with the four leads and no skills', () => {
    const store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-up-')))
    expect(store.workspace().agents.map((a) => a.id)).toEqual(['master', 'clients', 'build', 'quality', 'marketing'])
    expect(store.workspace().agents.flatMap((a) => store.framework().playbooks(a.id))).toEqual([])
  })

  it('moves projects, steps, chats, hours and own skills to the new agents, once', () => {
    const root = mkdtempSync(join(tmpdir(), 'simon-up-'))
    const db = openDb(join(root, 'x.db'))
    const old = new DataStore(root, db, undefined, TEAM_PACK)
    old.addAgent('Legal', 'shield', 'Contracts.', { parent: 'desk' })
    const id = old.createProject('Cafe').id
    old.addStep(id, 'scout', 'Find', true); old.addStep(id, 'closure', 'Devis', true); old.addStep(id, 'dev', 'Code', true)
    const chat = old.createSession('branding', id)
    old.saveFramework({ playbook: { agentId: 'dev', name: 'Mine', text: 'MY SKILL' } })

    old.saveWorkspace({ ...old.workspace(), framework: 'altio' })

    const store = new DataStore(root, db)
    expect(store.workspace().agents.map((a) => a.id)).toEqual(['master', 'clients', 'build', 'quality', 'marketing', 'legal'])
    expect(store.workspace().agents.find((a) => a.id === 'legal')!.parent).toBe('clients')
    const p = store.getProject(id)!
    expect(p.checklists.clients.map((s) => s.title)).toEqual(['Find', 'Devis'])
    expect(p.checklists.build.map((s) => s.title)).toEqual(['Code'])
    expect(store.getSession(chat.id)!.agentId).toBe('build')
    expect(store.framework().playbooks('build').map((s) => s.name)).toEqual(['mine'])
    expect(store.framework().instructions('clients')).toContain('You are Clients')

    agentFiles(db, 'altio').put('agents/clients.md', 'EDITED BY OWNER')
    expect(new DataStore(root, db).framework().instructions('clients')).toBe('EDITED BY OWNER')
  })
})
