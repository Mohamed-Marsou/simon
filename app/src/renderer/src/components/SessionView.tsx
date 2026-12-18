import { agents, messagesFor } from '../data/sample'
import { Icon } from './icons/Icon'
import s from './SessionView.module.scss'

export function SessionView({ agent, title, sent, onBack }: { agent: string; title: string; sent: string[]; onBack: () => void }) {
  const master = agent === 'Master brain'
  const meta = agents.find((a) => a.name === agent)
  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <button className={s.back} onClick={onBack} title="Back to board"><Icon name="back" size={18} /></button>
        <span className={`${s.tile} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={20} /> : <Icon agent={meta?.icon} size={19} />}</span>
        <div><h2>{title}</h2><small>{agent} · Clinic website · memory 12%</small></div>
      </div>
      <div className={s.feed}>
        {messagesFor(agent).map((m, i) => m.who === 'tool'
          ? <div key={i} className={s.tool}><Icon name="search" size={14} />{m.text}</div>
          : <div key={i} className={`${s.msg} ${m.who === 'user' ? s.user : ''}`}>
              {m.who === 'agent' && <span className={`${s.av} ${master ? s.masterTile : ''}`}>{master ? <Icon name="master" size={16} /> : <Icon agent={meta?.icon} size={16} />}</span>}
              <div className={s.bubble}>{m.chip && <span className={s.chip}>{m.chip}</span>}<p>{m.text}</p></div>
            </div>)}
        {sent.map((t, i) => <div key={`u${i}`} className={`${s.msg} ${s.user}`}><div className={s.bubble}><p>{t}</p></div></div>)}
      </div>
    </div>
  )
}
