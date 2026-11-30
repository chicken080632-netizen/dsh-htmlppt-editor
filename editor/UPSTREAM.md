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


