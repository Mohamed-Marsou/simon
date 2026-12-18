// The SDK is ESM-only, so it is loaded on first use with a dynamic import.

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
  signal: AbortSignal
  onEvent: (e: EngineEvent) => void
  askPermission: (req: PermissionRequest) => Promise<boolean>
}

export interface Engine { run(args: RunArgs): Promise<void> }

const READ_ONLY = new Set(['Read', 'Glob', 'Grep'])
export const isReadOnlyTool = (name: string): boolean => READ_ONLY.has(name)

export function describeTool(tool: string, input: Record<string, unknown>): string {
  const pick = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '')
  switch (tool) {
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
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    const abortController = new AbortController()
    a.signal.addEventListener('abort', () => abortController.abort(), { once: true })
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
        settingSources: [], // do not load the owner's personal Claude Code settings into agents
        includePartialMessages: true,
        abortController,
        canUseTool: async (tool, input) => {
          if (isReadOnlyTool(tool)) return { behavior: 'allow', updatedInput: input }
          const ok = await a.askPermission({ tool, input })
          return ok ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'The owner denied this action.' }
        }
      }
    })
    let streamed = false
    for await (const m of q) {
      const msg = m as Record<string, any>
      if (msg.session_id && msg.type === 'system') a.onEvent({ type: 'sdk-session', id: msg.session_id })
      if (msg.type === 'stream_event') {
        const d = msg.event?.type === 'content_block_delta' ? msg.event.delta : null
        if (d?.type === 'text_delta' && d.text) { streamed = true; a.onEvent({ type: 'text', text: d.text }) }
      } else if (msg.type === 'assistant') {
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
        if (msg.subtype !== 'success') throw new Error(`ENGINE_${String(msg.subtype).toUpperCase()}`)
      }
    }
  }
}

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
    if (p.includes('search')) {
      const ok = await a.askPermission({ tool: 'WebSearch', input: { query: 'dental clinic online booking adoption' } })
      if (!ok) { await emit('Understood, I will not search the web.'); a.onEvent({ type: 'usage', input: 1200, output: 20, context: 1200 }); return }
      a.onEvent({ type: 'tool', summary: describeTool('WebSearch', { query: 'dental clinic online booking adoption' }) })
    }
    if (p.includes('slow')) await wait(4000)
    if (a.prompt.includes('## Summary')) await emit('## Summary\nMock summary of the stage.\n## Report\nMock full report.')
    else if (a.systemPrompt.includes('YOU ARE THE MASTER BRAIN') && !a.systemPrompt.includes('PROJECT CONTEXT')) {
      if (turn === 1) await emit('Who books appointments today, and what must the site prove in the first 10 seconds?')
      else await emit(`Clear. Here is the plan.\n\n\`\`\`simon-plan\n${JSON.stringify({
        projectName: 'Clinic website', summary: 'A modern booking site for a dental clinic.', type: 'full-website',
        brief: 'Client: a dental clinic. Goal: online booking.', details: 'Reception books by phone today.',
        checklists: { scout: [{ title: 'Competitor list' }, { title: 'Demand evidence' }], skeptic: [{ title: 'Risks ranked' }, { title: 'Verdict', required: false }], brand: [{ title: 'Persona and brief' }] }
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
    case 'Bash': return 'wants to run a command'
    default: return `wants to use ${tool}`
  }
}
