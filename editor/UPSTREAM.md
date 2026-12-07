# 上游来源（vendored upstream source）

`editor/` 是 Lectern 编辑器的**完整上游源码 + 本地构建产物**，整体放进本仓库，所以
dsh-htmlppt-editor 不依赖 npm 上的 `lectern-editor`，也不需要用户全局安装任何东西。

| 项 | 值 |
| --- | --- |
| 上游仓库 | https://github.com/calumhrmurray/lectern |
| 取用版本 | `lectern-editor@2.4.0`（`package.json` 未改） |
| 取用 commit | `3c8281622483789e2644daafbc2d2a466aa7b2c2`（2026-11-17） |
| 许可 | MIT，原文见 [`editor/LICENSE`](LICENSE) |
| 技术栈 | TypeScript + Vite，无 UI 框架 |
| 构建产物 | `editor/dist/`（已在仓库里，clone 下来即可运行） |

## 目录

```
editor/
  src/            编辑器源码（TS，47 个文件：app/ deck/ stage/ ui/ workspace/ styles/）
  cli/            本地编辑器服务（cli/index.js 起 http 服务，cli/server.js 管文件读写）
  scripts/        构建辅助（copy-reveal / build-cli-lib / bundle-single）
  public/         静态资源源目录（public/reveal 由构建脚本从 node_modules 复制生成，已忽略）
  test/           vitest 单测 + playwright e2e
  plugins/        Claude Code 插件形态的上游内容
  dist/           构建产物（运行时真正加载的就是这里，已提交）
  index.html      编辑器入口页模板
  Lectern.html    单文件版（构建时由 dist 再打包一份）
```

## 改功能的标准流程

```powershell
cd editor
npm ci            # 只装构建/测试用的 devDependencies（97 个包，几十秒）
npm run dev       # Vite 开发服务器 + 本地文件 API，浏览器开 /?ws=local
# …改 editor/src/…
npm test          # vitest 单测
npm run build     # tsc 类型检查 + vite build → editor/dist，并刷新 Lectern.html
```

`npm run build` 会在 `%TEMP%` 里做 esbuild 转译。如果遇到
`remove C:\WINDOWS\TEMP\esbuild-…: Access is denied`，把 TEMP 指到工作区内再跑：

```powershell
$env:TEMP='D:\DeepSeek Project\Test\_tmp-build'; $env:TMP=$env:TEMP; npm run build
```

## 更新上游时的做法

1. `git clone --depth 1 https://github.com/calumhrmurray/lectern.git` 到临时目录；
2. 把除 `.git`、`node_modules`、`dist` 之外的内容覆盖到 `editor/`（保留本仓库对
   `editor/.gitignore` 的改动：不再忽略 `dist/`）；
3. 在 `editor/` 里 `npm ci && npm run build`，把新的 `dist/` 一起提交；
4. 更新本文件里的 commit 与日期。

## 本仓库对上游做的改动

### 打包与运行（不改界面行为）

1. `editor/.gitignore`：不再忽略 `dist/`（见文件末尾的说明）；
2. `editor/cli/index.js` 的 `ensureFreshBuild()` 开头加了一个开关：
   ```js
   // 内置分发：dist/ 是随包提交的构建产物，包里没有 node_modules，也不该在用户机器上重跑构建
   if (process.env.LECTERN_USE_BUILT_DIST === '1') return;
   ```
   原因：上游会在"源码比 dist 新"时自动重建 `dist/`，没有 `node_modules` 就 `exit(1)`。npm 解包会把
   目录 mtime 刷成解包时间，于是装好的包里永远"源码比 dist 新"，启动直接失败。插件启动子进程时
   固定传 `LECTERN_USE_BUILT_DIST=1`，让内置包信任随包的 `dist/`。上游默认行为（不设这个变量）不变。
3. 新文件 `editor/UPSTREAM.md`（本文件）。

### 新增功能：顶部格式坞（文字 / 对象两排）

坞（dock）固定在画布视口顶部正中，宽度随内容自适应（不足则换行），只有需要时出现：编辑文字时是**文字排**，
选中对象时是**对象排**，都没有时隐藏。⌘S / 自动保存与 Esc 提交都写回源码，且可撤销。

**文字排** — 编辑文字的选区时出现：字体、字号、字重、粗体 / 斜体 / 下划线 / 删除线、颜色、清除格式、行高、
字间距、四种对齐。改动走 `TextSession.applyStyles`（编辑态的选中文字包 `<span>`）。

**对象排** — 选中一个或多个元素时出现：类型徽章（`Box` / `Button` / `Heading` / `Image` / `Shape` …）、
宽 / 高、圆角、内边距、填充色、文字色、边框宽度与颜色、不透明度，每个颜色都有清除按钮。改动走
`Editor.setStyles`（`stage` 层的内联样式补丁，可撤销、只改选中的元素）。

| 文件 | 改动 |
| --- | --- |
| `editor/src/ui/FormatBar.ts` | **新增**；坞本身（模式判定、定位、同步、两组动作） |
| `editor/src/ui/fields.ts` | **新增**；从 `Inspector` 里提出来的表单控件（`numberField` / `textField` / `selectField` / `colorField` / `checkbox` / `segmented`） |
| `editor/src/ui/Inspector.ts` | 删掉这些控件的私有实现，改为从 `./fields` 引入 |
| `editor/src/stage/textEditing.ts` | 新增 `selectionRange()` / `styleAnchor()` / `applyStyles()` / `clearFormatting()`；记住选区（点浮动栏会让 iframe 失焦）；同一个 `<span>` 上改多个属性时不嵌套 |
| `editor/src/app/App.ts` | 挂载 `FormatBar`，在 selection / slide / change / textmode / selectionchange 时刷新它；新增 `get stageWrap()` 供定位 |
| `editor/src/styles/editor.css` | 末尾 `.lec-formatbar` 一组样式（两排、数字字段、色块、类型徽章） |
| `editor/test/e2e/formatbar.spec.ts` | **新增**；7 个 e2e 用例（文字排居中/不压工具栏、对象排、改圆角与填充落盘、按钮徽章与落盘、只包选中文字、⌘S） |
| `editor/test/unit/textbar.test.ts` | **新增**；5 个单测（`applyStyles` 的包裹 / 复用 / 跨块 / 空值） |

设计取舍：坞**钉在画布顶部正中**，而不是跟着选区飘。跟着选区时它必然盖住相邻元素（便签紧贴标题时会把点击吃掉），
且位置随选区跳；钉住后位置稳定、能给后续功能预留长度，只在需要时出现也不会挡路。定位取 `.lec-stage-wrap`
的盒而不是窗口，所以工具栏显示 / 隐藏（安静模式）时都贴在画布顶边、不压工具栏按钮。

除此之外 `editor/src` 其余部分与上游 commit 一致，`editor/dist` 是本仓库重新构建的产物。

### 修复：明暗两套配色里漏掉的深色写死值

上游把界面做成"纸白 / 暗房"两个房间（`:root` 与 `:root.lec-dark` 各一套变量），但有几处直接用深色房间的
字面色，于是**纸白房间**里出现白字白底。最明显的是右侧 Inspector 顶部：`.lec-tab.lec-active` 是 `#fff`，
当前标签（Format）在浅色面板上等于隐形，只剩一条下划线——看起来就像"右侧栏没有做浅色配色"。

| 文件 | 改动 |
| --- | --- |
| `editor/src/styles/editor.css` | 新增 token `--active-ink` / `--btn-active` / `--menu-bg` / `--checker-a` / `--checker-b` / `--banner-ink` / `--banner-line`（纸白与暗房各一套）；`.lec-tab.lec-active`、`.lec-crumb.lec-active`、`.lec-btn:active`、`.lec-menu`、`.lec-color.lec-none` 的棋盘格、`.lec-img-cell` 的棋盘格、`.lec-banner .lec-btn` 改用这些 token；`:root` 与 `:root.lec-dark` 分别声明 `color-scheme: light` / `dark`，让原生复选框、下拉箭头、滚动条跟着房间走 |
| `editor/test/e2e/theme.spec.ts` | **新增**；2 个用例——浅色房间里当前标签与面包屑是深色墨水（亮度 < 0.45）、面板是浅色，切到暗房后反过来；菜单背景跟随房间 |

`:root.lec-dark` 下这些 token 的取值与上游原先写死的值一致，所以暗房一像素未变（改前改后的暗房截图逐字节相同）。

### 新增功能：动画房间（工具栏 → 只编辑动画）

动画**只在专属房间里跑**。房间是一个模式（和安静房间同一套做法：`#app.lec-animmode`），进去后：

- 左侧是画布，**不接点击**（`.lec-stage-frame { pointer-events: none }`）——这里只编辑动画，不能拖、不能改字；
- 右侧一列是**本页动画清单**，按播放顺序编号：`data-anim` 的入场（值就是效果名，空值当 `entrance`）、reveal 的
  `.fragment`（按 `data-fragment-index` 排序，`fade-left` 这类类名显示成 `fragment · fade-left`）、元素上直接挂的 CSS
  `animation`；点一行就选中那个元素并**当场重播一次**，`Play slide` 整页重播；
- 退出用 Esc 或再点一次工具栏按钮。

进出房间就是切换 `Stage.setPlayEntrances()`。**日常编辑时动画一律按住**：CSS 动画靠根元素的 `lec-no-anim`，
脚本起的动画靠 `Stage.stopDeckAnimations()` 里对 `document.getAnimations()` 的 `cancel()`。这也是切页变快的直接原因
（实测同一套 deck：按住后切页 4–32 ms / 61 fps，放开时 30–111 ms / 54 fps）。

| 文件 | 改动 |
| --- | --- |
| `editor/src/stage/animations.ts` | **新增**；`collectAnimations(section, win, animationName?)`（同一元素只记一次）、`replayAnimation(el, win)`、`SlideAnimation` 类型 |
| `editor/src/ui/AnimPanel.ts` | **新增**；右侧清单（标题、计数、`Play slide`、逐行重播并选中、空页文案） |
| `editor/src/ui/Toolbar.ts` | 新增 `anim` 按钮与 `icons.anim`，选中态跟随 `app.animMode` |
| `editor/src/app/App.ts` | `animMode` / `setAnimMode()` / `toggleAnimMode()`；Esc 退出；进入时收掉文字编辑与选区；selection / slide / change / textmode / openDeck 时刷新清单 |
| `editor/src/stage/Stage.ts` | `setPlayEntrances()`（默认关）、`stopDeckAnimations()`、`captureAnimationNames()` / `animName()`（按住动画后计算样式读不到名字，先在动画还活着时记一遍） |
| `editor/src/styles/editor.css` | 末尾 `.lec-anim-panel` 一组样式；`#app.lec-animmode` 里藏缩略图栏、Inspector、格式坞，并让画布不可点 |
| `editor/test/unit/animations.test.ts` | **新增**；5 个单测（顺序、fragment 排序与命名、去重、空页、`replayAnimation` 的兜底） |
| `editor/test/e2e/animmode.spec.ts` | **新增**；8 个 e2e（编辑时按住、按钮进房间、清单与序号、空页、点行选中、Esc 退出、画布不可点、离页清 pin） |

设计取舍：清单**占一列**而不是浮在画布上方或下方——浮层会吃掉幻灯片的点击，底部一行则会挤掉放大后的画布高度；
一列还能容纳后续的「加动画 / 改时长」控件。房间之所以需要，是因为按住动画之后单靠点选看不出动效，而这个房间的
职责单一：放开动画、只看动效。

### 修复：动画终态不该写进 deck

给缩略图和画布显示"动画跑完之后的样子"时，最初的实现是直接改 live DOM 的 inline style
（`el.style.opacity = '1'; el.style.transform = 'none'`）。问题在于编辑路径里有一条会把 `outerHTML` 写回源文件，
于是**每个 `[data-anim]` 元素都被写进 `transform: none; opacity: 1;`**——deck 自己的入场动画被压住（播放变卡），
缩略图又只有当前页做过终态，其余页只剩背景。修法是把终态改成类标记，让"渲染态"和"源文件"彻底分开：

| 文件 | 改动 |
| --- | --- |
| `editor/src/stage/finalState.ts` | 重写；`FINAL_CLASS = 'lec-final'`、`FINAL_CSS`、`revealFinalState(win, section)`（命中不可见元素就加类）、`clearFinalState()` |
| `editor/src/stage/Stage.ts` | 编辑样式里注入 `FINAL_CSS`（而不是逐个写 inline style） |
| `editor/src/ui/Thumbnails.ts` | 两个分支都注入 `FINAL_CSS`；`iframe.onload` 里对每张缩略图跑一次 `revealFinalState`（srcdoc 克隆不会带上当前页的类） |
| `editor/src/deck/html.ts` | `RUNTIME_CLASSES` 加 `'lec-final'`，复制回源时剥掉 |

同时把被旧实现污染的示例 deck 修回与上游发布版逐字节一致（`data-anim` 元素上的 `transform: none; opacity: 1;` 全部清掉），
并加了探针断言：编辑 + `Ctrl+S` 之后文件里不出现 `transform: none`、也不出现 `lec-final`。

### 改动：编辑时不播动画，Present 才播

编辑器是画布，不是放映。deck 的入场动画在缩放过的 iframe 里每帧重绘整页，实测切页从 30–111 ms / ~54 fps
掉到 4–32 ms / ~61 fps（关掉动画后）。所以默认把动画按住，切页直接到终态；放映走 Present（打开 deck 自己的页面，
不带任何编辑器 class，动画原样播）。要看动效就进**动画房间**（工具栏的动画按钮），那里才放开动画；Present 打开的页面不带任何编辑器 class，动画原样播。

| 文件 | 改动 |
| --- | --- |
| `editor/src/stage/Stage.ts` | `private playEntrances = false`；`setPlayEntrances(on)` 切 `documentElement` 上的 `lec-no-anim`（关掉时顺手 `settleExternal()` 把停在半路的元素钉到终态）；`playEntrancesOn()`；注入样式里 `.lec-editing.lec-no-anim .lec-slides section *:not(.lec-replaying) { animation: none !important; }` |
| `editor/src/stage/Stage.ts` | `captureAnimationNames()` 在 `load()` 末尾、动画还没被按住时读一遍 `animationName` 存进 `animNames`（WeakMap），`animName(el)` 供清单查询——否则按住动画后计算样式只剩 `none`，栏就空了 |
| `editor/src/stage/animations.ts` | `collectAnimations(section, win, animationName?)` 第三个参数可换成 stage 的查询函数；新增 `REPLAY_CLASS` / `replayAnimation(el, win)`（按住动画时没有可播的就闪一圈描边） |
| editor/src/ui/AnimPanel.ts | 右侧清单与 Play slide；进入房间才有内容 |
| `editor/src/app/App.ts` | `openDeck()` 里 `setPlayEntrances(false)`；进/出房间由 `setAnimMode()` 切换 |
| `editor/test/e2e/animations.spec.ts` | 增加：默认按住（deck 带 `lec-no-anim`）、开关可预览、**Present 打开的页面没有 `lec-no-anim`/`lec-editing`** |

### 修复：翻回上一页时左侧多出一条点阵空白

- 原因：`Stage.fit()` 只在打开 deck 或窗口尺寸变化时算一次。外部驱动（`external`）的 deck 翻页后会自己报新尺寸，`logical` 变了而帧没重算，画布就缩在容器里，把 `--dots` 点阵露成一条竖块。
- 修法：`Stage.settleExternal()` 末尾调用 `this.fit(this.zoom)`——每落一页就重新居中。实测帧与容器左右间隙先是 110/0，修完是 55/55 对称。

### 修复：翻页的移入动作（视觉抽帧）

- 原因：编辑态原本只禁了 `section` 及其子元素的 `transition`，而 deck 常在 `.deck` / 轨道 / 遮罩这类包裹层上做平移、淡入。
- 修法：注入样式把规则扩到整个文档——`.lec-editing:not(.lec-animmode), .lec-editing:not(.lec-animmode) * { transition: none !important; }`。动画房间保留 `transition`，因为那里过渡本身就是被编辑的动画。
- 实测（GuiZang `en/ppt-magazine`）：翻页后 500ms 内 `.deck` 的 `transform` 只有 `none` 一个取值，`transition-duration` 全是 `0s`。

### 修复：半透明状态被当成"已完成"（编辑页看不到正文）

- 现象：一套按段落逐条出现的 deck（`data-anim` + `data-animate="pipeline"`），在演讲页里字全是黑的，在编辑器里却是半透明，因为没点过鼠标，动画没跑完。
- 原因：`revealFinalState()` 只把 `opacity === 0` 或完全移出画面的元素钉成终态；而这类 deck 把未出场元素放在 `opacity: .15`，既不等于 0 也不是 1，于是被跳过。
- 修法：带"这是动画元素"标记的节点（`[data-anim]`、`[data-animate]`、`.fragment`、`[data-fragment-index]`）只要 `opacity < 0.99` 就钉终态；没有标记的节点仍然只认 `opacity === 0`，所以 `.kicker{opacity:.6}`、`.foot{opacity:.5}` 这类设计上的灰字不会被拉成纯黑。
- 实测（GuiZang `en/ppt-magazine` 第 6 页）：6 个 `[data-anim]` 全部 `opacity: 1`、`lec-final` 6 个，其余 `.chrome .62` / `.kicker .6` / `.pipeline-label .62` / `.step-nb` 保持原样。

### 改动：Present 期间把编辑器的活 deck 移出渲染树

- 背景：Present 打开的就是 deck 自己的 URL，页面本身与直接打开文件没有区别；但此时编辑器标签页里还挂着「画布 1 个 + 缩略图 16 个」共 17 个 iframe，每个都是完整的 deck（这套 deck 还自带 WebGL 背景），等于同一个页面在后台画了 17 份。
- 修法：`App.present()` 打开窗口后调用 `parkForPresenting(win)`，给 `#app` 加 `lec-presenting`；CSS `#app.lec-presenting .lec-stage-frame, #app.lec-presenting .lec-thumb-wrap iframe { display: none; }`（`display:none` 的 iframe 不再产生帧，rAF 也停）。
- 恢复：轮询 `win.closed`（500ms）或编辑器窗口重新获得焦点（`window.addEventListener("focus")`），`unparkAfterPresenting()` 去掉 class 并 `stage.fit(zoom)` 重新测尺寸。
- 实测：Present 打开时 `parked: true`、舞台 `display: none`、16 个缩略图 iframe 全部 `display: none`；关掉后 `parked: false`、全部恢复。

### 修复：动画房间里点一行只闪蓝框，不真的重播

- 现象：编辑时我们把 deck 的动画全部 `cancel()` 掉，所以点右侧某一行动画时，`Element.getAnimations()` 返回空数组 —— 已经 `cancel()` 的 CSS 动画不会自己回来，代码于是走了"画一圈蓝框"的兜底分支。
- 修法：`Stage.replay(el)` 分两种动画处理。脚本动画（WAAPI）仍然 `cancel()` + `play()`；**样式表动画**改成"给元素加一个 `lec-anim-restart` 类（注入的 CSS 是 `animation-name: none !important`），强制一次 reflow，再把类摘掉"——浏览器会按第一帧重新创建这条动画，时长与延迟都还是 deck 自己的。
- 顺带：`.fragment` 的"编辑时强制可见"规则改成 `:not(.lec-animmode)`，否则动画房间里 fragment 类动画永远看不到；`lec-anim-restart`、`lec-replaying` 都加进 `RUNTIME_CLASSES`，保存时不会写回文件。
- 实测（GuiZang `en/ppt-magazine` 第 1 页，5 条动画）：点第 2 行的元素 opacity 1.00 → 0.00 → 0.38（300ms）→ 1.00（900ms）、`currentTime` 0→383ms；`Play slide` 连点两次都是 5 条动画在跑，播完回到 0，退出房间仍是 0（编辑态照旧按住）。

### 改动：点一行只重播那一个对象（PowerPoint 的读法）

- 语义（用户 2026-12-04 定）：一页有 5 个组件各有一个动画，点第 3 行 → 只有组件 3 重播一次，组件 1/2/4/5 保持播放完毕的样子不动。行不是"整页第 N 步"，是"这一个对象的入场"。
- 走过的弯路（都已被替换，不要退回去）：
  - 先是 `win.__playSlide()` + 循环 `__pipeAdvance()` 请 deck 自己播：cascade 页在 `__playSlide` 里就把整页播完，于是"点第 1 行 = 播全部"。
  - 然后改成"前 N 个可见、其余藏起来"（`lec-final` / `lec-notyet` 两套类）：点第 3 行时后两个藏起来、且第 4/5 个像是被播了，同样不是 PowerPoint 的行为。
- 现在的实现（`Stage.replayElement()`）：动手前先把本页**所有**动画元素钉成完成态（`clearNotYet()` + 逐个 `FINAL_CLASS`），再把目标元素从终态里摘出来，让它自己重播一次，`duration + 140ms` 后重新钉回完成态：

  ```ts
  for (const entry of collectAnimations(section, this.win, (item) => this.animName(item))) {
    entry.el.classList.add(FINAL_CLASS);
  }
  clearFinalState(host);          // 只把目标从终态里拿出来
  // …captured / scripted / live / 合成淡入，四条路任选其一
  ```

- 动画来源优先级：`captured`（prime 时用 WAAPI 抓到的关键帧，仅当首帧 `opacity < 0.95` 或带 transform）→ `scripted`（prime 时记下的 inline 起始 opacity/transform，仅当 `from.opacity < 0.95`）→ 元素上仍在的有限动画（`cancel()` + `play()`）→ **自合成**「淡入 + 上浮 10px、460ms、`cubic-bezier(.22,1,.36,1)`」。deck 早已播过一遍、记录里是 1 → 1 的情况会落到自合成，所以任何 deck、任何一次点击都有可见动作。
- `AnimPanel.play()` 只调 `replayElement()`；`播放本页`（`replaySlide()`）才整页从头播，用来检查动画本身。
- 实测（GuiZang `en/ppt-magazine`，采样的可见元素透明度）：
  - 第 1 页点第 3 行 → `[1,1,0,1,1]` → `[1,1,.6,1,1]` → `[1,1,1,1,1]`（其余全程 1）
  - 第 1 页点第 5 行 → `[1,1,1,1,0]` → `[1,1,1,1,.14]` → `[1,1,1,1,1]`
  - 第 6 页点第 3 行 → `[1,1,.5,1,1,1]` → `[1,1,.98,1,1,1]` → 全 1
- 回归：`animmode.spec.ts` 9 passed，其中 `a row replays that object alone, the rest of the slide holds still` 用 `editor.addSlide()` 在内存里造一页三个 `[data-anim]` 的方框，点第 2 行后断言「第 2 个方框的透明度掉下去又回来、第 1/3 个始终 > 0.95」（**不要**往共享的 `test/.tmp/demo` 里写文件：`file-mode.spec.ts` 会把整个目录灌进内存文件系统，多一个 deck 会让它打不开，这也是当时"file-mode 全量必失败、单跑必通过"的原因）。
- 全量 e2e 97 passed / 1 failed（上游既有 `inspector.spec.ts:174 #6`）；单测 169 passed。

- 语义（用户 2026-12-04 提出）：右侧第 N 行不是一个"播放这个元素"的按钮，而是"这一页播到第 N 步时是什么样"。点第 1 行就该只看见第 1 个元素，其余藏着。
- 旧做法是请 deck 自己播：`win.__playSlide(top)` + 循环 `win.__pipeAdvance()`。问题在于这套 deck 的 cascade 页在 `__playSlide` 里就把整页依次播完，于是"点第 1 行 = 播了全部"，正是用户报的 bug。
- 现在的做法完全不问 deck（`Stage.showStep()`）：

  ```ts
  const entries = collectAnimations(section, this.win, (el) => this.animName(el));
  if (entries.length === 0) return false;
  clearFinalState(section);
  clearNotYet(section);
  entries.forEach((entry, index) => {
    entry.el.classList.add(index <= step ? FINAL_CLASS : NOTYET_CLASS);
  });
  return true;
  ```

  前 N 个加 `lec-final`（`opacity:1 !important`），其余加 `lec-notyet`（`opacity:0 !important; visibility:hidden !important`）。瞬时、可反复点、与 deck 用什么动画语言无关。
- `finalState.ts` 配套加了反向类 `NOTYET_CLASS` / `NOTYET_CSS` / `clearNotYet(section)`；`revealFinalStateOf()` 开头先 `clearNotYet(current)`，换页或回落到"整页完成态"时被藏起来的元素会放回来。
- 进房间仍是整页完成态；`Play slide`（`.lec-anim-playall`）仍是整页按 deck 自己的节奏播一遍，用来检查动画本身。
- 实测（GuiZang `en/ppt-magazine`，可见元素数）：第 1 页 `entry [1,1,1,1,1]`、`row1 [1,0,0,0,0]`、`row3 [1,1,1,0,0]`、`row5 [1,1,1,1,1]`；第 6 页 `row1 [1,0,0,0,0,0]`、`row3 [1,1,1,0,0,0]`、`row6 [1,1,1,1,1,1]`。
- 回归：`animmode.spec.ts` 9 passed（新增 `a row reveals that step alone, not the whole cascade`）；全量 e2e 97 passed / 1 failed（上游既有 `inspector.spec.ts:174 #6`）；单测 169 passed。
- 更早的修正（保留备查）：点行要先 `select()` 再播，否则 settle 会把刚起的动画 `finish()` 到末帧；`replayOwned` 让 settle 跳过房间亲手起的动画；进房间时 `enterAnimRoom()` 负责按住 deck 并把当页补钉成完成态（否则 pipeline 页空白）。


- 现象：动画房间里点某一行动画，整页从头播一遍。
- 原因一：`stopDeckAnimations()` 用 `cancel()`，Animation 对象被丢掉，之后没有任何东西可以单独重播。改成 `finish()`——跳到最后一帧、对象保留，于是同一元素可以被反复重启；无限循环的背景动画才是 `cancel()`。
- 原因二：有些 deck 的动画是脚本在播放时才创建的（分步页只在 `__pipeAdvance()` 时逐步生成），编辑态按住后一个都不存在。新增 `Stage.primeAnimations()`：进入房间/换页时，请 deck 播一次这一页，再一步一步推完，每步把出现的动画记进 `captured`（`captureAnimations()` 读 `getKeyframes()` + `getTiming()`），最后 `finish()` 全部并重新钉住终态。整个过程不显示任何动画。
- 原因三：还有一类 deck 用"写 inline 起始值 + CSS transition"驱动，`getAnimations()` 里根本没有对象（这本 GuiZang deck 的分步页就是）。`primeAnimations()` 在 deck 播完第一帧、任何帧还没跑的时候，把每个 `[data-anim]` 的 `style.opacity` / `style.transform` 与 `transition-duration` 记进 `scripted`；`replayElement()` 用这两个值造一条 WAAPI 动画（时长与缓动都取 deck 自己的），只播这一个元素。
- `AnimPanel.play()` 的顺序变成 `replayElement(el)` → 失败才 `replaySlide()` + `primeAnimations()` + 蓝框兜底。
- 实测（同一 deck）：第 1 页点第 3 行 → 其余 4 个元素恒为 1.00，目标 0.00 → 0.51 → 1.00；第 6 页（分步页）点第 3 行 → 其余恒为 1.00，目标 0.50 → 0.97 → 1.00。
- 回归：`tsc` 0、build 通过、e2e 96 passed / 1 failed（上游既有 `inspector.spec.ts:174 #6`）、单测 169 passed。单元素重播目前靠手工探针验证，没有 e2e（demo deck 的 fragment 由 reveal 的 class 驱动，不走这条路径）。

- 后续修正：点行时**先选中、再重播**——`editor.select()` 会触发 settle，而 settle 会 `finish()` 掉 deck 正在跑的动画，先播就会被瞬间推到末帧（第 1 页碰巧不受影响，第 2 页起全哑）。另外 `Stage` 记下"这是动画房间刚起的那条"（`replayOwned`），settle 时跳过它们；换页时一并清空。
- 复核（GuiZang `en/ppt-magazine` 第 1/2/3/4/6 页各点第 3 行）：只有目标元素从 1.00 → 0.00/0.79 → 1.00，其余全程 1.00。

- 动画房间第二轮修正：进房间时把演示文稿「按住」（`setPlayEntrances(false)`）并调用 `Stage.enterAnimRoom()`（加 `lec-animroom`、清掉 `primedTop`/`captured`/`scripted` 后重学、按 rAF/220ms/700ms 三次补 pin，`replayOwned` 期间跳过）——解决"进房间后整页空白"。房间内键盘只留翻页（`App.keydown` 里 animMode 分支），方向键不再微调元素、不响应删除/复制/输入；工具栏里增删改类按钮全部隐藏（`#app.lec-animmode .lec-toolbar .lec-btn[data-action=...]{display:none}`）。
- 复核（同一 deck，8 页逐页用方向键进入、点第 2 行）：进页时不可见元素 0，点击后只有 1 个元素不可见，900ms 后回到 0。
