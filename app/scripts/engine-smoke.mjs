// One tiny real call through the Agent SDK with your own Claude login. Usage: npm run smoke:engine
import { query } from '@anthropic-ai/claude-agent-sdk'
const q = query({ prompt: 'Reply with exactly one word: ready', options: { systemPrompt: 'Answer in one word.', tools: [], settingSources: [], includePartialMessages: true, maxTurns: 1 } })
let text = '', usage = null, sid = null
for await (const m of q) {
  if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') text += m.event.delta.text
  if (m.type === 'system' && m.session_id) sid = m.session_id
  if (m.type === 'result') { usage = m.usage; console.log('result:', m.subtype, JSON.stringify(m.result ?? '').slice(0, 80)) }
}
console.log('streamed:', JSON.stringify(text), '| session:', sid, '| usage keys:', usage ? Object.keys(usage).join(',') : null)
