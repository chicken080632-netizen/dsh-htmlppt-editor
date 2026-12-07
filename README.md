# dsh-htmlppt-editor

> DSH 本地 HTML 可视化编辑器。支持网页、卡片和幻灯片，通过 DSH 侧栏扫描目录，在 Edge、Chrome 等浏览器里编辑并保存回源文件。

面板本身只做控制台的事 —— 选目录、列 deck、起停编辑器、开编辑器；真正的拖动／双击改字／排版发生在一个本地运行的可视化编辑器里。这个编辑器（[Lectern](https://github.com/calumhrmurray/lectern)，MIT）的**完整源码和构建产物就在本仓库的 `editor/` 下**：不依赖 npm 上的 `lectern-editor`，不需要你全局安装任何东西，想改编辑器功能也能直接改源码重新构建。

```text
插件页装上 → 左侧栏出现「HTML PPT 编辑器」→ 选 deck 的上一层目录 → 扫描 → 打开编辑器 → 拖动/改字 → Ctrl+S
```

## 支持的文档

| 类型 | 识别与使用 |
| --- | --- |
| 幻灯片 | 支持 Reveal.js 和符合 Lectern 结构的 HTML 幻灯片。保留逐页编辑、安静模式、动画房间和演讲模式。 |
| 归藏卡片 | 识别带 `data-medium="card"` 的归藏 HTML 源稿，侧栏标为「卡片」。逐张切换，画布和缩略图按源稿适配竖版、方版与宽版。 |
| 归藏静态网页 | 识别带 `data-medium="page"` 的 HTML，侧栏标为「网页」。以整页滚动方式打开。 |

网页模式的左侧大纲按标题分层，随滚动高亮当前章节，也可以收起。点击大纲只跳转，右侧保留原选中元素。点选正文、图片或链接后，可编辑文字或地址，以及字体、字重、字号、对齐、颜色、尺寸、X/Y 偏移和四向内外边距。偏移保留元素在布局中的原占位。顶部提供撤销、重做和「保存 HTML」。编辑预览暂停网页脚本，保存只写回相关源码；已导出的 WebP/PNG 需要找到原 HTML 源稿来改。

升级后完全退出并重新进入 DSH，再扫描目录，可重新加载新版的文件类型识别。

## 它解决什么

用 skill 做 PPT 越来越多人产出**单文件 HTML**：好看、能跑动效、生成快。但代价是改一个错字也得把 agent 再叫一遍。这个插件把那份 HTML 当文档看，给你一个可视化编辑器，改完直接写回同一个文件（没改过的页按原字节保留，不会整份重排）。

## 安装

打开 DSH 侧栏的「插件」页 →「添加插件」→ 在搜索框里输入包名 `dsh-htmlppt-editor` → 点安装。如果你的 DSH 版本只支持从本地目录装 bundle，也可以把本仓库 clone 下来，在「添加插件」里指向 `dsh-htmlppt-editor` 这个目录（DSH 会以 junction 引入，之后改文件刷新页面即可）。装好后刷新一次 Web 页面，左侧栏图标列里会出现「HTML PPT 编辑器」。

**不需要**另外安装 lectern：编辑器整份随包发布（`editor/`），面板启动的就是包里这份。

要求：DSH 桌面版（有 Web GUI）、Node.js ≥ 20。编辑器自带的 `cli/index.js` 只用 Node 内置模块，没有任何 npm 运行时依赖。

## 用法

1. **幻灯片目录** —— 点「选择文件夹…」弹出系统的目录选择器，选 deck 的**上一层目录**（不是 `.html` 文件本身）；选完自动扫描。
   > 为什么是上一层：deck 常把 `vendor/`、`assets/` 放在同级或上一层（`<link href="../vendor/...">`）。若把目录限定在 deck 自己那一层，这些样式表会被服务的越界保护挡掉，页面变成白底裸文字。
   > 需要粘路径时点下面的「手动输入路径」切回输入框。
2. **扫描** —— 面板一打开就自动扫一次（也在换目录后面自动扫），列出目录下的 HTML，认出像幻灯片的（含 `<section class="slide">`、reveal.js、`data-slide` 等）排在前面并标 `[deck]`。
3. **打开编辑器** —— 需要的话自动起服务，然后在新标签页打开**编辑器**，并且带上是哪一份 deck（列表里点中的那份，没点就是第一份）。想换一份，先在列表里点一行再点按钮，或直接点那一行的「在浏览器编辑」。
   > 放映（present）是编辑器右上角的 `Present`，或直接打开 deck 自己的 `.html`；面板的按钮只会进编辑器。
4. 在编辑器里：点选元素、双击改字、拖动位置、方向键微调，`Ctrl+S` 写回原文件。
   > **房间**：本项目的编辑器默认开着面板（缩略图／工具栏／Inspector）。面板打开的链接带 `&panels=on`；想要上游那种「安静房间」（只留画布、左右露出前后页）用 `&panels=off`，或在编辑器里按 `Q`，按 `Esc` 也能退出安静房间。
5. **顶部格式坞** —— **只在安静房间**（按 `Q`，或链接带 `&panels=off`）里出现：正常编辑模式右侧 Inspector 已经能改这些，坞是给"看图时随手调一下"用的。画布顶边正中，宽度随内容变化，需要时才出现，分两排：
   - **文字排**：双击进入文字编辑、选中一段文字时出现 —— 字体、字号、字重、粗体／斜体／下划线／删除线、颜色、行高、字间距、对齐、清除格式。改完按 `Esc` 或 `Ctrl+S` 提交，写回的就是 `<span style="…">` 那一层源码，并且可以撤销。
   - **对象排**：点选任意元素（按钮、卡片、标题、图片、图形……）时出现 —— 左侧徽章写着选中的是什么（`Box` / `Button` / `Heading` …），后面是宽、高、圆角、内边距、填充色、文字色、边框宽度与颜色、不透明度，颜色旁的 `✕` 清除。一样 `Ctrl+S` 落盘、可撤销。
   > 选中整块的排版右侧 Inspector 里也有；坞是给"随手调一下"用的，位置固定不挡手。
   > 到了正常模式（有面板）坞会自动收起来 —— 两边都能改同一个属性，同时出现只会让人犹豫改的是哪一个。

6. **动画房间** —— 点工具栏的动画按钮（安静模式按钮左边那个），编辑器切成"只编辑动画"的房间：左侧画布、右侧一列**这一页有哪些动画**，按播放顺序编号：
   - `1 entrance div · There is only one rule` —— 效果名 + 元素类型 + 开头一段文字，一眼能对上幻灯片上的东西；
   - 认三种来源：deck 自己的 `data-anim` 入场标记、reveal 的 `class="fragment"`（按 `data-fragment-index` 排序，带 `fade-left` 之类时显示 `fragment · fade-left`）、以及元素上直接挂的 CSS `animation`；
   - 点某一行就在画布上选中那个元素并**当场播它一次**，让你确认"指的是谁"；`Play slide` 从这一页开头整段重播；
   - 这个房间里**画布不接点击、不能拖、不能改字**，选中靠右侧那些行；Esc 退出；
   - 动画**只在这个房间里跑**。
8. **用哪个浏览器打开** —— 面板「3 · 编辑服务」右下角可以选「系统默认 / Edge / Chrome」，选了之后「打开编辑器」会用那个浏览器新开一个窗口（同一条 `127.0.0.1` 地址，不是另起服务）。原因很实在：同一份 deck 在 Chrome 里放动画掉帧、在 Edge 里是流畅的，编辑器自己换不了浏览器，只能由插件代开。`Present` 按钮仍在你当前这个浏览器里开会话，想让演示也流畅，就在 Edge 里开编辑器。

7. **编辑时动画是暂停的** —— 编辑器是画布，不是放映：日常编辑时 deck 的入场动画被按住（CSS 动画靠 `lec-no-anim` 关掉，脚本起的动画靠 `cancel()` 掐掉），切页直接给终态，这也是切页不再卡的原因。动画只在 **动画房间** 和 **Present**（deck 自己的页面）里播。

面板里的开／关只控制**编辑服务**这一层；插件本身的启用停用在「插件」页。

## 能改什么、不能改什么

| 能 | 不能 |
| --- | --- |
| 文字、图片、位置、尺寸、层级 | 翻页箭头、页码 —— 它们是 deck 的运行时脚本（如 `runtime.js`）现生成的，源码里没有，改了不保存 |
| 任意 CSS 类名／样式的可视化调整 | 动效脚本本身的逻辑（要改还是得动代码） |
| 写回原文件，未改动的页按原字节拷贝 | — |

## 状态与设置

- 面板显示：服务是否在跑、端口、当前目录、日志（可展开）。
- 设置存在 `~/.dsh/dsh-htmlppt-editor.json`（`root`、`port`，可选 `entry` 手动指定 `cli/index.js`）。早期版本留下的 `dsh-lectern-panel.json` / `lectern.json` 仍然会被读，于是升级后目录不用重选。
- 服务只监听 `127.0.0.1`；面板的路由挂在 DSH 自己的 Web 服务下，并走 DSH 的连接鉴权（未授权请求返回 401）。
- 插件停用／DSH 退出时会结束编辑器子进程，不留孤儿端口。

## 仓库结构

```text
src/host.js          Host 半片：/lectern 路由、进程管理、目录扫描
client.js            浏览器半片：侧栏图标 + 面板（手写，无构建步骤）
cordis.patch.yml     bundle 声明
locale/{zh,en}.json  插件页的标题/描述/详情
icon.svg             插件页图标
DETAIL.md(.en)       插件详情页正文
scripts/host-e2e.mjs 给 Host 半片跑端到端冒烟（假 ctx + 真 HTTP，起停真进程）
editor/              编辑器全量源码 + 构建产物（见 editor/UPSTREAM.md）
  src/               TypeScript 源码
  cli/               本地编辑器服务
  dist/              构建产物（运行时加载的就是这里，已提交）
```

发布到 npm 的包里**不含** `editor/package.json`、`editor/package-lock.json`、以及 `editor/**/*.map`：上游清单的名字是 `lectern-editor` 且没有 `dsh` 字段，留着会干扰安装器判断包根。要重建编辑器请用 GitHub 仓库（那里两份清单都在），装好的 npm 包里直接跑 `npm run build` 不行。

## 改插件本身

CLI 半片是 `src/host.js`（ESM），浏览器半片是手写的 `client.js`（用 `window.__ModuleLoader__` 包装，React 由宿主的模块表提供），两者都没有构建步骤。改完用 `install_bundle` 装本地目录即可，DSH 会以 junction 方式引入，改文件刷新页面就生效。

## 改编辑器功能

`editor/` 是完整的上游源码（TypeScript + Vite）：

```powershell
cd editor
npm ci          # 只装构建/测试用 devDependencies
npm run dev     # Vite 开发服务器，浏览器开 /?ws=local
npm test        # vitest 单测
npm run build   # 类型检查 + 构建 → editor/dist，同时刷新 Lectern.html
```

`editor/dist` 是面板真正加载的东西，改完源码要重新构建它。细节（上游 commit、更新上游的步骤、`TEMP` 里 esbuild 报 Access denied 的处理）见 [`editor/UPSTREAM.md`](editor/UPSTREAM.md)。

## 版本

| 版本 | 变化 |
| --- | --- |
| 1.2.0 | 新增归藏卡片、静态网页模式和 DSH 文件类型标签。网页提供滚动大纲、紧凑属性栏和源码级保存。修复部分脚本动画只播放通用渐显的问题，捕获单组件的原始关键帧与位移。 |
| 1.1.6 | **动画房间的行 = 一个对象的一次入场**（PowerPoint 的读法）：点第 3 行只重播第 3 个组件，其余保持播放完毕的样子不动；`播放本页` 才整页从头播。1.1.5 用 deck 自己的播放入口驱动，cascade 页点第一行会把整页播完，这一版改成由编辑器直接驱动单个元素（优先用 deck 记录下来的关键帧，没有可用记录时用一次淡入上浮）。 |
| 1.1.5 | 界面全中文化（约 300 条词条，跟随系统语言，可用 `?lang=zh/en` 指定；字体栈与行距按中文调过）。**动画房间改成按步预览**：点第 N 行就停在「播到第 N 步」的状态（前面显示、后面保持未出场），进房间时整页是完成态，翻页后也会重新钉住。**明→暗切换改到工具栏**（月亮 / 太阳按钮），取消原来「点画布周边换房间」的手感陷阱；切房间会让 deck 重绘，所以切完会重新钉住当前页。 |
| 1.1.4 | 面板新增「用哪个浏览器打开」下拉（系统默认 / Edge / Chrome / Firefox）；`Present` 时把编辑器的画布与缩略图停掉，同一个 deck 不再在后台重复渲染。 |
| 1.1.3 | 编辑时一律按住 deck 的动画（CSS `lec-no-anim` 与脚本动画两路），缩略图对每一页都跑终态；修掉「第 N+1 页回到第 N 页时左侧出现点阵块」和翻页时的移入抖动。 |
| 1.1.2 | 新增**动画房间**：工具栏切到「只编辑动画」，画布在左、本页动画清单在右，逐行走查并当场重播，画布在其中不接点击；日常编辑时 deck 的入场动画一律按住（CSS + 脚本两路），切页不再卡。顺带修掉两处自己造成的问题：终态标记改成 `lec-final` 类（原先直接写 inline `transform/opacity`，会被编辑路径写回 deck，压住动画、并让缩略图只剩背景）；缩略图现在对每一页都跑一次终态。 |
| 1.1.1 | 修安装失败：发布包里不再带 `editor/package.json` 与 `editor/package-lock.json`（那是上游 Lectern 自己的清单，名字是 `lectern-editor`、没有 `dsh` 字段，部分安装路径会把它当成包根来读，于是报“这个包没有声明组合包：declares no `dsh.bundle`”）；清单里去掉 `dsh.client.immediately`，与已验证可安装的插件保持一致。编辑器本身没有改动。 |
| 1.1.0 | 改名 `dsh-lectern-panel` → `dsh-htmlppt-editor`（侧栏入口改叫「HTML PPT 编辑器」；设置文件迁到 `dsh-htmlppt-editor.json`，旧文件仍可读）。编辑器默认改成**有面板**的房间，`?panels=on/off` 可指定，`Esc` 退出安静房间。新增**顶部格式坞**（只在安静房间出现）：文字排版与对象排版两行，改完 `Ctrl+S` 落盘。修复明亮房间里 Inspector 当前标签、面包屑、菜单、棋盘格直接用暗房色导致"看不见"的问题。面板「打开编辑器」保证落到编辑器并带上 deck，面板一打开就自动扫描。 |
| 1.0.1 | 目录选择改用系统文件夹选择器（`uiWorkspace.pickDirectory`），保留手动输入路径。 |
| 1.0.0 | 首次发布：选目录、扫描 deck、起停本地编辑器、在浏览器里改 HTML 幻灯片并写回原文件；编辑器源码与构建产物随包内置。 |

## License

MIT。`editor/` 是 [Lectern](https://github.com/calumhrmurray/lectern)（MIT，作者 Calum Murray，commit `3c82816`）的源码内置副本，许可原文见 [`editor/LICENSE`](editor/LICENSE)；内嵌的 reveal.js / KaTeX / 字体许可见 [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)。

---

## English

**New in 1.2.0:** The launcher recognizes Guizang card (`data-medium="card"`) and static-page (`data-medium="page"`) HTML sources. Cards keep their original artboard aspect ratios. Pages open as one scrollable document with a collapsible outline, compact element inspector, undo/redo and source-preserving save. Restart DSH after upgrading to reload scan classifications.

A DeepSeek Harness sidebar panel for editing AI-generated HTML slide decks in the browser, with changes saved straight back into the file. It wraps [Lectern](https://github.com/calumhrmurray/lectern): the panel picks a folder, lists decks, starts and stops the local editor, and opens it in a new tab. The editor's **full source and build output live in `editor/`**, so nothing has to be installed from npm and no global Lectern install is needed.

In the **quiet room** (press `Q`, or load with `&panels=off`) a **format dock** sits at the top of the canvas, centred and only as wide as its contents, appearing only when there is
something to format:
- while an element is selected it shows the object row — a badge naming the selection (`Box`, `Heading`, `Button`…) and its size, radius, padding, border, fill, text colour and opacity, all undoable;
- the animation room (**Animations** in the toolbar) is its own room: the canvas on the left, this slide's animations listed on the right in play order (`1 entrance div · …`), each row selecting its element and replaying it once, `Play slide` for the whole page. The canvas there takes no clicks — nothing in that room is editable — and Escape leaves. The deck's own motion runs **only** in that room and in Present; while you edit, entrances are held still (CSS through `lec-no-anim`, script-driven ones cancelled), which is also why moving between slides stopped being slow.

Open the Plugins page in DSH, choose **Add plugin**, type the package name `dsh-htmlppt-editor` and install. If your DSH build only installs bundles from a local folder, clone this repository and point **Add plugin** at the `dsh-htmlppt-editor` directory instead (DSH links it as a junction, so later edits take effect on refresh). Then refresh the Web UI. Click **Choose folder…** to open the native folder picker and select the deck's parent folder (decks usually reference `../vendor/...`); the panel scans it right away, and **Type the path instead** switches back to a text field. Runtime-generated controls such as nav arrows and slide numbers are not in the source and therefore not saved.

The panel opens the editor with `&panels=on`; add `&panels=off` (or press `Q` in the editor) for the quiet room, and `Esc` leaves it. Settings live in `~/.dsh/dsh-htmlppt-editor.json`; the old `dsh-lectern-panel.json` / `lectern.json` are still read, so upgrading keeps the folder you picked.

To change the editor itself, edit `editor/src` and run `cd editor && npm ci && npm run build` — `editor/dist` is what the panel serves. MIT licensed; see [`editor/UPSTREAM.md`](editor/UPSTREAM.md) and [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

The npm package deliberately leaves out `editor/package.json`, `editor/package-lock.json` and `editor/**/*.map`: that manifest belongs to upstream Lectern (`lectern-editor`, no `dsh` field), and its presence can make an installer read it as the package root and refuse the bundle with *declares no `dsh.bundle`*. Rebuild the editor from the GitHub repository, which keeps both manifests.
