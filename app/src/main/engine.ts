// The SDK is ESM-only, so it is loaded on first use with a dynamic import.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { DOC_TOOLS, type DocTools } from './docs'
import { skillLabel } from '../shared/skills'

export type EngineEvent =
  | { type: 'text'; text: string } // streamed piece of the answer
  | { type: 'tool'; summary: string } // a tool the agent used
  | { type: 'usage'; input: number; output: number; context: number }
  | { type: 'sdk-session'; id: string }
  | { type: 'limits'; kind: 'five_hour' | 'seven_day'; utilization: number; resetsAt?: number } // plan usage, 0 to 100 %

export interface PermissionRequest { tool: string; input: Record<string, unknown> }

export interface RunArgs {
  prompt: string
  systemPrompt: string
  cwd: string
  resume?: string
  model?: string
  tools: string[]
  docs?: DocTools // the database documents this agent may work with
  signal: AbortSignal
  onEvent: (e: EngineEvent) => void
  askPermission: (req: PermissionRequest) => Promise<boolean>
  guard?: (req: PermissionRequest) => 'allow' | 'ask' | 'deny'
}

export interface Engine { run(args: RunArgs): Promise<void> }

const READ_ONLY = new Set(['Read', 'Glob', 'Grep'])
export const isReadOnlyTool = (name: string): boolean => READ_ONLY.has(name)

export function describeTool(tool: string, input: Record<string, unknown>): string {
  const pick = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '')
  switch (tool) {
    case DOC_TOOLS.list: return 'Listed documents'
    case DOC_TOOLS.read: {
      const skill = /^playbooks\/[^/]+\/(.+)\.md$/.exec(pick('path'))?.[1]
      return skill ? `Opened skill: ${skillLabel(skill)}` : `Read ${pick('path')}`
    }
    case DOC_TOOLS.write: return `Wrote ${pick('path')}`
    case DOC_TOOLS.search: return `Searched documents: ${pick('query')}`
    case 'WebSearch': return `Searched the web: ${pick('query')}`
    case 'WebFetch': return `Read a page: ${pick('url')}`
    case 'Read': return `Read ${pick('file_path')}`
    case 'Write': return `Wrote ${pick('file_path')}`
    case 'Edit': return `Edited ${pick('file_path')}`
    case 'Glob': return `Listed files: ${pick('pattern')}`
    case 'Grep': return `Searched files: ${pick('pattern')}`
    default: return `Used ${tool}`
  }
}

// Real engine: Claude Agent SDK, signed in with the owner's own Claude login on this machine.
export class ClaudeEngine implements Engine {
  // In the installed app the engine binary lives outside the app archive, so its path is passed in.
  constructor(private readonly executable?: string) {}

  async run(a: RunArgs): Promise<void> {
    const { query, createSdkMcpServer, tool } = await import('@anthropic-ai/claude-agent-sdk')
    const abortController = new AbortController()
    const reply = (fn: () => string) => {
      try { return Promise.resolve({ content: [{ type: 'text' as const, text: fn() }] }) } catch (err) { return Promise.resolve({ content: [{ type: 'text' as const, text: (err as Error).message }], isError: true }) }
    }
    const d = a.docs
    const project = z.string().optional().describe('Another project id. Leave out for the current project.')
    const server = d && createSdkMcpServer({
      name: 'simon',
      tools: [
        tool('list_documents', 'List the documents of a project.', { project }, (i) => reply(() => d.list(i.project))),
        tool('read_document', 'Read one document, for example brief.md, scout/summary.md, or a playbooks/ or knowledge/ path.', { path: z.string(), project }, (i) => reply(() => d.read(i.path, i.project))),
        // Only agents that may save files get the write tool.
        ...(a.tools.includes('Write') ? [tool('write_document', 'Create or replace a markdown document of the current project.', { path: z.string(), text: z.string() }, (i) => reply(() => d.write(i.path, i.text)))] : []),
        tool('search_documents', 'Find words in the documents of every project.', { query: z.string() }, (i) => reply(() => d.search(i.query)))
      ]
    })
    const q = query({
      prompt: a.prompt,
      options: {
        systemPrompt: a.systemPrompt,
        cwd: a.cwd,
        ...(this.executable ? { pathToClaudeCodeExecutable: this.executable } : {}),
        resume: a.resume,
        ...(a.model ? { model: a.model } : {}),
        strictMcpConfig: true, // no connectors loaded into agents: they cost tokens in every message
        tools: a.tools,
        ...(server ? { mcpServers: { simon: server } } : {}),
        settingSources: [], // do not load the owner's personal Claude Code settings into agents
        includePartialMessages: true,
        abortController,
        // Runs before every tool call, so nothing outside the allowed folders gets through unseen.
        hooks: {
          PreToolUse: [{ hooks: [async (h) => {
            const x = h as { tool_name?: string; tool_input?: unknown }
            const verdict = a.guard?.({ tool: x.tool_name ?? '', input: (x.tool_input ?? {}) as Record<string, unknown> })
            return verdict === 'deny' ? { hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision: 'deny' as const, permissionDecisionReason: 'Outside what this agent may touch. Project documents (brief, summary, report and the like) are saved with write_document, not as files.' } } : {}
          }] }]
        },
        canUseTool: async (tool, input) => {
          if (!a.guard && isReadOnlyTool(tool)) return { behavior: 'allow', updatedInput: input }
          const ok = await a.askPermission({ tool, input })
          return ok ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'The owner denied this action.' }
        }
      }
    })
    // Stop: end the engine process now, not after its current step.
    const end = (): void => { abortController.abort(); q.close() }
    if (a.signal.aborted) end()
    else a.signal.addEventListener('abort', end, { once: true })
    let streamed = false
    let usage: Promise<void> | null = null
    for await (const m of q) {
      const msg = m as Record<string, any>
      if (msg.session_id && msg.type === 'system') a.onEvent({ type: 'sdk-session', id: msg.session_id })
      if (msg.type === 'stream_event') {
        const d = msg.event?.type === 'content_block_delta' ? msg.event.delta : null
        if (d?.type === 'text_delta' && d.text) { streamed = true; a.onEvent({ type: 'text', text: d.text }) }
      } else if (msg.type === 'assistant') {
        // The limit events only carry a percentage near the limit, so ask for it directly once per reply.
        usage ??= q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }).then((u) => {
          for (const kind of ['five_hour', 'seven_day'] as const) {
            const w = u.rate_limits?.[kind]
            if (typeof w?.utilization === 'number') a.onEvent({ type: 'limits', kind, utilization: w.utilization, resetsAt: w.resets_at ? Math.round(Date.parse(w.resets_at) / 1000) : undefined })
          }
        }).catch(() => undefined)
        for (const b of msg.message?.content ?? []) {
          if (b.type === 'tool_use') a.onEvent({ type: 'tool', summary: describeTool(b.name, b.input ?? {}) })
          if (b.type === 'text' && !streamed && b.text) a.onEvent({ type: 'text', text: b.text })
        }
        streamed = false
      } else if (msg.type === 'rate_limit_event') {
        const i = msg.rate_limit_info ?? {}
        if ((i.rateLimitType === 'five_hour' || i.rateLimitType === 'seven_day') && typeof i.utilization === 'number') {
          a.onEvent({ type: 'limits', kind: i.rateLimitType, utilization: i.utilization <= 1 ? i.utilization * 100 : i.utilization, resetsAt: i.resetsAt })
        }
      } else if (msg.type === 'result') {
        if (msg.session_id) a.onEvent({ type: 'sdk-session', id: msg.session_id })
        const u = msg.usage ?? {}
        const context = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
        a.onEvent({ type: 'usage', input: context, output: u.output_tokens ?? 0, context })
        await Promise.race([usage ?? Promise.resolve(), new Promise((r) => setTimeout(r, 3000))])
        if (msg.subtype !== 'success') throw new Error(`ENGINE_${String(msg.subtype).toUpperCase()}`)
      }
    }
  }
}

const FENCE = '`'.repeat(3)

// Scripted engine for tests (SIMON_ENGINE=mock). No network, no login.
export class MockEngine implements Engine {
  async run(a: RunArgs): Promise<void> {
    const turn = Number((a.resume ?? 'mock-0').split('-')[1] ?? 0) + 1
    a.onEvent({ type: 'sdk-session', id: `mock-${turn}` })
    const wait = (ms: number): Promise<void> => new Promise((res, rej) => {
      const t = setTimeout(res, ms)
      a.signal.addEventListener('abort', () => { clearTimeout(t); rej(new Error('ABORTED')) }, { once: true })
    })
    const emit = async (text: string): Promise<void> => { for (const w of text.split(/(?<= )/)) { a.onEvent({ type: 'text', text: w }); await wait(15) } }
    a.onEvent({ type: 'limits', kind: 'five_hour', utilization: 4, resetsAt: Math.floor(Date.now() / 1000) + 4 * 3600 })
    a.onEvent({ type: 'limits', kind: 'seven_day', utilization: 11, resetsAt: Math.floor(Date.now() / 1000) + 5 * 86400 })
    const p = a.prompt.toLowerCase()
    // "save a document" and "find documents <words>" exercise the document tools the way a real agent would.
    const use = async (tool: string, input: Record<string, unknown>, fn: () => string): Promise<string> => {
      const req = { tool, input }
      if (a.guard?.(req) === 'deny' || !(await a.askPermission(req))) return 'Not allowed.'
      a.onEvent({ type: 'tool', summary: describeTool(tool, input) })
      try { return fn() } catch (err) { return (err as Error).message }
    }
    if (a.docs && p.includes('save a document')) await use(DOC_TOOLS.write, { path: 'research.md' }, () => a.docs!.write('research.md', '# Research\nClinics book by phone.\n'))
    const book = /playbooks\/\S+\.md/.exec(a.systemPrompt)?.[0]
    if (a.docs && book && p.includes('use a skill')) await use(DOC_TOOLS.read, { path: book }, () => a.docs!.read(book))
    if (p.includes('which skill is chosen')) { await emit(`Chosen: ${/SKILL IN USE: (.+)/.exec(a.systemPrompt)?.[1] ?? 'none'}`); a.onEvent({ type: 'usage', input: 900, output: 10, context: 900 }); return }
    const find = /find documents (.+)/i.exec(a.prompt)
    if (a.docs && find) { await emit(await use(DOC_TOOLS.search, { query: find[1] }, () => a.docs!.search(find[1]))); a.onEvent({ type: 'usage', input: 900, output: 30, context: 900 }); return }
    if (p.includes('search')) {
      const ok = await a.askPermission({ tool: 'WebSearch', input: { query: 'dental clinic online booking adoption' } })
      if (!ok) { await emit('Understood, I will not search the web.'); a.onEvent({ type: 'usage', input: 1200, output: 20, context: 1200 }); return }
      a.onEvent({ type: 'tool', summary: describeTool('WebSearch', { query: 'dental clinic online booking adoption' }) })
    }
    if (p.includes('write a readme')) {
      const file = join(a.cwd, 'x', 'README.md')
      a.guard?.({ tool: 'Write', input: { file_path: file } })
      mkdirSync(join(a.cwd, 'x'), { recursive: true }); writeFileSync(file, '# X\n')
    }
    if (p.includes('slow')) await wait(4000)
    const ids = ((/Use only these agent ids: ([^\n]*?)\. Give steps/.exec(a.systemPrompt)?.[1] ?? 'scout (Scout), skeptic (Skeptic), brand (Brand)').split(/, (?=[a-z0-9-]+ \()/)).filter((x) => !x.includes('[lead]')).map((x) => x.split(' ')[0])
    if (a.prompt.includes('## Summary')) await emit('## Summary\nMock summary of the stage.\n## Decisions\ndesign | Mock decision | because | owner\n## Report\nMock full report.')
    else if (p.includes('side mission from the owner')) await emit('## Competitors\n- **Clinic Atlas**: [atlas.example](https://atlas.example)')
    else if (a.systemPrompt.includes('YOU ARE THE MASTER BRAIN') && p.includes('start now')) await emit(`Here is what I will do.\n\n${FENCE}simon-actions\n${JSON.stringify({ open: ids[2], background: [{ agent: ids[0], task: 'List competitor websites in Casablanca.' }] })}\n${FENCE}`)
    else if (a.systemPrompt.includes('YOU ARE THE MASTER BRAIN') && !a.systemPrompt.includes('PROJECT CONTEXT')) {
      if (turn === 1) await emit('Who books appointments today, and what must the site prove in the first 10 seconds?')
      else await emit(`Clear. Here is the plan.\n\n\`\`\`simon-plan\n${JSON.stringify({
        projectName: 'Clinic website', summary: 'A modern booking site for a dental clinic.', type: 'full-website',
        brief: 'Client: a dental clinic. Goal: online booking.', details: 'Reception books by phone today.',
        checklists: { [ids[0]]: [{ title: 'Competitor list' }, { title: 'Demand evidence' }], [ids[1]]: [{ title: 'Risks ranked' }, { title: 'Verdict', required: false }], [ids[2]]: [{ title: 'Persona and brief' }] }
      })}\n\`\`\`\nApprove it to start.`)
    } else {
      await emit(`Mock reply to: ${a.prompt.slice(0, 80)}`)
    }
    const context = p.includes('bigmemory') ? 150_000 : 1000 * turn
    a.onEvent({ type: 'usage', input: context, output: 40, context })
  }
}

export function approvalTitle(tool: string): string {
  switch (tool) {
    case 'WebSearch': return 'wants to search the web'
    case 'WebFetch': return 'wants to read a web page'
    case 'Write': return 'wants to write a file'
    case 'Edit': return 'wants to edit a file'
    case DOC_TOOLS.write: return 'wants to save a document'
    case 'Bash': return 'wants to run a command'
    default: return `wants to use ${tool}`
  }
}
