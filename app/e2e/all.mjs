// Runs every end-to-end test in turn. Usage: npm run build && npm run e2e:all -- path/to/16k-mono.wav
import { spawnSync } from 'node:child_process'

const wav = process.argv[2]
const tests = ['auth', 'background', 'framework', 'data', 'chat', 'approvals', 'plan', 'steps', 'handoff', 'pages', 'status', 'settings', 'clinic']
tests.push('composer', 'move', 'undo', 'migrate', 'skills', 'history')
if (wav) tests.push('dictation', 'missing-model')
let failed = 0
for (const t of tests) {
  const needsWav = wav && (t === 'dictation' || t === 'missing-model' || t === 'composer')
  const r = spawnSync(process.execPath, [`e2e/${t}.mjs`, ...(needsWav ? [wav] : [])], { encoding: 'utf8', timeout: 180000 })
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${t}`)
  if (r.status !== 0) { failed++; console.log((r.stdout + r.stderr).split('\n').slice(-12).join('\n')) }
}
console.log(failed ? `${failed} failed` : `all ${tests.length} passed`)
process.exit(failed ? 1 : 0)
