// All icons: 24x24 grid, 1.6 stroke, round caps. Drawn in-house, no third-party set.
const P = (d: string) => <path d={d} />

export const AGENT_ICONS: Record<string, { label: string; node: JSX.Element }> = {
  compass: { label: 'Compass', node: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></> },
  scales: { label: 'Scales', node: <><path d="M12 4v16M7 20h10M5 8h14" /><path d="M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z" /></> },
  sparkle: { label: 'Sparkle', node: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16v4M17 18h4" /></> },
  pencil: { label: 'Pencil', node: <><path d="M4 20l1.5-5L16 4.5a2.1 2.1 0 0 1 3 3L8.5 18z" /><path d="M14 6.5l3 3" /></> },
  layers: { label: 'Layers', node: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></> },
  code: { label: 'Code', node: P('M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14') },
  shield: { label: 'Shield', node: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></> },
  rocket: { label: 'Rocket', node: <><path d="M12 3c4 2 6 6 5 11l-3 3h-4l-3-3c-1-5 1-9 5-11z" /><circle cx="12" cy="10" r="1.8" /><path d="M8 17l-3 3M16 17l3 3" /></> },
  telescope: { label: 'Telescope', node: <><path d="M3 11l13-5 2 5-13 5z" /><path d="M10 14l-3 7M10 14l3 7" /></> },
  bulb: { label: 'Idea', node: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></> },
  target: { label: 'Target', node: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></> },
  flask: { label: 'Lab', node: <><path d="M9 3h6M10 3v6l-5.5 9.5A1.5 1.5 0 0 0 5.8 21h12.400a1.5 1.5 0 0 0 1.3-2.5L14 9V3" /><path d="M7.5 15h9" /></> },
  book: { label: 'Book', node: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M8 7h7" /></> },
  chart: { label: 'Chart', node: P('M5 20v-7M12 20V5M19 20v-10') },
  megaphone: { label: 'Megaphone', node: <><path d="M3 10v4l11 4V6z" /><path d="M14 9a3 3 0 0 1 0 6M6 14l1 6h3l-1-5" /></> },
  palette: { label: 'Palette', node: <><path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.2.3-2.3 1.6-2.300H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.500z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7" r="1" /><circle cx="15.5" cy="7.5" r="1" /></> },
  camera: { label: 'Camera', node: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></> },
  globe: { label: 'Globe', node: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></> },
  wrench: { label: 'Wrench', node: P('M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z') },
  key: { label: 'Key', node: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /></> },
  database: { label: 'Data', node: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></> },
  heart: { label: 'Care', node: P('M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z') },
  pin: { label: 'Place', node: <><path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></> },
  coin: { label: 'Finance', node: <><circle cx="12" cy="12" r="9" /><path d="M14.5 9.500c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.500M12 6.5V8m0 8v1.5" /></> },
  leaf: { label: 'Growth', node: <><path d="M5 19C5 10 10 5 20 4c0 10-5 15-13 15z" /><path d="M5 19c3-5 6-8 10-10" /></> },
  bolt: { label: 'Speed', node: P('M13 3L5 13h6l-1 8 8-10h-6z') },
  gauge: { label: 'Gauge', node: <><path d="M4 17a8 8 0 1 1 16 0" /><path d="M12 17l4-5" /></> },
  chat: { label: 'Chat', node: P('M4 5h16v11H9l-5 4z') },
  flag: { label: 'Milestone', node: P('M5 21V4M5 4h12l-2 4 2 4H5') },
  eye: { label: 'Watch', node: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></> }
}

export const MASTER_ICON = (
  <>
    <circle cx="12" cy="12" r="8.6" strokeOpacity=".45" strokeDasharray="1.5 2.2" />
    <circle cx="12" cy="12" r="3.3" />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <path d="M12 8.7V4.7M14.9 10.3l3.5-2M14.9 13.7l3.5 2M12 15.3v4M9.1 13.7l-3.5 2M9.1 10.3l-3.5-2" />
    <circle cx="12" cy="3.4" r="1.3" fill="currentColor" /><circle cx="19.6" cy="7.7" r="1.3" fill="currentColor" />
    <circle cx="19.6" cy="16.3" r="1.3" fill="currentColor" /><circle cx="12" cy="20.6" r="1.3" fill="currentColor" />
    <circle cx="4.4" cy="16.3" r="1.3" fill="currentColor" /><circle cx="4.4" cy="7.7" r="1.3" fill="currentColor" />
  </>
)

const UI: Record<string, JSX.Element> = {
  master: MASTER_ICON,
  home: <path d="M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6" />,
  folder: <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  inbox: <><path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1 3h6l1-3h5" /></>,
  analytics: <><path d="M4 4v16h16" /><path d="M8 15l3-4 3 2 5-6" /></>,
  plug: <path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3" />,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></>,
  speakerOn: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></>,
  speakerOff: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M17 9l5 6M22 9l-5 6" /></>,
  send: <path d="M12 19V5M5 12l7-7 7 7" />,
  voice: <path d="M6 10v4M9 7v10M12 4v16M15 8v8M18 10v4" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  addTask: <><rect x="3" y="4" width="14" height="14" rx="3.5" /><path d="M7 11l2.5 2.5L14 8.5" /><path d="M19 14.5v6M16 17.5h6" /></>,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" />,
  back: <path d="M15 6l-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />,
  shrink: <path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  check: <path d="M5 12.5l4.5 4.500L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />
}

export type UiIcon = keyof typeof UI

export function Icon({ name, size = 18, agent, className, stroke = 1.6 }: { name?: UiIcon; agent?: string; size?: number; className?: string; stroke?: number }) {
  const node = agent ? AGENT_ICONS[agent]?.node ?? AGENT_ICONS.compass.node : UI[name as string]
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{node}</svg>
  )
}

export function Ring({ pct, size = 18 }: { pct: number; size?: number }) {
  const r = 7, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r={r} fill="none" stroke="var(--line-2)" strokeWidth="2.2" />
      <circle cx="10" cy="10" r={r} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 10 10)" />
    </svg>
  )
}
