import { useState } from 'react'
import { Icon, type UiIcon } from './icons/Icon'
import s from './Gate.module.scss'

const SLIDES: { icon: UiIcon; title: string; text: string; points: string[] }[] = [
  { icon: 'master', title: 'Meet Simon', text: 'Simon is a command centre for agents. One master brain plans the work. Specialist agents do it, one step at a time. You stay in charge.', points: ['Master brain: plans and tracks everything', 'Agents: each one owns a kind of work', 'You: approve, revise or skip every step'] },
  { icon: 'chat', title: 'Start with a conversation', text: 'Tell the master brain what you want to make. It asks a few questions, then proposes a plan.', points: ['Nothing starts until you approve the plan', 'Ask it to send an agent to research while you work elsewhere', 'Ask "where are we?" any time. It answers from your files, free'] },
  { icon: 'folder', title: 'Work step by step', text: 'Every project has a board with a checklist per agent. You confirm each step. When an agent finishes its stage, the next one opens by itself.', points: ['Each agent leaves a short summary and a full report', 'Every project has an INDEX.md so agents find things fast', 'Open the Files tab to read everything'] },
  { icon: 'voice', title: 'Talk or type', text: 'Press the voice button or Ctrl+Space and speak. Your words appear as you talk, for up to three minutes.', points: ['Speech is turned into text on this computer', 'Add client names under Settings so they are spelled right', 'Attach files with the plus button'] },
  { icon: 'lock', title: 'Safe by design', text: 'Your data is encrypted on this computer and locked behind your password. Agents can only read inside Simon, and they ask before risky actions.', points: ['Closing the window keeps agents working in the tray', 'Quit from the tray icon', 'Keep your recovery key safe'] },
  { icon: 'settings', title: 'Make it yours', text: 'Click the gear on any agent to change its instructions, icon, files and what it reads. Workspaces hold separate frameworks, so you can add your own.', points: ['Altio framework is ready to use', 'Create more workspaces from a template or a blank one', 'Replay this intro any time from Settings'] }
]

export function Intro({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const slide = SLIDES[i]
  const last = i === SLIDES.length - 1
  return (
    <div className={s.page} role="dialog" aria-label="Introduction">
      <div className={`${s.card} ${s.wide}`}>
        <div className={s.step}>{SLIDES.map((_, n) => <i key={n} className={n === i ? s.on : n < i ? s.past : ''} />)}</div>
        <span className={s.introIcon}><Icon name={slide.icon} size={34} /></span>
        <h2>{slide.title}</h2>
        <p className={s.lead}>{slide.text}</p>
        <ul className={s.points}>{slide.points.map((p) => <li key={p}><Icon name="check" size={15} />{p}</li>)}</ul>
        <div className={s.row}>
          {i > 0 ? <button className={s.link} onClick={() => setI(i - 1)}>Back</button> : <button className={s.link} onClick={onDone}>Skip</button>}
          <button className={s.primary} onClick={() => (last ? onDone() : setI(i + 1))}>{last ? 'Start using Simon' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}
