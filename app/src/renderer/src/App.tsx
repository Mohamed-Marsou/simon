import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LeftNav } from './components/LeftNav'
import { RightRail } from './components/RightRail'
import { Board } from './components/Board'
import { CommandBar } from './components/CommandBar'
import { AddAgentModal } from './components/AddAgentModal'
import { AgentPanel } from './components/AgentPanel'
import { SessionView } from './components/SessionView'
import { EmptyState } from './components/EmptyState'
import { NewProjectModal } from './components/NewProjectModal'
import { useAppData } from './data/AppData'
import { deriveBoard } from './lib/board'
import { Icon } from './components/icons/Icon'
import { useDictation } from './hooks/useDictation'
import { useChat } from './hooks/useChat'
import { appendText, stepError } from './lib/text'
import { ProjectTab, TABS, type Tab } from './components/ProjectTabs'
import { ProjectsPage } from './components/ProjectsPage'
import { InboxPage } from './components/InboxPage'
import { useInbox } from './hooks/useInbox'
import { SettingsPage } from './components/SettingsPage'
import { AnalyticsPage } from './components/AnalyticsPage'
import { AgentSettings } from './components/AgentSettings'
import { FrameworkPage } from './components/FrameworkPage'
import { DashboardModal } from './components/DashboardModal'
import { playSound, speak } from './lib/sound'
import type { Settings } from '@shared/schema'
import { TextDialog } from './components/TextDialog'
import { AddStepModal } from './components/AddStepModal'
import { MoveProjectModal } from './components/MoveProjectModal'
import s from './App.module.scss'

type View = { kind: 'board' } | { kind: 'page'; page: string } | { kind: 'session'; id: string; agentId: string } | { kind: 'agent'; agentId: string }

export function App({ user, onLock }: { user: string; onLock: () => void }): JSX.Element {
  const [profileMenu, setProfileMenu] = useState(false)
  const [dashboard, setDashboard] = useState(false)
  const [navOpen, setNavOpen] = useState(true)
  const [railWide, setRailWide] = useState(false)
  const [glow, setGlow] = useState(false)
  const [draft, setDraft] = useState('')
  const [newProject, setNewProject] = useState(false)
  const [moving, setMoving] = useState(false)
  const { workspace, projects, active: project, createProject, refresh, ready, setActiveId } = useAppData()
  const [tab, setTab] = useState<Tab>('Board')
  const dictation = useDictation((t) => setDraft((d) => appendText(d, t)))
  const voiceOn = dictation.state === 'recording'
  const [adding, setAdding] = useState(false)
  const [panelAgent, setPanelAgent] = useState('master')
  const [panelOpen, setPanelOpen] = useState(false)
  const [view, setView] = useState<View>({ kind: 'board' })
  const [ask, setAsk] = useState<{ stepId: string; action: 'skip' | 'revise' } | null>(null)
  const [hideDone, setHideDone] = useState(false)
  const [addingStep, setAddingStep] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(null), 6000); return () => window.clearTimeout(t) }, [notice])
  const runStep = async (stepId: string, action: 'confirm' | 'skip' | 'revise' | 'reopen', text?: string) => {
    if (!project) return
    const r = await window.simon.steps.action(project.id, stepId, action, text)
    if (!r.ok) setNotice(stepError(r.error))
    await refresh()
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'b') setNavOpen((o) => !o)
      if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); dictation.toggle() }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [dictation.toggle])
  const chat = useChat(() => { void refresh() })
  const inbox = useInbox(chat.approvals, chat.tick)
  const [settings, setSettings] = useState<Settings>({ workspaceId: 'altio', theme: 'dark', soundPack: 'soft', speakReplies: false, introDone: true, lockOnClose: true })
  useEffect(() => { void window.simon.settings.get().then(setSettings) }, [workspace.id])
  useEffect(() => { document.documentElement.dataset.theme = settings.theme }, [settings.theme])
  const changeSettings = async (p: Partial<Settings>) => setSettings(await window.simon.settings.set(p))
  const approvalCount = chat.approvals.length
  useEffect(() => { if (approvalCount) playSound(settings.soundPack, 'ask') }, [approvalCount])
  useEffect(() => window.simon.chat.onEvent((e) => {
    if (e.type !== 'done') return
    playSound(settings.soundPack, 'done')
    if (settings.speakReplies) void window.simon.sessions.get(e.sessionId).then((x) => { const last = x?.messages.at(-1); if (!x?.mission && last?.role === 'assistant') speak(last.text, workspace.voiceId) })
  }), [settings, workspace.voiceId])
  // The app moves you to the next agent when a plan is approved or a stage is finished.
  useEffect(() => window.simon.chat.onEvent((e) => {
    if (e.type === 'dashboard') { setDashboard(true); return }
    if (e.type === 'mission') { setNotice(e.text); void refresh(); return }
    if (e.type !== 'handover') return
    setNotice(e.text); setActiveId(e.projectId)
    void refresh().then(() => { if (e.sessionId && e.agentId) { setPanelOpen(false); setView({ kind: 'session', id: e.sessionId, agentId: e.agentId }) } })
  }), [refresh, setActiveId])
  const sessionId = view.kind === 'session' ? view.id : null
  const talkTo = view.kind === 'session' ? view.agentId : 'master'
  const [skills, setSkills] = useState<{ name: string; summary: string }[]>([])
  const [skill, setSkill] = useState<string | null>(null)
  useEffect(() => { void window.simon.skills.list(talkTo).then(setSkills) }, [talkTo, workspace.id, view.kind])
  useEffect(() => { setSkill(null); if (sessionId) void window.simon.sessions.get(sessionId).then((x) => setSkill(x?.skill ?? null)) }, [sessionId, workspace.id])
  useEffect(() => { if (sessionId) void window.simon.sessions.get(sessionId).then((x) => setSkill(x?.skill ?? null)) }, [chat.tick])
  const chooseSkill = (name: string | null): void => { setSkill(name); if (sessionId) void window.simon.skills.choose(sessionId, name) }
  // Pressing send while recording finishes the words first, then sends.
  const sendAfter = useRef(false)
  const send = async () => {
    if (dictation.state !== 'idle') { sendAfter.current = true; dictation.stop(); return }
    const text = draft.trim()
    if (!text) return
    setDraft('')
    let id = sessionId
    if (!id) { // from the board, talk to the master brain about the current project
      const x = await window.simon.sessions.create('master', project?.id ?? null)
      id = x.id; if (skill) await window.simon.skills.choose(id, skill); await refresh(); setView({ kind: 'session', id, agentId: 'master' })
    }
    void chat.send(id, text)
  }
  useEffect(() => { if (dictation.state === 'idle' && sendAfter.current) { sendAfter.current = false; void send() } }, [dictation.state, draft])
  const attach = async () => {
    const paths = await window.simon.attach(project?.id ?? null)
    if (paths.length) setDraft((d) => appendText(d, paths.map((p) => `Attached file: ${p}`).join(' ')))
  }
  const board = useMemo(() => deriveBoard(project, workspace.agents), [project, workspace.agents])
  const closePanel = useCallback(() => setPanelOpen(false), [])
  const navW = navOpen ? 244 : 64
  const railW = railWide ? 520 : 300
  const active = view.kind === 'session' ? view.agentId : panelOpen ? panelAgent : null

  return (
    <div className={s.app}>
      <header className={s.top}>
        <div className={s.brand} style={{ width: navW }}><span className={s.logo} />Simon</div>
        <div className={s.center}>
          <button className={s.search}><Icon name="search" size={16} /><span>Search, or ask the master brain</span><kbd>Ctrl K</kbd></button>
        </div>
        <div className={s.right} style={{ width: railW }}>
          <div className={s.profileWrap}>
            <button className={s.profile} title="Account" aria-haspopup="menu" aria-expanded={profileMenu} onClick={() => setProfileMenu(!profileMenu)}><span className={s.avatar}>{user.slice(0, 1).toUpperCase()}</span><span>{user}</span><Icon name="chevronDown" size={14} /></button>
            {profileMenu && <div className={s.profileMenu} role="menu">
              <button role="menuitem" onClick={() => { setProfileMenu(false); setView({ kind: 'page', page: 'Settings' }); setPanelOpen(false) }}><Icon name="settings" size={15} /> Settings</button>
              <button role="menuitem" onClick={onLock}><Icon name="lock" size={15} /> Lock now</button>
            </div>}
          </div>
          <button className={`${s.circle} ${voiceOn ? s.voiceOn : ''}`} aria-pressed={voiceOn} aria-label="Voice activation" title="Voice activation (Ctrl+Space)" onClick={dictation.toggle} disabled={dictation.state === 'transcribing'}><Icon name="voice" size={19} /></button>
        </div>
      </header>
      <div className={s.body}>
        <LeftNav open={navOpen} onToggle={() => setNavOpen(!navOpen)} onAddAgent={() => setAdding(true)} active={active}
          onNewProject={() => setNewProject(true)} inboxCount={inbox.length}
          page={view.kind === 'page' ? view.page : view.kind === 'board' ? 'Home' : ''} onPage={(page) => { setView({ kind: 'page', page }); setPanelOpen(false) }}
          onAgent={(n) => { setPanelOpen(!(panelOpen && panelAgent === n)); setPanelAgent(n) }} onHome={() => { setView({ kind: 'board' }); setPanelOpen(false) }} />
        <main className={s.main}>
          <div className={`${s.glow} ${glow ? s.glowOn : ''}`} />
          {view.kind === 'page' ? (
            view.page === 'Projects' ? <ProjectsPage onNew={() => setNewProject(true)} onOpen={(id) => { setActiveId(id); setTab('Board'); setView({ kind: 'board' }) }} />
              : view.page === 'Inbox' ? <InboxPage items={inbox} onOpen={(i) => { if (i.projectId) { setActiveId(i.projectId); setTab('Board'); setView({ kind: 'board' }) } else if (i.sessionId) { setView({ kind: 'session', id: i.sessionId, agentId: i.agentId ?? 'master' }) } }} />
              : view.page === 'Settings' ? <SettingsPage settings={settings} onSettings={(x) => void changeSettings(x)} onFramework={() => setView({ kind: 'page', page: 'Framework' })} />
              : view.page === 'Analytics' ? <AnalyticsPage limits={chat.limits} onDashboard={() => setDashboard(true)} />
              : view.page === 'Framework' ? <FrameworkPage onBack={() => setView({ kind: 'board' })} onOpenAgent={(id) => setView({ kind: 'agent', agentId: id })} />
              : <div className={s.head}><h1>{view.page}</h1><span>Not built yet.</span></div>
          ) : view.kind === 'agent' ? <AgentSettings agentId={view.agentId} onBack={() => setView({ kind: 'page', page: 'Framework' })} onRemoved={() => setView({ kind: 'page', page: 'Framework' })} />
          : view.kind === 'board' ? <>
            <div className={s.head}><h1>{project?.name ?? workspace.name}</h1>
              {project?.hasPlan && <span>{board.progress.pct}% · {board.progress.done} of {board.progress.total - board.progress.skipped} steps · stage {board.progress.stage} of {board.progress.stages}</span>}
              <div className={s.btns}>
                {project && project.type === 'lead' && <button className={s.ghost} style={{ width: 'auto', borderRadius: 999, padding: '0 14px' }} title="Make a delivery project from this lead" onClick={async () => { const r = await window.simon.convertProject(project.id); if (r.ok && r.value) { await refresh(); setActiveId(r.value.id); setDraft('Plan the delivery of this signed project from its brief.'); setNotice('Delivery project created from the lead.') } }}>Start delivery project</button>}
                {project && <button className={s.ghost} style={{ width: 'auto', borderRadius: 999, padding: '0 14px' }} title="Move this project to another workspace" onClick={() => setMoving(true)}>Move</button>}
                <button className={`${s.ghost} ${hideDone ? s.on : ''}`} title={hideDone ? 'Show finished steps' : 'Hide finished steps'} aria-label="Filter" aria-pressed={hideDone} onClick={() => setHideDone(!hideDone)}><Icon name="filter" size={17} /></button>
                <button className={s.add} title="Add step" aria-label="Add step" disabled={!project} onClick={() => setAddingStep(true)}><Icon name="plus" size={20} stroke={2.8} /></button>
              </div></div>
            <div className={s.tabs} role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? s.tabOn : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
            {!ready ? null : !project ? <EmptyState kind="no-project" onNew={() => setNewProject(true)} />
              : tab !== 'Board' ? <ProjectTab tab={tab} projectId={project.id} onOpenSession={(id, agentId) => setView({ kind: 'session', id, agentId })} />
              : !project.hasPlan ? <EmptyState kind="no-plan" onNew={() => setNewProject(true)} />
              : <Board columns={board.columns} hideDone={hideDone} onStep={(id, action) => { if (action === 'skip' || action === 'revise') setAsk({ stepId: id, action }); else void runStep(id, action) }} />}
          </> : <SessionView sessionId={view.id} version={chat.tick} streaming={chat.streams[view.id] ?? null} liveSkills={chat.skills[view.id] ?? []} onFresh={async () => { const r = await window.simon.chat.fresh(view.id); if (r.ok && r.session) { await refresh(); setView({ kind: 'session', id: r.session.id, agentId: r.session.agentId }) } else setNotice('Could not write the handoff note.') }} onBack={() => setView({ kind: 'board' })} />}
          <CommandBar skills={skills} skill={skill} onSkill={chooseSkill} onHover={setGlow} draft={draft} onDraft={setDraft} onSend={send} voice={dictation.state} preview={dictation.preview} levels={dictation.levels} secondsLeft={dictation.left} canExtend={dictation.canExtend} onExtend={dictation.extend} onAttach={() => void attach()} error={dictation.error ?? (chat.error ? `ENGINE:${chat.error}` : null)} onVoice={dictation.toggle} running={sessionId !== null && sessionId in chat.streams} onStop={() => sessionId && chat.stop(sessionId)}
            placeholder={view.kind === 'session' ? 'Reply' : 'Ask, or tell the master brain what to do'} />
        </main>
        <RightRail expanded={railWide} onToggle={() => setRailWide(!railWide)} approval={chat.approvals[0] ? { id: chat.approvals[0].id, agentName: chat.approvals[0].agentName, title: chat.approvals[0].title, detail: chat.approvals[0].detail } : null} onApproval={chat.respond} limits={chat.limits}
          onOpenSession={(id, agentId) => { setView({ kind: 'session', id, agentId }); setPanelOpen(false) }} />
      </div>
      <AgentPanel agentId={panelAgent} open={panelOpen} left={navW} onClose={closePanel} onSettings={(id) => { setPanelOpen(false); setView({ kind: 'agent', agentId: id }) }}
        onOpenSession={(id) => { setView({ kind: 'session', id, agentId: panelAgent }); setPanelOpen(false) }}
        onNewSession={async (agentId) => { const x = await window.simon.sessions.create(agentId, project?.id ?? null); await refresh(); setView({ kind: 'session', id: x.id, agentId }); setPanelOpen(false) }} />
      {newProject && <NewProjectModal open={projects.length} limit={workspace.projectLimit} onClose={() => setNewProject(false)} onCreate={async (n) => { await createProject(n); setNewProject(false); setView({ kind: 'board' }) }} />}
      {notice && <div className={s.notice} role="status">{notice}</div>}
      {ask && <TextDialog title={ask.action === 'skip' ? `Skip ${ask.stepId}` : `Revise ${ask.stepId}`} hint={ask.action === 'skip' ? 'A skip needs a reason. It is kept in the history.' : 'What should change? The agent sees this note.'} placeholder={ask.action === 'skip' ? 'Reason' : 'Note'} confirm={ask.action === 'skip' ? 'Skip step' : 'Save note'}
        onClose={() => setAsk(null)} onSubmit={(t) => { void runStep(ask.stepId, ask.action, t); setAsk(null) }} />}
      {moving && project && <MoveProjectModal project={project} onClose={() => setMoving(false)} onMoved={async (to) => { setMoving(false); await refresh(); setNotice(`${project.name} moved to ${to}.`) }} />}
      {addingStep && project && <AddStepModal agents={workspace.agents.filter((a) => a.id !== 'master')} onClose={() => setAddingStep(false)}
        onAdd={async (agentId, title, required) => { const r = await window.simon.steps.add(project.id, agentId, title, required); if (!r.ok) setNotice(stepError(r.error)); await refresh(); setAddingStep(false) }} />}
      {adding && <AddAgentModal leads={workspace.agents.filter((a) => a.kind === 'lead')} onClose={() => setAdding(false)} onAdd={async (n, icon, role, opts) => { await window.simon.agents.add(n, icon, role, opts); await refresh(); setAdding(false) }} />}
      {dashboard && <DashboardModal onClose={() => setDashboard(false)} />}
    </div>
  )
}
