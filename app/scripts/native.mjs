// The database module must be the Electron build, not the Node one. Runs after npm install.
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const electron = require('electron/package.json').version
try {
  execSync(`npx prebuild-install --runtime=electron --target=${electron} --arch=x64 --platform=win32`, { cwd: 'node_modules/better-sqlite3-multiple-ciphers', stdio: 'inherit' })
} catch {
  console.warn('Could not fetch the Electron build of the database module. Run: npx electron-rebuild -f -w better-sqlite3-multiple-ciphers')
}
