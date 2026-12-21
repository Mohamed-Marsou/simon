// The dashboard report: numbers are computed here, so they are exact; the page is one self-contained HTML file.
import type { Project, ProjectEvent, SessionSummary, Workspace } from './schema'
import { orderAgents } from './order'

export interface DashboardData {
  generatedAt: string
  workspace: string
  totals: { projects: number; sessions: number; tokens: number; stepsDone: number; stepsOpen: number }
  projects: { id: string; name: string; type: string; pct: number; done: number; total: number; state: 'done' | 'active' | 'stalled' | 'planning'; stalledDays: number; now: string }[]
  byType: { type: string; count: number }[]
  weekly: { label: string; done: number }[]
  daily: { label: string; tokens: number }[]
  byAgent: { name: string; tokens: number }[]
  limits: { label: string; pct: number; resets: string }[]
  notes: string[]
}

interface Input {
  workspace: Workspace
  projects: { p: Project; events: ProjectEvent[] }[]
  sessions: SessionSummary[]
  usage: Record<string, number>
  limits: Record<string, { utilization: number; resetsAt?: number }>
  now?: Date
}

const DAY = 86_400_000
const fmtDay = (d: Date): string => d.toLocaleDateString('en-CA')

export function buildDashboard({ workspace, projects, sessions, usage, limits, now = new Date() }: Input): DashboardData {
  const rows = projects.map(({ p, events }) => {
    const all = Object.values(p.checklists).flat()
    const done = all.filter((s) => s.state === 'done').length
    const total = all.filter((s) => s.state !== 'skipped').length
    const pct = total ? Math.round((done / total) * 100) : 0
    const last = events.at(-1)?.ts ?? p.createdAt
    const stalledDays = Math.floor((now.getTime() - new Date(last).getTime()) / DAY)
    const state = !p.hasPlan ? 'planning' : pct === 100 ? 'done' : stalledDays >= 7 ? 'stalled' : 'active'
    const owner = orderAgents(workspace.agents, p).find((a) => !p.side?.includes(a.id) && p.checklists[a.id]?.some((s) => s.state === 'todo'))
    const step = owner && p.checklists[owner.id].find((s) => s.state === 'todo')
    return { id: p.id, name: p.name, type: p.type ?? 'untyped', pct, done, total, state: state as DashboardData['projects'][number]['state'], stalledDays, now: owner && step ? `${owner.name}: ${step.title}` : state === 'done' ? 'Finished' : '' }
  })

  const types = new Map<string, number>()
  for (const r of rows) types.set(r.type, (types.get(r.type) ?? 0) + 1)

  const monday = (d: Date): number => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime() }
  const thisWeek = monday(now)
  const weekly = Array.from({ length: 8 }, (_, i) => {
    const start = thisWeek - (7 - i) * 7 * DAY
    const done = projects.reduce((n, { events }) => n + events.filter((e) => e.type === 'confirm' && monday(new Date(e.ts)) === start).length, 0)
    return { label: new Date(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), done }
  })
  const daily = Array.from({ length: 14 }, (_, i) => { const d = new Date(now.getTime() - (13 - i) * DAY); return { label: String(d.getDate()), tokens: usage[fmtDay(d)] ?? 0 } })
  const byAgent = workspace.agents.map((a) => ({ name: a.name, tokens: sessions.filter((s) => s.agentId === a.id).reduce((n, s) => n + s.tokens.input + s.tokens.output, 0) })).filter((x) => x.tokens > 0).sort((a, b) => b.tokens - a.tokens)
  const lim = (['five_hour', 'seven_day'] as const).flatMap((k) => (limits[k] ? [{ label: k === 'five_hour' ? '5-hour limit' : 'Weekly limit', pct: Math.round(limits[k].utilization), resets: limits[k].resetsAt ? new Date(limits[k].resetsAt! * 1000).toLocaleString('en-GB') : '' }] : []))

  const notes: string[] = []
  const open = rows.filter((r) => r.state !== 'done')
  if (open.length > workspace.projectLimit) notes.push(`${open.length} projects are open, above your healthy limit of ${workspace.projectLimit}.`)
  const stalled = rows.filter((r) => r.state === 'stalled')
  if (stalled.length) notes.push(`Stalled for a week or more: ${stalled.map((r) => `${r.name} (${r.stalledDays} days)`).join(', ')}.`)
  const planning = rows.filter((r) => r.state === 'planning')
  if (planning.length) notes.push(`No plan yet: ${planning.map((r) => r.name).join(', ')}.`)
  for (const l of lim) if (l.pct >= 80) notes.push(`${l.label} is at ${l.pct}%.`)
  if (!rows.length) notes.push('No projects yet. Tell the master brain what you want to make.')

  return {
    generatedAt: now.toISOString(), workspace: workspace.name,
    totals: { projects: rows.length, sessions: sessions.length, tokens: sessions.reduce((n, s) => n + s.tokens.input + s.tokens.output, 0), stepsDone: rows.reduce((n, r) => n + r.done, 0), stepsOpen: rows.reduce((n, r) => n + (r.total - r.done), 0) },
    projects: rows, byType: [...types].map(([type, count]) => ({ type, count })), weekly, daily, byAgent, limits: lim, notes
  }
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const k = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
const COLORS = ['#5b9dff', '#8a7bff', '#5bd69a', '#f0b45a', '#ff8fb1', '#8fd3ff']

function bars(items: { label: string; value: number }[], height = 120): string {
  const max = Math.max(1, ...items.map((i) => i.value)), w = 100 / items.length
  return `<svg viewBox="0 0 100 ${height / 2}" preserveAspectRatio="none" class="bars" role="img">${items.map((it, i) => {
    const h = (it.value / max) * (height / 2 - 6)
    return `<rect x="${i * w + w * 0.15}" y="${height / 2 - h}" width="${w * 0.7}" height="${Math.max(h, it.value ? 1 : 0.4)}" rx="1" fill="var(--blue)"><title>${esc(it.label)}: ${it.value}</title></rect>`
  }).join('')}</svg><div class="axis">${items.map((i) => `<span>${esc(i.label)}</span>`).join('')}</div>`
}

function donut(items: { type: string; count: number }[]): string {
  const total = items.reduce((n, i) => n + i.count, 0)
  if (!total) return '<p class="dim">No projects yet.</p>'
  let acc = 0
  const arcs = items.map((it, i) => {
    const frac = it.count / total, r = 15.9155, dash = `${frac * 100} ${100 - frac * 100}`
    const el = `<circle r="${r}" cx="21" cy="21" fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="6" stroke-dasharray="${dash}" stroke-dashoffset="${25 - acc * 100}"><title>${esc(it.type)}: ${it.count}</title></circle>`
    acc += frac
    return el
  }).join('')
  return `<div class="donut"><svg viewBox="0 0 42 42" role="img">${arcs}<text x="21" y="23" text-anchor="middle" font-size="8" fill="currentColor">${total}</text></svg><ul>${items.map((it, i) => `<li><i style="background:${COLORS[i % COLORS.length]}"></i>${esc(it.type)} <b>${it.count}</b></li>`).join('')}</ul></div>`
}

const meter = (label: string, pct: number, right: string, color = 'var(--blue)'): string =>
  `<div class="row"><span>${esc(label)}</span><div class="meter"><i style="width:${Math.min(100, pct)}%;background:${color}"></i></div><b>${esc(right)}</b></div>`

export function renderDashboard(d: DashboardData): string {
  const stateColor = { done: 'var(--green)', active: 'var(--blue)', stalled: 'var(--amber)', planning: 'var(--dim)' }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.workspace)} dashboard</title><style>
:root{--bg:#0a0a0d;--card:#111116;--line:#26262f;--text:#ececf1;--dim:#9a9aa8;--blue:#5b9dff;--green:#5bd69a;--amber:#f0b45a}
@media (prefers-color-scheme: light){:root{--bg:#f6f6f9;--card:#fff;--line:#e1e1e9;--text:#17171d;--dim:#63636f;--blue:#2f74e0;--green:#1f8a57;--amber:#a96a06}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,sans-serif;padding:28px}
h1{margin:0;font-size:24px}h2{margin:0 0 12px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--dim)}
.sub{color:var(--dim);margin:4px 0 20px}.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}.wide{grid-column:1/-1}
.tiles{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:14px}.tile small{color:var(--dim)}.tile b{display:block;font-size:28px}
.row{display:grid;grid-template-columns:minmax(120px,1.2fr) 3fr auto;gap:12px;align-items:center;margin:8px 0}.row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.row b{text-align:right}
.meter{height:8px;border-radius:99px;background:var(--line);overflow:hidden}.meter i{display:block;height:100%;border-radius:99px}
.bars{width:100%;height:120px}.axis{display:flex;justify-content:space-between;color:var(--dim);font-size:11px}.axis span{flex:1;text-align:center}
.donut{display:flex;gap:18px;align-items:center}.donut svg{width:120px;transform:rotate(0)}.donut ul{list-style:none;margin:0;padding:0}.donut li{margin:4px 0}.donut i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px}
.notes li{margin:6px 0}.dim{color:var(--dim)}small.s{color:var(--dim)}
</style></head><body>
<h1>${esc(d.workspace)}: where we are</h1><p class="sub">${new Date(d.generatedAt).toLocaleString('en-GB')}. Numbers come from your project files.</p>
<div class="tiles">${[['Projects', d.totals.projects], ['Steps done', d.totals.stepsDone], ['Steps open', d.totals.stepsOpen], ['Sessions', d.totals.sessions], ['Tokens used', k(d.totals.tokens)]].map(([l, v]) => `<div class="card tile"><small>${l}</small><b>${v}</b></div>`).join('')}</div>
<div class="grid">
<div class="card wide"><h2>Notes</h2><ul class="notes">${d.notes.length ? d.notes.map((n) => `<li>${esc(n)}</li>`).join('') : '<li>Nothing needs attention.</li>'}</ul></div>
<div class="card wide"><h2>Projects</h2>${d.projects.length ? d.projects.map((p) => `${meter(p.name, p.pct, `${p.pct}%`, stateColor[p.state])}<small class="s">${esc(p.state)}${p.now ? ` · ${esc(p.now)}` : ''}${p.state === 'stalled' ? ` · ${p.stalledDays} days quiet` : ''}</small>`).join('') : '<p class="dim">No projects yet.</p>'}</div>
<div class="card"><h2>By type</h2>${donut(d.byType)}</div>
<div class="card"><h2>Steps confirmed per week</h2>${bars(d.weekly.map((w) => ({ label: w.label, value: w.done })))}</div>
<div class="card"><h2>Tokens, last 14 days</h2>${bars(d.daily.map((x) => ({ label: x.label, value: x.tokens })))}</div>
<div class="card"><h2>Tokens per agent</h2>${d.byAgent.length ? d.byAgent.map((a) => meter(a.name, (a.tokens / d.byAgent[0].tokens) * 100, k(a.tokens))).join('') : '<p class="dim">No sessions yet.</p>'}</div>
<div class="card"><h2>Plan limits</h2>${d.limits.length ? d.limits.map((l) => meter(l.label, l.pct, `${l.pct}%`, l.pct >= 80 ? 'var(--amber)' : 'var(--blue)') + (l.resets ? `<small class="s">resets ${esc(l.resets)}</small>` : '')).join('') : '<p class="dim">They appear after the next reply.</p>'}</div>
</div></body></html>`
}
