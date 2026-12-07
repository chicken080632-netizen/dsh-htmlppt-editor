/**
 * dsh-htmlppt-editor 的浏览器半片：左侧栏一个入口 + main 里的面板。
 *
 * 手写的 CJS 工厂（不跑打包工具）：React 由宿主模块表提供，样式随组件内联。
 * 面板只做控制台的事——选目录、列 deck、起停 lectern、开浏览器；真正的编辑发生在
 * lectern 自己的页面上（独立端口），所以这里既不需要 iframe，也不需要主题穿透。
 */
window.__ModuleLoader__.load({
  id: 'dsh-htmlppt-editor',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PANEL_ID = 'lectern'
    const API = '/lectern'
    // 宿主没回报探测结果时（比如宿主半片还是旧版本）也用这两个常见名字兜底，
    // 打开失败会由 /open 回一句"打不开哪个浏览器"，不至于整条控件消失。
    const KNOWN_BROWSERS = [
      { id: 'edge', name: 'Microsoft Edge' },
      { id: 'chrome', name: 'Google Chrome' },
    ]
    // apply 拿到的 ctx 存在这里：组件里要用 uiWorkspace 弹宿主的目录选择器。
    let hostCtx = null

    const isEn = () => String((typeof document !== 'undefined' && document.documentElement.lang) || '').toLowerCase().startsWith('en')
    const t = (zh, en) => (isEn() ? en : zh)

    async function api(path, body) {
      const init = body === undefined
        ? { headers: {} }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      const res = await fetch(API + path, init)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      return data
    }

    const CSS = `
.lct-root { height: 100%; overflow: auto; padding: 26px 30px 44px; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, inherit); font-size: 14px; line-height: 1.55; }
.lct-page { max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.lct-head { display: flex; align-items: flex-start; gap: 14px; margin-bottom: 4px; }
.lct-head-main { flex: 1; min-width: 0; }
.lct-title { margin: 0; font-size: 21px; font-weight: 600; letter-spacing: -0.01em; }
.lct-sub { margin: 5px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary, #888); }
.lct-card { display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); }
.lct-card-head { display: flex; align-items: center; gap: 10px; }
.lct-card-title { margin: 0; font-size: 14px; font-weight: 600; }
.lct-grow { flex: 1; }
.lct-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.lct-input { flex: 1; min-width: 220px; height: 34px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.4)); border-radius: 8px; background: var(--dsw-alias-bg-base, transparent); color: inherit; font: inherit; font-size: 13px; }
.lct-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.lct-path { flex: 1; min-width: 220px; height: 34px; display: flex; align-items: center; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.3)); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06)); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; overflow: hidden; }
.lct-path-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lct-path.is-empty { font-family: inherit; font-size: 13px; color: var(--dsw-alias-label-secondary, #888); }
.lct-link { border: 0; background: none; padding: 0; color: var(--dsw-alias-brand-primary, #4d6bfe); font: inherit; font-size: 12.5px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.lct-link:hover { opacity: .8 }
.lct-link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 2px; border-radius: 3px; }
.lct-btn { height: 34px; padding: 0 14px; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.4)); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, transparent); color: inherit; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.lct-btn:hover:not(:disabled) { border-color: var(--dsw-alias-label-secondary, #888); }
.lct-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.lct-btn:disabled { opacity: 0.5; cursor: default; }
.lct-btn.is-primary { background: var(--dsw-alias-brand-primary, #4d6bfe); border-color: transparent; color: #fff; }
.lct-btn.is-danger { color: var(--dsw-alias-state-error-primary, #d33); border-color: currentColor; }
.lct-pill { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border: 1px solid currentColor; border-radius: 999px; font-size: 12px; color: var(--dsw-alias-state-idle-primary, #888); white-space: nowrap; }
.lct-pill.is-ok { color: var(--dsw-alias-state-success-primary, #2fa36b); }
.lct-pill.is-warn { color: var(--dsw-alias-state-warn-primary, #d99a1f); }
.lct-hint { margin: 0; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #888); }
.lct-browser { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; font-size: 12px; color: var(--dsw-alias-label-secondary, #888); }
.lct-select { height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2, #d0d0d0);
  background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #222); font: inherit; font-size: 12px; }
.lct-note { padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.25)); border-radius: 10px; background: var(--dsw-alias-bg-layer-2, transparent); font-size: 13px; }
.lct-note.is-error { color: var(--dsw-alias-state-error-primary, #d33); border-color: currentColor; }
.lct-list { display: flex; flex-direction: column; }
.lct-item { display: flex; align-items: center; gap: 10px; padding: 7px 6px; border-radius: 8px; cursor: pointer; }
.lct-item:hover { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.1)); }
.lct-item.is-active { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.1)); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary, #4d6bfe); }
.lct-item-main { flex: 1; min-width: 0; }
.lct-item-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lct-item-path { font-size: 11px; color: var(--dsw-alias-label-secondary, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lct-log { margin: 0; max-height: 170px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.5; white-space: pre-wrap; color: var(--dsw-alias-label-secondary, #888); }
.lct-empty { padding: 6px 4px; font-size: 13px; color: var(--dsw-alias-label-secondary, #888); }
@media (max-width: 640px) { .lct-root { padding: 18px 16px 36px; } .lct-input { min-width: 0; } }
`

    function Btn(props) {
      const cls = ['lct-btn']
      if (props.variant) cls.push(`is-${props.variant}`)
      return h('button', {
        type: 'button',
        className: cls.join(' '),
        onClick: props.onClick,
        disabled: Boolean(props.disabled),
        title: props.title,
      }, props.children)
    }

    function Pill(props) {
      const cls = ['lct-pill']
      if (props.tone) cls.push(`is-${props.tone}`)
      return h('span', { className: cls.join(' ') }, props.children)
    }

    function Card(props) {
      return h('section', { className: 'lct-card' }, props.children)
    }

    function LecternPage() {
      const [state, setState] = React.useState(null)
      const [root, setRoot] = React.useState('')
      const [decks, setDecks] = React.useState([])
      const [scanned, setScanned] = React.useState(false)
      const [manual, setManual] = React.useState(false)
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      // 轮询失败留下的错误，等下一次成功再清掉；用户操作导致的错误由各操作自己清。
      const pollFailed = React.useRef(false)
      // 列表里点中的那份 deck ——「打开编辑器」优先用它，没有就用第一份。
      const [active, setActive] = React.useState('')
      // 用哪个浏览器打开编辑器（'' = 系统默认）。Chrome 在这台机器上放 deck 的
      // 动画会掉帧，所以允许换浏览器。
      const [browser, setBrowser] = React.useState('')

      const refresh = React.useCallback(async () => {
        try {
          const data = await api('/state')
          setState(data)
          setRoot(prev => prev || data.root || (data.settings && data.settings.root) || '')
          if (pollFailed.current) {
            pollFailed.current = false
            setError('')
          }
        } catch (err) {
          pollFailed.current = true
          setError(err.message)
        }
      }, [])

      React.useEffect(() => {
        refresh()
        const timer = setInterval(refresh, 4000)
        return () => clearInterval(timer)
      }, [refresh])

      // 浏览器偏好跟着设置走一次（之后以面板里的选择为准）。
      const browserSynced = React.useRef(false)
      React.useEffect(() => {
        if (browserSynced.current || !state || !state.settings) return
        browserSynced.current = true
        if (state.settings.browser) setBrowser(state.settings.browser)
      }, [state])

      // 面板一打开就把目录里的 deck 列出来：否则「打开编辑器」没有可落脚的目标，
      // 用户点下去只能看到编辑器的欢迎页，以为入口丢了。
      const autoScanned = React.useRef('')
      React.useEffect(() => {
        const target = (state && state.root) || root
        if (!target || !target.trim() || autoScanned.current === target) return
        autoScanned.current = target
        void scan(target)
        // scan 只依赖 api，每次渲染都是同一个实现，不用进依赖表。
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [state, root])

      const scan = async (override) => {
        const target = typeof override === 'string' ? override : root
        setBusy('scan')
        setError('')
        setNotice('')
        try {
          const data = await api('/decks', { root: target })
          const rows = data.decks || []
          setDecks(rows)
          setScanned(true)
          setActive(prev => (prev && rows.some(row => row.rel === prev) ? prev : ''))
        } catch (err) {
          setError(err.message)
        } finally {
          setBusy('')
        }
      }

      // 目录不再靠手输：点按钮弹宿主的原生目录选择器（uiWorkspace.pickDirectory）。
      // 老宿主没有这个服务、或用户想粘路径时，退回手动输入。
      const pick = async () => {
        // 两种取法都兜住：dsh-pet 用 ctx.get?.('uiWorkspace')，dsh-guizang-design 直接读 ctx.uiWorkspace。
        const workspace = hostCtx
          ? (typeof hostCtx.get === 'function' ? hostCtx.get('uiWorkspace') : null) || hostCtx.uiWorkspace || null
          : null
        if (!workspace || typeof workspace.pickDirectory !== 'function') {
          setManual(true)
          setError(t('这个界面没有文件夹选择器，请直接粘路径。', 'No folder picker in this UI — paste the path instead.'))
          return
        }
        setBusy('pick')
        setError('')
        setNotice('')
        try {
          const picked = await workspace.pickDirectory()
          if (typeof picked !== 'string' || !picked.trim()) return
          setRoot(picked)
          setScanned(false)
          setDecks([])
          setActive('')
          autoScanned.current = picked
          await scan(picked)
        } catch (err) {
          setError(err.message || String(err))
        } finally {
          setBusy('')
        }
      }

      const start = async () => {
        setBusy('start')
        setError('')
        setNotice('')
        try {
          const data = await api('/start', { root })
          setState(data)
          setNotice(t('编辑服务已启动。', 'Editor server is running.'))
        } catch (err) {
          setError(err.message)
          refresh()
        } finally {
          setBusy('')
        }
      }

      const stop = async () => {
        setBusy('stop')
        setError('')
        setNotice('')
        try {
          setState(await api('/stop', {}))
          setNotice(t('编辑服务已停止。', 'Editor server stopped.'))
        } catch (err) {
          setError(err.message)
        } finally {
          setBusy('')
        }
      }

      // 「打开编辑器」一定要落在编辑器上：编辑器地址带 &deck= 才是编辑界面，
      // 光 ?ws=local 是它的欢迎页，用户会以为入口丢了。
      const preferredDeck = () => {
        if (active) return active
        const deck = decks.filter(row => row.deck)[0]
        if (deck) return deck.rel
        return decks[0] ? decks[0].rel : ''
      }

      const openEditor = async (deckRel) => {
        setError('')
        setNotice('')
        try {
          const current = state && state.running && state.root === root ? state : await api('/start', { root })
          setState(current)
          if (!current.running) throw new Error(t('服务没起来，先看下面的日志。', 'The server is not running — check the log below.'))
          let deck = deckRel || preferredDeck()
          if (!deck) {
            const data = await api('/decks', { root })
            const rows = data.decks || []
            setDecks(rows)
            setScanned(true)
            const first = rows.filter(row => row.deck)[0] || rows[0]
            deck = first ? first.rel : ''
          }
          const base = current.url || `http://127.0.0.1:${current.port}/?ws=local`
          // panels=on：编辑器默认开在「安静房间」（没有缩略图/工具栏），链接必须显式要面板，
          // 否则用户看到的就是一屏没有入口的画面。
          const url = deck ? `${base}&deck=${encodeURIComponent(deck)}&panels=on` : `${base}&panels=on`
          // 由 Host 代开：编辑器是网页，自己换不了浏览器，而 Chrome 在这台机器上放
          // deck 的动画会掉帧（同一份 HTML 在 Edge 里是流畅的）。
          let opened = false
          try {
            const query = deck ? `?ws=local&deck=${encodeURIComponent(deck)}&panels=on` : '?ws=local&panels=on'
            await api('/open', { browser, query })
            opened = true
            if (browser && state && state.settings && state.settings.browser !== browser) {
              setState({ ...state, settings: { ...state.settings, browser } })
            }
          } catch (err) {
            // Host 打不开（没装那个浏览器、权限被拦）：退回本页的 window.open。
            setNotice(t(`用 ${browser || '默认浏览器'} 打开失败，改用当前浏览器：${err.message}`,
              `Could not open ${browser || 'the browser'}: ${err.message} — opening here instead.`))
          }
          if (!opened) window.open(url, '_blank', 'noopener,noreferrer')
          if (!deck) {
            setNotice(t('编辑器已经打开，但它还没拿到具体哪份 deck：在列表里点一份再试。',
              'The editor opened without a deck — pick one from the list and try again.'))
          }
        } catch (err) {
          setError(err.message)
        }
      }

      const running = Boolean(state && state.running)
      const found = Boolean(state && state.lectern && state.lectern.found)
      const browsers = (state && state.browsers) || []
      const decksOnly = decks.filter(row => row.deck)
      const others = decks.filter(row => !row.deck)

      return h('div', { className: 'lct-root' },
        h('style', null, CSS),
        h('div', { className: 'lct-page' },
          h('header', { className: 'lct-head' },
            h('div', { className: 'lct-head-main' },
              h('h1', { className: 'lct-title' }, t('HTML PPT 编辑器', 'HTML PPT editor')),
              h('p', { className: 'lct-sub' }, t(
                '在浏览器里直接改 AI 生成的 HTML 幻灯片，保存写回原文件，不用再叫 agent 重跑。',
                'Edit AI-generated HTML slides in the browser; saves go back into the same file, no agent round trip.',
              )),
            ),
            h(Pill, { tone: running ? 'ok' : found ? null : 'warn' },
              running ? `${t('运行中', 'Running')} · ${state.port}` : found ? t('未启动', 'Stopped') : t('没装 lectern', 'Not installed'),
            ),
          ),

          error ? h('div', { className: 'lct-note is-error' }, error) : null,
          notice ? h('div', { className: 'lct-note' }, notice) : null,

          h(Card, null,
            h('div', { className: 'lct-card-head' },
              h('h2', { className: 'lct-card-title' }, t('1 · 幻灯片目录', '1 · Deck folder')),
              h('span', { className: 'lct-grow' }),
              h(Btn, { onClick: scan, disabled: busy === 'scan' || !root.trim() }, busy === 'scan' ? t('扫描中…', 'Scanning…') : t('扫描 deck', 'Scan')),
            ),
            h('div', { className: 'lct-row' },
              manual
                ? h('input', {
                  className: 'lct-input',
                  value: root,
                  spellCheck: false,
                  autoFocus: true,
                  placeholder: 'C:\\path\\to\\deck-parent-folder',
                  onChange: (event) => { setRoot(event.target.value); setScanned(false); setDecks([]) },
                  'aria-label': t('幻灯片目录', 'Deck folder'),
                })
                : h('div', { className: 'lct-path' + (root ? '' : ' is-empty'), title: root || '' },
                  h('span', { className: 'lct-path-text' }, root || t('还没选文件夹', 'No folder selected')),
                ),
              manual ? null : h(Btn, { onClick: pick, disabled: busy === 'pick' },
                busy === 'pick' ? t('选择中…', 'Picking…') : t('选择文件夹…', 'Choose folder…'),
              ),
            ),
            h('div', { className: 'lct-row' },
              h('button', {
                type: 'button',
                className: 'lct-link',
                onClick: () => setManual(prev => !prev),
              }, manual ? t('改用文件夹选择器', 'Use the folder picker') : t('手动输入路径', 'Type the path instead')),
            ),
            h('p', { className: 'lct-hint' }, t(
              '要选「deck 的上一层」：deck 常把 vendor/、assets/ 之类放在同级或上一层，选中 deck 自己那层会让这些样式表 404。',
              'Pick the folder one level above the deck: decks usually reference vendor/ and assets/ from there, and pointing at the deck folder itself makes those stylesheets 404.',
            )),
          ),

          scanned ? h(Card, null,
            h('div', { className: 'lct-card-head' },
              h('h2', { className: 'lct-card-title' }, t('2 · 找到的幻灯片', '2 · Decks found')),
              h('span', { className: 'lct-grow' }),
              h('span', { className: 'lct-hint' }, `${decksOnly.length} ${t('个 deck', 'decks')} · ${others.length} ${t('个普通页面', 'other pages')}`),
            ),
            decks.length === 0
              ? h('p', { className: 'lct-empty' }, t('这个目录下没找到 .html 文件。', 'No .html files in that folder.'))
              : h('div', { className: 'lct-list' },
                decksOnly.concat(others).map(row => h('div', {
                  className: 'lct-item' + (active === row.rel ? ' is-active' : ''),
                  key: row.rel,
                  onClick: () => setActive(row.rel),
                },
                  h('div', { className: 'lct-item-main' },
                    h('div', { className: 'lct-item-name' }, `${row.name}${row.card ? t('（卡片）', ' (cards)') : row.page ? t('（网页）', ' (web page)') : row.deck ? '' : t('（不像幻灯片）', ' (not a deck)')}`),
                    h('div', { className: 'lct-item-path', title: row.rel }, row.rel),
                  ),
                  h(Btn, { onClick: () => { setActive(row.rel); openEditor(row.rel) } }, t('在浏览器编辑', 'Edit in browser')),
                )),
              ),
            decks.length > 0 && decksOnly.length === 0
              ? h('p', { className: 'lct-hint' }, t(
                '这些都不太像幻灯片。如果 deck 就在里面却打不开样式，把目录换到它的上一层再扫一次。',
                'None of these look like decks. If a deck is in here but loads without styles, pick its parent folder and scan again.',
              ))
              : null,
          ) : null,

          h(Card, null,
            h('div', { className: 'lct-card-head' },
              h('h2', { className: 'lct-card-title' }, t('3 · 编辑服务', '3 · Editor server')),
              h('span', { className: 'lct-grow' }),
              h(Btn, { onClick: running ? stop : start, disabled: busy === 'start' || busy === 'stop' || !root.trim(), variant: running ? 'danger' : 'primary' },
                busy === 'start' ? t('启动中…', 'Starting…') : running ? t('停止', 'Stop') : t('启动', 'Start'),
              ),
              h(Btn, { onClick: () => openEditor(null), disabled: !root.trim() }, t('打开编辑器', 'Open editor')),
            ),
            h('p', { className: 'lct-hint' }, active
              ? t(`「打开编辑器」会直接进到 ${active} 的编辑界面。`, `"Open editor" goes straight into the editor for ${active}.`)
              : t('「打开编辑器」会进到编辑界面（默认第一份 deck）；想改哪一份，先在列表里点一行。',
                '"Open editor" opens the editor (the first deck by default); click a row in the list to pick another.')),
            h('div', { className: 'lct-row' },
              h(Pill, { tone: running ? 'ok' : null }, running ? `127.0.0.1:${state.port}` : t('未运行', 'Not running')),
              h(Pill, { tone: found ? null : 'warn' }, found ? t('已找到编辑器', 'Editor found') : t('编辑器缺失', 'Editor missing')),
              h('label', { className: 'lct-browser' },
                h('span', null, t('用哪个浏览器打开', 'Open in')),
                h('select', {
                  className: 'lct-select',
                  value: browser,
                  onChange: (e) => setBrowser(e.target.value),
                },
                  h('option', { value: '' }, t('系统默认', 'System default')),
                  (browsers.length > 0 ? browsers : KNOWN_BROWSERS).map(b => h('option', { key: b.id, value: b.id }, b.name)),
                ),
              ),
            ),
            found ? null : h('p', { className: 'lct-hint' }, t(
              '包里自带的编辑器不见了（editor/cli/index.js）。重装一次本插件即可，不用去装 lectern-editor。',
              'The bundled editor is missing (editor/cli/index.js). Reinstall this plugin — no lectern-editor install needed.',
            )),
            found || !(state && state.package) ? null : h('details', null,
              h('summary', { className: 'lct-hint' }, t('它在哪找的（排查用）', 'Where it looked (for troubleshooting)')),
              h('pre', { className: 'lct-log' }, [state.package.root].concat(state.package.candidates || []).join('\n')),
            ),
            state && state.log ? h('details', null,
              h('summary', { className: 'lct-hint' }, t('服务日志', 'Server log')),
              h('pre', { className: 'lct-log' }, state.log),
            ) : null,
          ),

          h('p', { className: 'lct-hint' }, t(
            '编辑在 lectern 自己的标签页里进行：拖拽、双击改字、Ctrl+S 写回原文件。导航箭头和页码是 deck 的运行时脚本生成的，改了不会保存。面板的开关在「插件」页；这里管的是编辑服务的开关。',
            'Editing happens in the Lectern tab: drag, double-click to edit text, Ctrl+S writes back. Nav arrows and page numbers come from the deck runtime script, so edits there do not persist. Turn this bundle on or off on the Plugins page; the switches here control the editor server.',
          )),
        ),
      )
    }

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block' },
      },
      h('rect', { x: 2.75, y: 3.5, width: 18.5, height: 12.5, rx: 2.2 }),
      h('path', { d: 'M5.75 7.5h7.5' }),
      h('path', { d: 'M5.75 11h4.5' }),
      h('path', { d: 'M8.75 19.5h6.5' }),
      h('path', { d: 'M13 12.6l5.2 2.1-2.25 0.95-0.95 2.25z', fill: 'currentColor', stroke: 'none' }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        hostCtx = ctx
        // 面板：侧栏点了那枚图标之后 main 显示它。
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, LecternPage))
        // 侧栏图标：label 是 thunk，每次投影重读，换语言自动跟随。
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 7,
          label: () => t('HTML PPT 编辑器', 'HTML PPT editor'),
        }, PanelIcon))
      },
    }
  },
})
