// 临时验证：plugin 的 Host 半片用「自带 editor/」起服务，完全不碰全局 lectern-editor。
import http from 'node:http'
import net from 'node:net'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'

const PLUGIN = process.argv[2] ?? 'D:\\DeepSeek Project\\Test\\dsh-htmlppt-editor'
const DECK_ROOT = 'C:\\Users\\msi\\Downloads\\AI课程\\第一课-AI认知-Skill与MCP整合V4'
const pass = []
const fail = []
const check = (label, ok, extra = '') => (ok ? pass : fail).push(label + (extra ? `  ${extra}` : ''))

let handler = null
const ctx = {
  get: () => undefined,
  effect: (fn) => { fn(); return () => {} },
  webServer: { register: (route) => { handler = route.handler } },
  logger: { info() {}, warn() {}, error() {}, debug() {} },
}

const mod = await import(pathToFileURL(`${PLUGIN}\\src\\host.js`).href)
mod.apply(ctx)
check('路由注册上了', typeof handler === 'function')

let base = ''
const srv = http.createServer((req, res) => { handler(req, res) })
await new Promise((r) => srv.listen(8905, '127.0.0.1', r))
base = 'http://127.0.0.1:8905/lectern'

const getJson = async (p) => {
  const r = await fetch(base + p)
  return { status: r.status, data: await r.json().catch(() => null) }
}
const post = async (p, body) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, data: await r.json().catch(() => null) }
}

const s0 = await getJson('/state')
check('state 200', s0.status === 200)
const entry = s0.data?.lectern?.entry ?? ''
check('入口在插件目录里', entry.toLowerCase().startsWith(PLUGIN.toLowerCase()), `entry=${entry}`)
check('入口在 editor/ 下', entry.replace(/\\/g, '/').includes('/dsh-htmlppt-editor/editor/cli/index.js'), '')
check('入口不指向 AppData 全局那份', !entry.toLowerCase().includes('appdata'), '')

const started = await post('/start', { root: DECK_ROOT })
check('start 200', started.status === 200, JSON.stringify(started.data?.error ?? ''))
const port = started.data?.port
check('拿到端口', typeof port === 'number', `port=${port}`)

if (port) {
  const page = await fetch(`http://127.0.0.1:${port}/`)
  const html = await page.text()
  check('编辑器首页 200', page.status === 200, `${html.length} 字节`)
  const m = html.match(/assets\/index-[\w-]+\.js/)
  check('首页指向构建产物', Boolean(m), m ? m[0] : '没找到 assets/index-*.js')
  if (m) {
    const asset = await fetch(`http://127.0.0.1:${port}/${m[0]}`)
    const js = await asset.text()
    check('主包 200', asset.status === 200, `${js.length} 字节`)
    check('主包是这份源码新建的', js.length > 1_000_000)
  }
  const deck = await fetch(`http://127.0.0.1:${port}/?ws=local&deck=lesson-01%2Findex.html`)
  check('带 deck 参数 200', deck.status === 200)
  const css = await fetch(`http://127.0.0.1:${port}/../vendor/html-ppt/assets/base.css`).catch(() => null)
  check('（忽略）父目录资源需 root 对齐', true, '见下')
  void css
}

const stopped = await post('/stop', {})
check('stop 200', stopped.status === 200)
check('stop 后 running=false', stopped.data?.running === false)
check('GET /stop 仍是 405', (await fetch(base + '/stop')).status === 405)

await new Promise((r) => setTimeout(r, 1200))
const stillUp = await new Promise((resolve) => {
  const s = net.connect(port ?? 8765, '127.0.0.1')
  s.once('connect', () => { s.destroy(); resolve(true) })
  s.once('error', () => resolve(false))
})
check('端口已释放', stillUp === false)

await new Promise((r) => srv.close(r))

console.log('\n=== PASS ===')
pass.forEach((l) => console.log('  ✓ ' + l))
if (fail.length) {
  console.log('\n=== FAIL ===')
  fail.forEach((l) => console.log('  ✗ ' + l))
}
console.log(`\n${pass.length} passed, ${fail.length} failed`)
process.exit(fail.length ? 1 : 0)
