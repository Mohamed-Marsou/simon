import { useEffect, useState } from 'react'
import { Icon } from './icons/Icon'
import s from './AddAgentModal.module.scss'

// The dashboard report, drawn from the project files. Shown in a sandboxed frame; no scripts can run in it.
export function DashboardModal({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState<{ html: string; path: string } | null>(null)
  useEffect(() => { void window.simon.dashboard.make().then(setPage) }, [])
  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div className={s.modal} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Dashboard" style={{ width: 'min(1100px, 94vw)', height: '86vh', display: 'flex', flexDirection: 'column' }}>
        <div className={s.top}><div><h3>Dashboard</h3><small>Built from your project files just now. Saved as a dated page.</small></div>
          {page && <button className={s.x} style={{ marginLeft: 'auto', width: 'auto', padding: '0 12px' }} onClick={() => void window.simon.dashboard.open(page.path)}>Open in browser</button>}
          <button className={s.x} onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        {page ? <iframe title="Dashboard report" sandbox="" srcDoc={page.html} style={{ flex: 1, border: '1px solid var(--line-2)', borderRadius: 12, background: '#fff' }} /> : <p>Building…</p>}
      </div>
    </div>
  )
}
