import { useCallback, useEffect, useState } from 'react'
import { LeftNav } from './components/LeftNav'
import { RightRail } from './components/RightRail'
import { Board } from './components/Board'
import { CommandBar } from './components/CommandBar'
import { AddAgentModal } from './components/AddAgentModal'
import { AgentPanel } from './components/AgentPanel'
import { SessionView } from './components/SessionView'
import { Icon } from './components/icons/Icon'
import s from './App.module.scss'

type View = { kind: 'board' } | { kind: 'session'; agent: string; title: string }

export function App(): JSX.Element {
  const [navOpen, setNavOpen] = useState(true)
  const [railWide, setRailWide] = useState(false)
  const [glow, setGlow] = useState(false)
  const [sound, setSound] = useState(false)
  const [voiceMode, setVoiceMode] = useState(false)
  const [adding, setAdding] = useState(false)
  const [panelAgent, setPanelAgent] = useState('Master brain')
  const [panelOpen, setPanelOpen] = useState(false)
  const [view, setView] = useState<View>({ kind: 'board' })

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.ctrlKey && e.key.toLowerCase() === 'b') setNavOpen((o) => !o) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  const closePanel = useCallback(() => setPanelOpen(false), [])
  const navW = navOpen ? 244 : 64
  const railW = railWide ? 520 : 300
  const active = view.kind === 'session' ? view.agent : panelOpen ? panelAgent : null

  return (
    <div className={s.app}>
      <header className={s.top}>
        <div className={s.brand} style={{ width: navW }}><span className={s.logo} />Simon</div>
        <div className={s.center}>
          <button className={s.search}><Icon name="search" size={16} /><span>Search, or ask the master brain</span><kbd>Ctrl K</kbd></button>
        </div>
        <div className={s.right} style={{ width: railW }}>
          <button className={s.profile} title="Profile"><span className={s.avatar}>M</span><span>MTM</span><Icon name="chevronDown" size={14} /></button>
          <button className={`${s.circle} ${voiceMode ? s.voiceOn : ''}`} aria-pressed={voiceMode} title="Talk" onClick={() => setVoiceMode(!voiceMode)}><Icon name="voice" size={19} /></button>
          <button className={`${s.sound} ${sound ? s.soundOn : ''}`} onClick={() => setSound(!sound)} aria-pressed={sound}
            title={sound ? 'Wake phrase on: listening for "Hey Simon"' : 'Wake phrase off'}>
            <Icon name={sound ? 'speakerOn' : 'speakerOff'} size={20} />
          </button>
        </div>
      </header>
      <div className={s.body}>
        <LeftNav open={navOpen} onToggle={() => setNavOpen(!navOpen)} onAddAgent={() => setAdding(true)} active={active}
          onAgent={(n) => { setPanelAgent(n); setPanelOpen(true) }} onHome={() => { setView({ kind: 'board' }); setPanelOpen(false) }} />
        <main className={s.main}>
          <div className={`${s.glow} ${glow ? s.glowOn : ''}`} />
          {view.kind === 'board' ? <>
            <div className={s.head}><h1>Clinic website</h1><span>15% · 17 of 111 steps · stage 2 of 8</span>
              <div className={s.btns}>
                <button className={s.ghost} title="Filter" aria-label="Filter"><Icon name="filter" size={17} /></button>
                <button className={s.add} title="Add step" aria-label="Add step"><Icon name="addTask" size={18} /></button>
              </div></div>
            <div className={s.tabs}>{['Board', 'Timeline', 'Sessions', 'Notes'].map((t, i) => <span key={t} className={i === 0 ? s.tabOn : ''}>{t}</span>)}</div>
            <Board />
          </> : <SessionView agent={view.agent} title={view.title} onBack={() => setView({ kind: 'board' })} />}
          <CommandBar onHover={setGlow} voiceMode={voiceMode} onVoice={() => setVoiceMode(!voiceMode)}
            placeholder={view.kind === 'session' ? `Reply to ${view.agent}` : 'Ask, or tell the master brain what to do'} />
        </main>
        <RightRail expanded={railWide} onToggle={() => setRailWide(!railWide)} />
      </div>
      <AgentPanel agent={panelAgent} open={panelOpen} left={navW} onClose={closePanel}
        onOpenSession={(agent, _id, title) => { setView({ kind: 'session', agent, title }); setPanelOpen(false) }} />
      {adding && <AddAgentModal onClose={() => setAdding(false)} />}
    </div>
  )
}
