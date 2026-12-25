import { useEffect, useState } from 'react'
import { hours, type Stats } from '@shared/history'
import { useAppData } from '../data/AppData'
import s from './AnalyticsPage.module.scss'

const k = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)))
const usd = (n: number): string => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
const month = (m: string): string => new Date(`${m}-15`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export function useStats(): { stats: Stats | null; reload: () => Promise<void> } {
  const { workspace, sessions } = useAppData()
  const [stats, setStats] = useState<Stats | null>(null)
  const reload = async (): Promise<void> => setStats(await window.simon.history.stats())
  useEffect(() => { void reload() }, [workspace.id, sessions])
  return { stats, reload }
}

// Hours, projects and months, from imported history and from everything done in the app since.
export function TimeStats({ onImported }: { onImported: () => Promise<void> }) {
  const { workspace } = useAppData()
  const { stats, reload } = useStats()
  const [msg, setMsg] = useState('')
  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setMsg('Importing…')
    let data: unknown
    try { data = JSON.parse(await file.text()) } catch { setMsg('That file is not a history file.'); return }
    const r = await window.simon.history.import(data)
    if (!r.ok) { setMsg(r.error === 'OTHER_WORKSPACE' ? 'That history belongs to another workspace. Switch to it first.' : 'That file is not a history file.'); return }
    await onImported(); await reload()
    setMsg(`Imported ${r.value!.projects} projects and ${r.value!.sessions} chats.`)
  }
  const t = stats?.total
  const max = Math.max(1, ...(stats?.byProject.map((p) => p.you + p.ai) ?? []))
  return (
    <section aria-label="Time and projects">
      <div className={s.head}><h3>Time and projects</h3>
        <label className={s.dash}>Import history file<input type="file" accept=".json" aria-label="Import history file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label></div>
      {msg && <p className={s.dim} role="status">{msg}</p>}
      {!t || !t.sessions ? <p className={s.dim}>No work recorded in {workspace.name} yet.</p> : <>
        <div className={s.tiles}>
          <div><small>Your active time</small><b>{hours(t.you)}</b></div>
          <div><small>Agent working time</small><b>{hours(t.ai)}</b></div>
          <div><small>Your messages</small><b>{t.messages.toLocaleString('en-US')}</b></div>
          <div><small>Active days</small><b>{stats.activeDays}</b></div>
          <div><small>Tokens</small><b>{k(t.tokens)}</b></div>
          {t.cost > 0 && <div><small>Cost at list price (estimate)</small><b>{usd(t.cost)}</b></div>}
        </div>
        <table className={s.table}><caption>Per project</caption>
          <thead><tr><th>Project</th><th>Total</th><th>You</th><th>Agent</th><th>Chats</th><th>Tokens</th><th>Last worked</th></tr></thead>
          <tbody>{stats.byProject.map((p) => <tr key={p.id}>
            <td><span>{p.name}</span><div className={s.meter}><i style={{ width: `${((p.you + p.ai) / max) * 100}%` }} /></div></td>
            <td>{hours(p.you + p.ai)}</td><td>{hours(p.you)}</td><td>{hours(p.ai)}</td><td>{p.sessions}</td><td>{k(p.tokens)}</td><td>{new Date(p.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td></tr>)}</tbody></table>
        <table className={s.table}><caption>Per month</caption>
          <thead><tr><th>Month</th><th>You</th><th>Agent</th><th>Chats</th><th>Messages</th><th>Tokens</th></tr></thead>
          <tbody>{stats.byMonth.map((m) => <tr key={m.month}><td>{month(m.month)}</td><td>{hours(m.you)}</td><td>{hours(m.ai)}</td><td>{m.sessions}</td><td>{m.messages}</td><td>{k(m.tokens)}</td></tr>)}</tbody></table>
      </>}
    </section>
  )
}
