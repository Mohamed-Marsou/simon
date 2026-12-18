import { useEffect, useMemo, useState } from 'react'
import { useAppData } from '../data/AppData'
import { deriveBoard } from '../lib/board'
import type { PendingApproval } from '../../../main/chat'

export interface InboxItem { key: string; kind: 'approval' | 'plan' | 'memory' | 'report' | 'step'; title: string; detail: string; sessionId?: string; agentId?: string; projectId?: string }

export function useInbox(approvals: PendingApproval[], tick: number): InboxItem[] {
  const { workspace, projects, sessions } = useAppData()
  const [fromSessions, setFromSessions] = useState<InboxItem[]>([])
  useEffect(() => {
    void window.simon.chat.inbox().then((l) => setFromSessions(l.map((x) => ({ ...x, key: `${x.kind}-${x.sessionId}` }))))
  }, [sessions, tick])
  return useMemo(() => [
    ...approvals.map((a) => ({ key: a.id, kind: 'approval' as const, title: `${a.agentName} ${a.title}`, detail: a.detail, sessionId: a.sessionId })),
    ...fromSessions,
    ...projects.flatMap((p) => {
      const col = deriveBoard(p, workspace.agents).columns.find((c) => c.mode === 'active' && !p.side?.includes(c.agent.id))
      const now = col?.steps.find((s) => s.view === 'now')
      return col && now ? [{ key: `step-${p.id}`, kind: 'step' as const, title: `${now.id} ${now.title}`, detail: `${p.name} · ${col.agent.name}`, projectId: p.id }] : []
    })
  ], [approvals, fromSessions, projects, workspace.agents])
}
