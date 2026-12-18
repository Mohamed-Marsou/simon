import { projects, agents } from '../data/sample'
import { Icon, Ring, type UiIcon } from './icons/Icon'
import s from './LeftNav.module.scss'

const nav: [UiIcon, string, string][] = [['home', 'Home', ''], ['folder', 'Projects', '7'], ['inbox', 'Inbox', '2'], ['analytics', 'Analytics', ''], ['plug', 'Connectors', '3']]

export function LeftNav({ open, onToggle, onAddAgent }: { open: boolean; onToggle: () => void; onAddAgent: () => void }) {
  if (!open) return (
    <nav className={`${s.nav} ${s.rail}`}>
      <button className={s.toggle} onClick={onToggle} title="Open sidebar (Ctrl+B)"><Icon name="sidebar" /></button>
      <span className={s.dot} />
      {nav.map(([i, n]) => <button key={n} title={n} className={n === 'Home' ? s.sel : ''}><Icon name={i} /></button>)}
      <i className={s.sep} />
      <button title="Master brain"><Icon name="master" /></button>
      {agents.map((a) => <button key={a.name} title={a.name} className={a.name === 'Skeptic' ? s.sel : ''}><Icon agent={a.icon} /></button>)}
      <div className={s.grow} />
      <button title="Settings" className={s.settingsRail}><Icon name="settings" /></button>
    </nav>
  )
  return (
    <nav className={s.nav}>
      <div className={s.head}>
        <span className={s.ws}><span className={s.dot} /> Altio</span>
        <button className={s.toggle} onClick={onToggle} title="Collapse sidebar (Ctrl+B)"><Icon name="sidebar" /></button>
      </div>
      <div className={s.scrollArea}>
      {nav.map(([i, n, c]) => <button key={n} className={n === 'Home' ? s.sel : ''}><Icon name={i} />{n}<small>{c}</small></button>)}
      <h5>Projects <button className={s.mini} title="New project"><Icon name="plus" size={14} /></button></h5>
      {projects.map((p, i) => <button key={p.name} className={i === 0 ? s.sel : ''}><Ring pct={p.pct} />{p.name}<small>{p.pct}</small></button>)}
      <h5>Agents <button className={s.mini} title="Add agent" onClick={onAddAgent}><Icon name="plus" size={14} /></button></h5>
      <button className={s.master}><span className={s.tile}><Icon name="master" size={16} /></span>Master brain</button>
      {agents.map((a) => <button key={a.name} className={a.name === 'Skeptic' ? s.sel : ''}><span className={s.tile}><Icon agent={a.icon} size={16} /></span>{a.name}<small>{a.count}</small></button>)}
      </div>
      <button className={s.settings}><Icon name="settings" />Settings</button>
    </nav>
  )
}
