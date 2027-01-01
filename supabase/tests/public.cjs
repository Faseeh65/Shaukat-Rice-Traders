// Test closed mode offline with and without search indexing.
const { spawnSync } = require('node:child_process')
const { once } = require('node:events')
const { createServer } = require('node:http')
const candidate = process.argv.includes('--candidate')
const host = '127.0.0.1',
  port = candidate ? 5317 : 5320
Object.assign(process.env, {
  SUPABASE_URL: 'https://disabled.invalid',
  SUPABASE_PUBLISHABLE_KEY: '',
  RICE_VIEW_URL: '',
  VERCEL_ENV: 'development',
  VERCEL: '',
  ALLOW_INDEXING: String(candidate),
  SITE_ORIGIN: candidate ? 'https://rice.test' : '',
  NODE_ENV: 'production',
})
async function main() {
  const server = createServer().listen(port, host)
  await once(server, 'listening')
  const app = require('next')({ dev: false, hostname: host, port })
  await app.prepare()
  server.on('request', app.getRequestHandler())
  const child = require('node:child_process').spawn(
    process.execPath,
    ['verify_public.cjs', ...(candidate ? ['--candidate'] : [])],
    { stdio: 'inherit', windowsHide: true }
  )
  const [code] = await once(child, 'exit')
  server.close()
  await app.close()
  process.exit(code ?? 1)
}
if (process.argv.includes('--run')) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
} else {
  for (const options of [[], ['--candidate']]) {
    const result = spawnSync(process.execPath, [__filename, '--run', ...options], {
      stdio: 'inherit',
      windowsHide: true,
    })
    if (result.status !== 0) process.exit(1)
  }
}
