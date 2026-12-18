import { useEffect, useState } from 'react'
import { LeftNav } from './components/LeftNav'
import { RightRail } from './components/RightRail'
import { Board } from './components/Board'
import { CommandBar } from './components/CommandBar'
import s from './App.module.scss'

export function App(): JSX.Element {
  const [navOpen, setNavOpen] = useState(true)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.ctrlKey && e.key.toLowerCase() === 'b') setNavOpen((o) => !o) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <div className={s.app}>
      <header className={s.top}>
        <button onClick={() => setNavOpen(!navOpen)} aria-label="Toggle sidebar">▯</button>
        <span className={s.crumb}>Altio / Projects / <b>Clinic website</b></span>
        <div className={s.search}>Search, or ask the master brain <kbd>Ctrl K</kbd></div>
        <span className={s.wake}>● Wake phrase off</span>
      </header>
      <div className={s.body}>
        <LeftNav open={navOpen} />
        <main className={s.main}>
          <div className={s.head}><h1>Clinic website</h1><span>15% · 17 of 111 steps · stage 2 of 8</span>
            <div className={s.btns}><button>Filter</button><button>+ Add step</button></div></div>
          <div className={s.tabs}>{['Board', 'Timeline', 'Sessions', 'Notes'].map((t, i) => <span key={t} className={i === 0 ? s.tabOn : ''}>{t}</span>)}</div>
          <Board />
          <CommandBar />
        </main>
        <RightRail />
      </div>
    </div>
  )
}
