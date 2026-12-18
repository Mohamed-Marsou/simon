import { Icon } from './icons/Icon'
import s from './RightRail.module.scss'

const days = [['Mon', 2.5, 41], ['Tue', 3.5, 55], ['Wed', 1.5, 22], ['Thu', 4, 62], ['Fri', 2, 30], ['Sat', .5, 8], ['Sun', .5, 6]] as const
const byAgent = [['Scout', 5.5, 40], ['Skeptic', 4.5, 30], ['Master brain', 2.5, 18], ['Brand', 1.2, 8], ['Designer', .8, 6]] as const
const stages = [['Discover', 100], ['Validate', 62], ['Brand', 0], ['Design', 0], ['Architecture', 0], ['Build', 0], ['Quality', 0], ['Launch', 0]] as const
const projs = [['Clinic website', 15, '6.1 h'], ['Halfway café', 85, '4.0 h'], ['Theo Hartley', 70, '2.8 h'], ['Ibn Battouta', 55, '1.6 h']] as const

function Meter({ label, v, note }: { label: string; v: number; note: string }) {
  return <><div className={s.h}><b>{label}</b><b>{v}%</b></div><div className={s.meter}><i style={{ width: `${v}%` }} /></div><small>{note}</small></>
}

export function RightRail({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const max = Math.max(...days.map((d) => d[1]))
  return (
    <aside className={`${s.rail} ${expanded ? s.wide : ''}`}>
      <div className={s.bar}>
        <span>{expanded ? 'Overview' : 'Summary'}</span>
        <button onClick={onToggle} title={expanded ? 'Shrink panel' : 'Expand for more detail'}><Icon name={expanded ? 'shrink' : 'expand'} size={16} /></button>
      </div>
      <div className={s.scroll}>
        <div className={s.card}><div className={s.h}><span className={s.tag}><Icon name="master" size={15} /> MASTER BRAIN</span><span>Altio</span></div>
          <div className={s.seg}>{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < 5 ? s.on : i < 7 ? s.warnSeg : ''} />)}</div>
          <div className={s.h}><small>7 open projects</small><small>healthy limit 5</small></div>
          <p>Another project will delay the clinic site. Review what is open before adding more.</p></div>
        <div className={`${s.card} ${s.ask}`}><div className={s.warnText}>Needs your OK</div><b>Skeptic wants to search the web</b>
          <code>dental clinic online booking adoption</code>
          <div className={s.two}><button className={s.primary}>Allow</button><button>Deny</button></div></div>
        <div className={s.card}><div className={s.h}><span>USAGE</span><span>Pro</span></div>
          <Meter label="5-hour limit" v={4} note="Resets in 4h 53m" /><Meter label="Weekly limit" v={11} note="Resets in 5 days" />
          {expanded && <><Meter label="Sonnet weekly" v={7} note="Resets in 5 days" /><Meter label="Memory, this session" v={12} note="Handoff at 70%" /></>}</div>
        <div className={s.card}><div className={s.h}><span>THIS WEEK</span></div>
          <div className={s.h}><div><small>Hours</small><div className={s.big}>14.5</div></div><div><small>Tokens</small><div className={s.big}>212k</div></div></div></div>
        {expanded && <>
          <div className={s.card}><div className={s.h}><span>HOURS PER DAY</span><span>14.5 h</span></div>
            <div className={s.cols}>{days.map(([d, h]) => <div key={d}><i style={{ height: `${(h / max) * 100}%` }} /><small>{d}</small></div>)}</div></div>
          <div className={s.card}><div className={s.h}><span>HOURS PER AGENT</span></div>
            {byAgent.map(([a, h, w]) => <div key={a} className={s.line}><span>{a}</span><div className={s.meter}><i style={{ width: `${w * 2}%` }} /></div><small>{h} h</small></div>)}</div>
          <div className={s.card}><div className={s.h}><span>PROJECTS</span><span>4 shown</span></div>
            {projs.map(([n, p, h]) => <div key={n} className={s.line}><span>{n}</span><div className={s.meter}><i style={{ width: `${p}%` }} /></div><small>{p}% · {h}</small></div>)}</div>
          <div className={s.card}><div className={s.h}><span>FRAMEWORK · CLINIC WEBSITE</span><span>stage 2 of 8</span></div>
            {stages.map(([n, p]) => <div key={n} className={s.line}><span>{n}</span><div className={s.meter}><i style={{ width: `${p}%` }} /></div><small>{p}%</small></div>)}</div>
          <div className={s.card}><div className={s.h}><span>NUMBERS</span></div>
            <div className={s.stats}>{[['Steps done', '17 / 111'], ['Skipped', '1'], ['Sessions', '9'], ['Handoffs', '2'], ['Avg memory', '24%'], ['Total hours', '14.5']].map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div></div>
        </>}
        <div className={s.card}><div className={s.h}><span>CONNECTORS</span><span>3 of 4</span></div>
          {[['Figma', '2 h ago'], ['GitHub', '5 min ago'], ['Drive', 'yesterday'], ['Vercel', 'not connected']].map(([n, t]) =>
            <div key={n} className={s.h}><span className={s.cn}><i className={t === 'not connected' ? s.off : ''} /> {n}</span><small>{t}</small></div>)}</div>
      </div>
    </aside>
  )
}
