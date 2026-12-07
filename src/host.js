/**
 * dsh-htmlppt-editor 的 Host 半片。
 *
 * 它只做三件事：
 *   1. 找到自带的编辑器（`editor/cli/index.js`，完整源码在 `editor/src`，构建产物在 `editor/dist`）；
 *   2. 按面板的请求起一个只监听 127.0.0.1 的编辑器进程，并负责收尸；
 *   3. 在 DSH 自己的 Web 服务上挂 /lectern 路由，让浏览器半片能查状态、启动、停止、列 deck。
 *
 * 编辑器是独立的前端页面，在独立端口上跑；这里不代理它的静态资源。
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROUTE = '/lectern'
const POST_ONLY = new Set(['/start', '/stop', '/decks', '/open'])
const DEFAULT_PORT = 8765
const PORT_SCAN = 40
const READY_TIMEOUT = 20000
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', 'dist', '.cache', '.next'])
const DECK_MARK = /class\s*=\s*["'][^"']*\bslide\b|reveal\.js|data-slide/i

/** 正在跑的 lectern 进程与它当前的根目录。插件卸载时会被收掉。 */
const runtime = { child: null, port: null, root: null, log: '' }

// ------------------------------------------------------------------ 设置

function settingsFile() {
  return join(homedir(), '.dsh', 'dsh-htmlppt-editor.json')
}

/** 以前的名字写过设置，读得到就继续用（dsh-lectern-panel → @local/dsh-lectern）。 */
function legacySettingsFiles() {
  return ['dsh-lectern-panel.json', 'lectern.json'].map((name) => join(homedir(), '.dsh', name))
}

async function readFileJson(file) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

async function readSettings() {
  const own = await readFileJson(settingsFile())
  if (own) return own
  for (const file of legacySettingsFiles()) {
    const previous = await readFileJson(file)
    if (previous) return previous
  }
  return {}
}

async function writeSettings(patch) {
  try {
    const next = { ...(await readSettings()), ...patch }
    await mkdir(dirname(settingsFile()), { recursive: true })
    await writeFile(settingsFile(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    // 记不住上次用的目录不影响编辑，静默即可。
  }
}

// ------------------------------------------------------------- 编辑器本体

/**
 * 包根。宿主不一定把 `src/host.js` 原样 import 进来（有的加载器会先打包/转写到缓存目录），
 * 所以 `import.meta.url` 只能当第一条线索，拿不到就退回模块解析与 profile 目录，
 * 每一步都单独 try：这里抛错会让整个面板变成一行红字。
 */
const PACKAGE_NAME = 'dsh-htmlppt-editor'
let cachedPackageRoot = null

function packageRootCandidates() {
  const list = []
  try {
    if (import.meta.url) list.push(dirname(dirname(fileURLToPath(import.meta.url))))
  } catch {
    // 没有 import.meta.url：下面的线索继续
  }
  for (const base of [import.meta.url, join(process.cwd(), 'noop.js')]) {
    try {
      const require = createRequire(base || join(process.cwd(), 'noop.js'))
      list.push(dirname(require.resolve(`${PACKAGE_NAME}/package.json`)))
    } catch {
      // 解析不到就算了
    }
  }
  if (process.env.DSH_PROFILE_DIR) {
    list.push(join(process.env.DSH_PROFILE_DIR, 'node_modules', PACKAGE_NAME))
  }
  list.push(join(process.cwd(), 'node_modules', PACKAGE_NAME))
  return [...new Set(list)]
}

/** 包根（第一个真的含 `editor/cli/index.js` 的候选）。 */
function packageRoot() {
  if (cachedPackageRoot) return cachedPackageRoot
  const candidates = packageRootCandidates()
  const hit = candidates.find((dir) => existsSync(join(dir, 'editor', 'cli', 'index.js'))) ?? candidates[0]
  cachedPackageRoot = hit
  return hit
}

/**
 * 本包自带的编辑器：`editor/` 是完整的上游源码 + 构建产物，和 npm 上的 lectern-editor 无关，
 * 也不要求用户全局安装。要改编辑器功能，就改 `editor/src`，再 `cd editor && npm run build`
 * 重新生成 `editor/dist`（运行时实际加载的就是 dist）。
 */
function bundledEntry() {
  for (const dir of packageRootCandidates()) {
    const found = join(dir, 'editor', 'cli', 'index.js')
    try {
      if (existsSync(found)) {
        cachedPackageRoot = dir
        return found
      }
    } catch {
      // 候选目录不可用就继续
    }
  }
  return null
}

/** 兜底：机器上全局装过的 lectern-editor（内置那份丢了才用得上）。 */
function globalEntries() {
  const list = []
  for (const prefix of [process.env.APPDATA, process.env.LOCALAPPDATA]) {
    if (prefix) list.push(join(prefix, 'npm', 'node_modules', 'lectern-editor', 'cli', 'index.js'))
  }
  list.push(join(homedir(), '.npm-global', 'lib', 'node_modules', 'lectern-editor', 'cli', 'index.js'))
  list.push('/usr/local/lib/node_modules/lectern-editor/cli/index.js')
  list.push('/opt/homebrew/lib/node_modules/lectern-editor/cli/index.js')
  return list
}

/** 可能的入口，按可信度排序：手填的 → 自带的 → 全局的。 */
function entryCandidates(configured) {
  const list = []
  if (typeof configured === 'string' && configured.trim()) list.push(configured.trim())
  const bundled = bundledEntry()
  if (bundled) list.push(bundled)
  list.push(...globalEntries())
  return list
}

/** 解析出真正存在的 cli/index.js；找不到返回 null。 */
function resolveLectern(configured) {
  for (const candidate of entryCandidates(configured)) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    } catch {
      // 权限或路径问题，继续试下一个。
    }
  }
  return null
}

// ------------------------------------------------------------------ 端口

function portFree(port) {
  return new Promise((done) => {
    const probe = net.createServer()
    probe.once('error', () => done(false))
    probe.once('listening', () => probe.close(() => done(true)))
    probe.listen(port, '127.0.0.1')
  })
}

async function pickPort(preferred) {
  const base = Number.isInteger(preferred) && preferred > 0 && preferred < 65536 ? preferred : DEFAULT_PORT
  for (let offset = 0; offset < PORT_SCAN; offset++) {
    const candidate = base + offset
    if (candidate > 65535) break
    if (await portFree(candidate)) return candidate
  }
  throw new Error(`从 ${base} 起的 ${PORT_SCAN} 个端口都被占用了，先关掉别的 lectern 再试。`)
}

// ------------------------------------------------------------------ 进程

/**
 * 用当前运行时自己的可执行文件启动 node 脚本：Electron 里 process.execPath 是 electron.exe，
 * 配合 ELECTRON_RUN_AS_NODE=1 就是一个 node；纯 node 运行时这个变量没有副作用。
 */
function spawnEntry(executable, entry, args, env) {
  return spawn(executable, [entry, ...args], {
    cwd: dirname(entry),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
}

function waitReady(port, isDead) {
  const deadline = Date.now() + READY_TIMEOUT
  const url = `http://127.0.0.1:${port}/`
  return new Promise((done, fail) => {
    const tick = async () => {
      if (isDead()) {
        fail(new Error('lectern 进程启动后立刻退出了，看下面的日志。'))
        return
      }
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(1200) })
        if (res.status < 500) {
          done()
          return
        }
      } catch {
        // 还没起来，继续等。
      }
      if (Date.now() > deadline) {
        fail(new Error(`等了 ${Math.round(READY_TIMEOUT / 1000)} 秒，lectern 还没在这个端口上响应。`))
        return
      }
      setTimeout(tick, 250)
    }
    tick()
  })
}

function logChunk(chunk) {
  runtime.log = `${runtime.log}${chunk}`.slice(-6000)
}

async function startServer(options) {
  const root = resolve(String(options?.root ?? '').trim() || '')
  const known = existsSync(root) ? statSync(root) : null
  if (!known) throw new Error(`目录不存在：${root}`)
  if (!known.isDirectory()) throw new Error(`这里要的是 deck 的上一层目录，不是文件：${root}`)

  const settings = await readSettings()
  const entry = resolveLectern(settings.entry)
  if (!entry) {
    throw new Error('没找到自带编辑器：dsh-lectern-panel 的 editor/cli/index.js 不见了，重装本插件。')
  }
  const distIndex = join(dirname(dirname(entry)), 'dist', 'index.html')
  if (!existsSync(distIndex)) throw new Error(`自带编辑器不完整，缺 ${distIndex}，重装本插件。`)

  await stopServer()
  const port = await pickPort(settings.port)

  // 先试运行时自带的 node，再退回 PATH 上的 node。
  // LECTERN_USE_BUILT_DIST=1：内置分发信任随包提交的 editor/dist，不在用户机器上重跑构建
  // （包里没有 node_modules，解包后目录 mtime 又比 dist 新，不跳过会直接退出）。
  const sharedEnv = { NO_COLOR: '1', LECTERN_USE_BUILT_DIST: '1' }
  const attempts = [
    { label: 'bundled', executable: process.execPath, env: { ...process.env, ...sharedEnv, ELECTRON_RUN_AS_NODE: '1' } },
    { label: 'path', executable: 'node', env: { ...process.env, ...sharedEnv } },
  ]
  const failures = []
  for (const attempt of attempts) {
    runtime.log = ''
    let dead = false
    const child = spawnEntry(attempt.executable, entry, [root, '--port', String(port), '--host', '127.0.0.1', '--no-open'], attempt.env)
    child.stdout?.on('data', logChunk)
    child.stderr?.on('data', logChunk)
    child.once('error', (error) => {
      dead = true
      logChunk(`\n[spawn failed] ${error?.message ?? error}`)
    })
    child.once('exit', (code, signal) => {
      dead = true
      logChunk(`\n[lectern exited code=${code} signal=${signal}]`)
      // 进程被别人（或系统）收掉时，面板不该还显示「运行中」。
      if (runtime.child === child) {
        runtime.child = null
        runtime.port = null
        runtime.log = `${runtime.log}\n[编辑服务已退出，可以重新启动]`.trim()
      }
    })
    runtime.child = child
    runtime.port = port
    runtime.root = root
    try {
      await waitReady(port, () => dead)
      await writeSettings({ root, port })
      return snapshot(await readSettings())
    } catch (error) {
      failures.push(`${attempt.label}: ${error?.message ?? error}`)
      await stopServer()
    }
  }
  throw new Error(`lectern 启动失败。\n${failures.join('\n')}\n${runtime.log.slice(-1200)}`)
}

async function stopServer() {
  const child = runtime.child
  runtime.child = null
  runtime.port = null
  if (!child) return
  await new Promise((done) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      done()
    }
    child.once('exit', finish)
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      } else {
        child.kill('SIGTERM')
      }
    } catch {
      // 已经没了。
    }
    setTimeout(finish, 4000)
  })
}

// ------------------------------------------------------------------ deck 扫描

function collectDecks(root) {
  const found = []
  const walk = (dir, depth) => {
    if (depth > 4 || found.length >= 300) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (found.length >= 300) return
      if (entry.name.startsWith('.')) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full, depth + 1)
        continue
      }
      if (!entry.isFile() || !/\.html?$/i.test(entry.name)) continue
      let isDeck = false
      let isCard = false
      let isPage = false
      try {
        const info = statSync(full)
        if (info.size <= 8_000_000) {
          const html = readFileSync(full, 'utf8').slice(0, 400_000)
          isCard = /<html\b[^>]*\bdata-medium\s*=\s*["']card["']/i.test(html)
            && /<section\b[^>]*\bclass\s*=\s*["'][^"']*\bposter\b/i.test(html)
          isPage = /<html\b[^>]*\bdata-medium\s*=\s*["']page["']/i.test(html)
          isDeck = isCard || isPage || DECK_MARK.test(html)
        }
      } catch {
        // 读不了就按普通 html 列出来。
      }
      found.push({ rel: relative(root, full).split(sep).join('/'), name: entry.name, deck: isDeck, card: isCard, page: isPage })
    }
  }
  walk(root, 0)
  found.sort((a, b) => (a.deck === b.deck ? a.rel.localeCompare(b.rel) : a.deck ? -1 : 1))
  return found
}

// ---------------------------------------------------------------- 浏览器

/**
 * Chrome 放动画会掉帧、Edge 不会（同一份 HTML、同一个引擎，差在各自的 GPU/内存
 * 策略）。编辑器是网页，自己换不了浏览器，所以由 Host 代劳：面板里选一个，这里用
 * 它的可执行文件新开窗口。
 */
function browserCandidates() {
  const list = []
  const add = (id, name, paths) => {
    const found = paths.find((p) => p && existsSync(p))
    if (found) list.push({ id, name, path: found })
  }
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles ?? 'C:\\Program Files'
    const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    const local = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
    add('edge', 'Microsoft Edge', [
      join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ])
    add('chrome', 'Google Chrome', [
      join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ])
    add('firefox', 'Mozilla Firefox', [
      join(pf, 'Mozilla Firefox', 'firefox.exe'),
      join(pf86, 'Mozilla Firefox', 'firefox.exe'),
    ])
  } else if (process.platform === 'darwin') {
    add('edge', 'Microsoft Edge', ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'])
    add('chrome', 'Google Chrome', ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'])
    add('firefox', 'Mozilla Firefox', ['/Applications/Firefox.app/Contents/MacOS/firefox'])
  } else {
    const dirs = (process.env.PATH ?? '').split(':')
    const find = (bins) => bins.map((b) => dirs.map((d) => join(d, b)).find((p) => existsSync(p))).find(Boolean)
    for (const [id, name, bins] of [
      ['edge', 'Microsoft Edge', ['microsoft-edge', 'microsoft-edge-stable']],
      ['chrome', 'Google Chrome', ['google-chrome', 'google-chrome-stable', 'chromium']],
      ['firefox', 'Mozilla Firefox', ['firefox']],
    ]) {
      const hit = find(bins)
      if (hit) list.push({ id, name, path: hit })
    }
  }
  return list
}

/** 只允许打开本机这个编辑器；query 是 `?ws=local&deck=…` 这种尾巴。 */
function editorUrl(query) {
  if (!runtime.port) return null
  const tail = typeof query === 'string' && query.startsWith('?') ? query : '?ws=local'
  return `http://127.0.0.1:${runtime.port}/${tail}`
}

/** Opens `url` in the chosen browser ('' = the system default). */
function openInBrowser(id, url) {
  const known = id ? browserCandidates().find((b) => b.id === id) : null
  if (id && !known) return { opened: false, error: `没找到这个浏览器：${id}` }
  if (!id) {
    const [cmd, args] = process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
    spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    return { opened: true }
  }
  const args = id === 'firefox' ? ['-new-window', url] : ['--new-window', url]
  spawn(known.path, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  return { opened: true }
}

// ------------------------------------------------------------------ 状态与路由

function snapshot(settings) {
  const entry = resolveLectern(settings?.entry)
  const running = Boolean(runtime.child) && Boolean(runtime.port)
  return {
    running,
    port: runtime.port,
    root: runtime.root ?? settings?.root ?? '',
    url: running ? `http://127.0.0.1:${runtime.port}/?ws=local` : null,
    log: runtime.log.slice(-2500),
    lectern: { found: Boolean(entry), entry: entry ?? null },
    /** 排查用：包根解析到哪、候选有哪些（面板把它摊在「服务日志」里）。 */
    package: { root: packageRoot(), candidates: packageRootCandidates() },
    settings: { root: settings?.root ?? '', port: settings?.port ?? DEFAULT_PORT, browser: settings?.browser ?? '' },
    browsers: browserCandidates().map(({ id, name }) => ({ id, name })),
  }
}


function json(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function readBody(req) {
  return new Promise((done, fail) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_000_000) {
        fail(new Error('请求体太大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return done({})
      try {
        done(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        done({})
      }
    })
    req.on('error', fail)
  })
}

async function route(ctx, req, res) {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(ROUTE) ? url.pathname.slice(ROUTE.length) || '/' : url.pathname
  const method = req.method ?? 'GET'

  if (method === 'GET' && (path === '/' || path === '/state')) {
    const settings = await readSettings()
    json(res, 200, snapshot(settings))
    return
  }

  if (method === 'POST' && path === '/start') {
    const body = await readBody(req)
    const settings = await readSettings()
    if (body?.port !== undefined && Number.isInteger(body.port)) await writeSettings({ port: body.port })
    const next = await startServer({ root: body?.root ?? settings.root })
    json(res, 200, next)
    return
  }

  if (method === 'POST' && path === '/stop') {
    await stopServer()
    json(res, 200, snapshot(await readSettings()))
    return
  }

  if (method === 'POST' && path === '/decks') {
    const body = await readBody(req)
    const settings = await readSettings()
    const root = resolve(String(body?.root ?? settings.root ?? '').trim() || '')
    const known = existsSync(root) ? statSync(root) : null
    if (!known || !known.isDirectory()) {
      json(res, 400, { error: `目录不存在：${root}` })
      return
    }
    await writeSettings({ root })
    json(res, 200, { root, decks: collectDecks(root) })
    return
  }

  if (method === 'POST' && path === '/open') {
    const body = await readBody(req)
    const url = editorUrl(body?.query)
    if (!url) {
      json(res, 409, { error: '编辑服务还没启动，先点「启动」。' })
      return
    }
    const browser = typeof body?.browser === 'string' ? body.browser.trim() : ''
    const result = openInBrowser(browser, url)
    if (!result.opened) {
      json(res, 400, { error: result.error ?? '打不开这个浏览器。' })
      return
    }
    await writeSettings({ browser })
    json(res, 200, { opened: true, url, browser })
    return
  }

  // 接口存在但不接受这个方法时，别回「未知的路由」，否则一眼看不出是方法用错了。
  if (POST_ONLY.has(path)) {
    json(res, 405, { error: `${path} 只接受 POST，收到的是 ${method}` })
    return
  }

  json(res, 404, { error: `未知的路由：${method} ${path}` })
}

export const name = 'dsh-htmlppt-editor'

export const inject = ['webServer', 'connection']

/**
 * 排查用的小日志：`~/.dsh/dsh-htmlppt-editor.log`。宿主把 Host 半片塞进什么加载器里，
 * 从外面是看不见的，所以每次 apply 把"包根解析到哪、编辑器找到没有"写一行，出问题有据可查。
 */
function trace(line) {
  try {
    const file = join(homedir(), '.dsh', 'dsh-htmlppt-editor.log')
    if (existsSync(file) && statSync(file).size > 256_000) return
    const stamp = new Date().toISOString()
    appendFile(file, `${stamp} ${line}\n`, 'utf8').catch(() => {})
  } catch {
    // 写不进去不影响功能
  }
}

export function apply(ctx) {
  const entry = resolveLectern()
  trace(`apply pkg=${packageRoot()} entry=${entry ?? 'none'} candidates=[${packageRootCandidates().join(' | ')}]`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE,
    handler: async (req, res) => {
      try {
        // Web 服务不替插件路由鉴权，每个请求自己过一遍 Host/Origin 与登录凭证检查。
        const rejection = ctx.get('connection')?.requestRejection?.({ headers: req.headers })
        if (rejection) {
          json(res, rejection, { error: '未授权' })
          return
        }
        await route(ctx, req, res)
      } catch (error) {
        if (res.headersSent) {
          res.end()
          return
        }
        json(res, error?.status && Number.isInteger(error.status) ? error.status : 500, {
          error: error?.message ? String(error.message) : String(error),
        })
      }
    },
  }), 'dsh-lectern: /lectern routes')

  // 插件被关掉时别留下一个孤儿 lectern（它还在写用户的 deck 文件）。
  ctx.effect(() => () => {
    stopServer().catch(() => {})
  }, 'dsh-lectern: stop the editor process on unload')
}
