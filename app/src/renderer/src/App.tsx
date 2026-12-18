import { useEffect, useState } from 'react'
import { LeftNav } from './components/LeftNav'
import { RightRail } from './components/RightRail'
import { Board } from './components/Board'
import { CommandBar } from './components/CommandBar'
import { AddAgentModal } from './components/AddAgentModal'
import { Icon } from './components/icons/Icon'
import s from './App.module.scss'

export function App(): JSX.Element {
  const [navOpen, setNavOpen] = useState(true)
  const [railWide, setRailWide] = useState(false)
  const [glow, setGlow] = useState(false)
  const [sound, setSound] = useState(false)
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.ctrlKey && e.key.toLowerCase() === 'b') setNavOpen((o) => !o) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <div className={s.app}>
      <header className={s.top}>
        <span className={s.crumb}>Altio <i>/</i> Projects <i>/</i> <b>Clinic website</b></span>
        <button className={s.search}><Icon name="search" size={16} /><span>Search, or ask the master brain</span><kbd>Ctrl K</kbd></button>
        <div className={s.right}>
          <button className={s.profile} title="Profile"><span className={s.avatar}>M</span><span>MTM</span><Icon name="chevronDown" size={14} /></button>
          <button className={`${s.sound} ${sound ? s.soundOn : ''}`} onClick={() => setSound(!sound)} aria-pressed={sound}
            title={sound ? 'Wake phrase on: listening for "Hey Simon"' : 'Wake phrase off'}>
            <Icon name={sound ? 'speakerOn' : 'speakerOff'} size={20} />
          </button>
        </div>
      </header>
      <div className={s.body}>
        <LeftNav open={navOpen} onToggle={() => setNavOpen(!navOpen)} onAddAgent={() => setAdding(true)} />
        <main className={s.main}>
          <div className={`${s.glow} ${glow ? s.glowOn : ''}`} />
          <div className={s.head}><h1>Clinic website</h1><span>15% · 17 of 111 steps · stage 2 of 8</span>
            <div className={s.btns}>
              <button className={s.ghost}><Icon name="filter" size={16} />Filter</button>
              <button className={s.add}><Icon name="plus" size={16} />Add step</button>
            </div></div>
          <div className={s.tabs}>{['Board', 'Timeline', 'Sessions', 'Notes'].map((t, i) => <span key={t} className={i === 0 ? s.tabOn : ''}>{t}</span>)}</div>
          <Board />
          <CommandBar onHover={setGlow} />
        </main>
        <RightRail expanded={railWide} onToggle={() => setRailWide(!railWide)} />
      </div>
      {adding && <AddAgentModal onClose={() => setAdding(false)} />}
    </div>
  )
}
