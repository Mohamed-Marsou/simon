import s from './RightRail.module.scss'

export function RightRail() {
  return (
    <aside className={s.rail}>
      <div className={s.card}><div className={s.h}><span>MASTER BRAIN</span><span>Altio</span></div>
        <div className={s.seg}>{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < 5 ? s.on : i < 7 ? s.warnSeg : ''} />)}</div>
        <div className={s.h}><small>7 open projects</small><small>healthy limit 5</small></div>
        <p>Another project will delay the clinic site. Review what is open before adding more.</p></div>
      <div className={`${s.card} ${s.ok}`}><div className={s.warnText}>Needs your OK</div><b>Skeptic wants to search the web</b>
        <code>dental clinic online booking adoption</code>
        <div className={s.two}><button className={s.primary}>Allow</button><button>Deny</button></div></div>
      <div className={s.card}><div className={s.h}><span>USAGE</span><span>Pro</span></div>
        <div className={s.h}><b>5-hour limit</b><b>4%</b></div><div className={s.meter}><i style={{ width: '4%' }} /></div><small>Resets in 4h 53m</small>
        <div className={s.h}><b>Weekly limit</b><b>11%</b></div><div className={s.meter}><i style={{ width: '11%' }} /></div><small>Resets in 5 days</small></div>
      <div className={s.card}><div className={s.h}><span>THIS WEEK</span></div>
        <div className={s.h}><div><small>Hours</small><div className={s.big}>14.5</div></div><div><small>Tokens</small><div className={s.big}>212k</div></div></div></div>
      <div className={s.card}><div className={s.h}><span>CONNECTORS</span><span>3 of 4</span></div>
        {[['Figma', '2 h ago'], ['GitHub', '5 min ago'], ['Drive', 'yesterday'], ['Vercel', 'not connected']].map(([n, t]) =>
          <div key={n} className={s.h}><span>● {n}</span><small>{t}</small></div>)}</div>
    </aside>
  )
}
