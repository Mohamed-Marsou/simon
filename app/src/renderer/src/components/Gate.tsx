import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Intro } from './Intro'
import { Icon } from './icons/Icon'
import s from './Gate.module.scss'

type Account = { id: string; name: string }
type Stage = 'loading' | 'create' | 'login' | 'recover' | 'recovery-key' | 'intro' | 'app'

const ERRORS: Record<string, string> = {
  WRONG_PASSWORD: 'That password is not right.',
  PASSWORD_SHORT: 'Use at least 8 characters.',
  NAME_REQUIRED: 'Enter a name.',
  NAME_TAKEN: 'An account with that name exists.',
  TOO_MANY_TRIES: 'Too many wrong tries. Wait a little and try again.',
  NO_ACCOUNT: 'That account was not found.',
  MIGRATION_FAILED: 'Your data could not be moved to the new database. Nothing was changed; a backup is in the account folder.'
}
const say = (code?: string): string => ERRORS[code ?? ''] ?? 'Something went wrong. Try again.'

// Everything behind a password: create an account, log in, recover, first-run intro, then the app.
export function Gate({ children }: { children: (user: string, lock: () => void) => ReactNode }) {
  const [stage, setStage] = useState<Stage>('loading')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [user, setUser] = useState('')
  const [pick, setPick] = useState<string>('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const enter = useCallback(async () => {
    const st = await window.simon.settings.get()
    setStage(st.introDone ? 'app' : 'intro')
  }, [])

  const load = useCallback(async () => {
    const a = await window.simon.auth.state()
    setAccounts(a.accounts)
    setPick((p) => (a.accounts.some((x) => x.id === p) ? p : a.accounts[0]?.id ?? ''))
    if (a.unlocked && a.user) { setUser(a.user); await enter() }
    else setStage(a.accounts.length ? 'login' : 'create')
  }, [enter])

  useEffect(() => { void load() }, [load])
  useEffect(() => window.simon.auth.onLocked(() => { setError(''); void load() }), [load])

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void | Promise<void>) => {
    setBusy(true); setError('')
    const r = await fn()
    setBusy(false)
    if (r.ok) await done(); else setError(say(r.error))
  }
  const name = (id: string): string => accounts.find((a) => a.id === id)?.name ?? ''

  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const pw = String(f.get('password')), nm = String(f.get('name'))
    if (pw !== String(f.get('again'))) { setError('The two passwords are different.'); return }
    void run(async () => {
      const r = await window.simon.auth.register(nm, pw)
      if (r.ok && r.value) { setRecoveryKey(r.value.recoveryKey); setUser(nm.trim()) }
      return r
    }, () => setStage('recovery-key'))
  }
  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const pw = String(new FormData(e.currentTarget).get('password'))
    void run(() => window.simon.auth.login(pick, pw), async () => { setUser(name(pick)); await enter() })
  }
  const recover = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void run(() => window.simon.auth.recover(pick, String(f.get('key')), String(f.get('password'))), async () => { setUser(name(pick)); await enter() })
  }

  if (stage === 'app') return <>{children(user, () => { void window.simon.auth.lock() })}</>
  if (stage === 'intro') return <Intro onDone={async () => { await window.simon.settings.set({ introDone: true }); setStage('app') }} />
  if (stage === 'loading') return <div className={s.page} />

  return (
    <div className={s.page}>
      <div className={s.side}>
        <span className={s.logo} /><h1>Simon</h1>
        <p>Your command centre for specialised agents. One master brain plans. Specialists do the work. You approve every step.</p>
        <ul><li>Everything stays on this computer</li><li>Locked behind your password</li><li>Works in the background</li></ul>
      </div>
      <div className={s.card}>
        {stage === 'create' && <form onSubmit={create} aria-label="Create account">
          <h2>{accounts.length ? 'Add another account' : 'Create your account'}</h2>
          <p className={s.dim}>It lives only on this computer. Your data is encrypted with your password.</p>
          <label>Your name<input name="name" autoFocus autoComplete="off" required maxLength={40} /></label>
          <label>Password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
          <label>Repeat password<input name="again" type="password" autoComplete="new-password" required minLength={8} /></label>
          {error && <p className={s.error} role="alert">{error}</p>}
          <button className={s.primary} disabled={busy}>Create account</button>
          {accounts.length > 0 && <button type="button" className={s.link} onClick={() => { setError(''); setStage('login') }}>Back to log in</button>}
        </form>}
        {stage === 'login' && <form onSubmit={login} aria-label="Log in">
          <h2>Welcome back</h2>
          {accounts.length > 1 && <div className={s.chips}>{accounts.map((a) => <button type="button" key={a.id} className={a.id === pick ? s.on : ''} onClick={() => setPick(a.id)}>{a.name}</button>)}</div>}
          {accounts.length === 1 && <p className={s.dim}>{name(pick)}</p>}
          <label>Password<input name="password" type="password" autoFocus autoComplete="current-password" required /></label>
          {error && <p className={s.error} role="alert">{error}</p>}
          <button className={s.primary} disabled={busy}>Log in</button>
          <div className={s.row}><button type="button" className={s.link} onClick={() => { setError(''); setStage('recover') }}>Forgot password?</button>
            <button type="button" className={s.link} onClick={() => { setError(''); setStage('create') }}>New account</button></div>
        </form>}
        {stage === 'recover' && <form onSubmit={recover} aria-label="Recover account">
          <h2>Recover {name(pick)}</h2>
          <p className={s.dim}>Enter the recovery key you saved when you made the account, then choose a new password.</p>
          <label>Recovery key<input name="key" autoFocus autoComplete="off" required placeholder="XXXXX-XXXXX-XXXXX-XXXXX" /></label>
          <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
          {error && <p className={s.error} role="alert">{error}</p>}
          <button className={s.primary} disabled={busy}>Set new password</button>
          <button type="button" className={s.link} onClick={() => { setError(''); setStage('login') }}>Back</button>
        </form>}
        {stage === 'recovery-key' && <RecoveryKey value={recoveryKey} onDone={() => void enter()} />}
      </div>
    </div>
  )
}

export function RecoveryKey({ value, onDone, label = 'Continue' }: { value: string; onDone: () => void; label?: string }) {
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <div aria-label="Recovery key">
      <h2>Save your recovery key</h2>
      <p className={s.dim}>If you forget your password, this key is the only way back in. We cannot reset it for you. Keep it somewhere safe, away from this computer.</p>
      <code className={s.key}>{value}</code>
      <button className={s.ghost} onClick={() => { void navigator.clipboard.writeText(value); setCopied(true) }}><Icon name={copied ? 'check' : 'plus'} size={15} /> {copied ? 'Copied' : 'Copy key'}</button>
      <label className={s.check}><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I saved it</label>
      <button className={s.primary} disabled={!saved} onClick={onDone}>{label}</button>
    </div>
  )
}
