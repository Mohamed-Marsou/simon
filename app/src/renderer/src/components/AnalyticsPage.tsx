import { useEffect, useState } from 'react'
import { useAppData } from '../data/AppData'
import { deriveBoard } from '../lib/board'
import { untilReset } from '../lib/text'
import type { Limits } from '../hooks/useChat'
import { TimeStats } from './TimeStats'
import s from './AnalyticsPage.module.scss'

const k = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

function Rows({ rows, empty }: { rows: { name: string; value: number; label: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className={s.dim}>{empty}</p>
  return <>{rows.map((r) => <div key={r.name} className={s.row}><span>{r.name}</span><div className={s.meter}><i style={{ width: `${(r.value / max) * 100}%` }} /></div><b>{r.label}</b></div>)}</>
}

export function AnalyticsPage({ limits, onDashboard }: { limits: Limits; onDashboard: () => void }) {
  const { workspace, projects, sessions, refresh } = useAppData()
  const [daily, setDaily] = useState<Record<string, number>>({})
  useEffect(() => { void window.simon.usage().then(setDaily) }, [sessions])
  const tokens = (list: typeof sessions): number => list.reduce((n, x) => n + x.tokens.input + x.tokens.output, 0)
  const boards = projects.map((p) => ({ p, pr: deriveBoard(p, workspace.agents).progress }))
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000))
  const perDay = days.map((d) => ({ d, t: daily[d.toLocaleDateString('en-CA')] ?? 0 }))
  const maxDay = Math.max(1, ...perDay.map((x) => x.t))
  const by = (name: string, t: number) => ({ name, value: t, label: k(t) })
  return (
    <div className={s.page}>
      <div className={s.head}><h1>Analytics</h1><button className={s.dash} onClick={onDashboard}>Make the dashboard report</button></div>
      <div className={s.tiles}>
        <div><small>Tokens used</small><b>{k(tokens(sessions))}</b></div>
        <div><small>Sessions</small><b>{sessions.length}</b></div>
        <div><small>Projects</small><b>{projects.length}</b></div>
        <div><small>Steps done</small><b>{boards.reduce((n, x) => n + x.pr.done, 0)}</b></div>
      </div>
      <TimeStats onImported={refresh} />
      <section><h3>Plan limits</h3>
        <Rows empty="They appear after the next reply." rows={(['five_hour', 'seven_day'] as const).flatMap((kind) => { const l = limits[kind]; return l ? [{ name: `${kind === 'five_hour' ? '5-hour' : 'Weekly'} · ${untilReset(l.resetsAt)}`, value: l.utilization, label: `${Math.round(l.utilization)}%` }] : [] })} /></section>
      <section><h3>Tokens, last 14 days</h3>
        <div className={s.days}>{perDay.map(({ d, t }) => <div key={d.toISOString()} title={`${d.toLocaleDateString('en-GB')}: ${k(t)}`}><i style={{ height: `${(t / maxDay) * 100}%` }} /><small>{d.getDate()}</small></div>)}</div>
        </section>
      <section><h3>Tokens per agent</h3><Rows empty="No sessions yet." rows={workspace.agents.map((a) => by(a.name, tokens(sessions.filter((x) => x.agentId === a.id)))).filter((r) => r.value > 0).sort((a, b) => b.value - a.value)} /></section>
      <section><h3>Tokens per project</h3><Rows empty="No sessions yet." rows={projects.map((p) => by(p.name, tokens(sessions.filter((x) => x.projectId === p.id)))).filter((r) => r.value > 0).sort((a, b) => b.value - a.value)} /></section>
      <section><h3>Project progress</h3><Rows empty="No projects yet." rows={boards.map(({ p, pr }) => ({ name: p.name, value: pr.pct, label: `${pr.pct}%` }))} /></section>
    </div>
  )
}
