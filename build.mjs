import { spawnSync } from 'node:child_process'
process.env.NEXT_TELEMETRY_DISABLED = '1'
const result = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build', '--webpack'], {
  stdio: 'inherit',
  windowsHide: true,
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
