// A skill is one markdown text: a small header (name, when to use it, when not) and the steps.
// It is the same shape as a Claude SKILL.md, so those can be pasted or imported.
export interface Skill { name: string; use: string; notFor: string; steps: string }

export const skillSlug = (name: string): string => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)

export const skillLabel = (slug: string): string => (slug.charAt(0).toUpperCase() + slug.slice(1)).replace(/-/g, ' ')

const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim()

// Only the header fields a skill needs. Folded and multi-line values are joined; other fields are ignored.
function header(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  let key = ''
  for (const line of block.split('\n')) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line)
    if (m) { key = m[1].toLowerCase(); out[key] = /^[>|][+-]?$/.test(m[2]) ? '' : m[2] }
    else if (key && /^\s+\S/.test(line)) out[key] = `${out[key]} ${line.trim()}`
  }
  for (const k of Object.keys(out)) out[k] = oneLine(out[k]).replace(/^(["'])(.*)\1$/, '$2')
  return out
}

export function parseSkill(text: string, fallbackName = ''): Skill {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim()
  const m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(clean)
  if (m) {
    const h = header(m[1])
    return { name: h.name || fallbackName, use: h.description ?? h.use_when ?? '', notFor: h.not_for ?? '', steps: clean.slice(m[0].length).trim() }
  }
  // No header: the first ordinary line says what it is for.
  const title = /^#\s+(.+)$/m.exec(clean)?.[1] ?? ''
  const first = clean.split('\n').find((l) => l.trim() && !l.startsWith('#')) ?? ''
  return { name: fallbackName || title, use: first.trim().slice(0, 200), notFor: '', steps: clean }
}

export function formatSkill(s: Skill): string {
  const head = [`name: ${skillSlug(s.name)}`, `description: ${oneLine(s.use)}`, ...(oneLine(s.notFor) ? [`not_for: ${oneLine(s.notFor)}`] : [])]
  return `---\n${head.join('\n')}\n---\n${s.steps.trim()}\n`
}

// What the agent sees in its list, before it opens anything.
export const skillSummary = (s: Skill): string => `${s.use}${s.notFor ? ` Not for: ${s.notFor}` : ''}`.trim().slice(0, 400)

// "/design make a mockup" chooses the skill "design" and leaves the rest as the message.
export function slashCommand(text: string): { slug: string; rest: string } | null {
  const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/i.exec(text.trim())
  return m ? { slug: m[1].toLowerCase(), rest: (m[2] ?? '').trim() } : null
}
