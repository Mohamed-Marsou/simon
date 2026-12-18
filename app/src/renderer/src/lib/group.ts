import type { Message } from '@shared/schema'

export type ChatItem = { kind: 'message'; message: Message } | { kind: 'steps'; messages: Message[] } | { kind: 'note'; message: Message }

// Tool use in a row becomes one "Thinking" block.
export function groupMessages(messages: Message[]): ChatItem[] {
  const out: ChatItem[] = []
  for (const m of messages) {
    if (m.role !== 'tool') out.push({ kind: 'message', message: m })
    else if (m.text.startsWith('Note from the last session')) out.push({ kind: 'note', message: m })
    else {
      const last = out.at(-1)
      if (last?.kind === 'steps') last.messages.push(m)
      else out.push({ kind: 'steps', messages: [m] })
    }
  }
  return out
}
