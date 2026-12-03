# HTML PPT 编辑器 (dsh-htmlppt-editor)

给 DSH 的左侧栏加一个入口：选中目录 → 列出 deck → 起一个只监听 `127.0.0.1` 的 Lectern 编辑器 → 在浏览器标签页里直接改 HTML 幻灯片，`Ctrl+S` 写回原文件。

## 它做什么

- 左侧栏图标：`HTML PPT 编辑器`（order 7），点开后进入面板。
- 面板三段：选目录、扫描 deck、起停编辑服务；点某一页的「在浏览器编辑」会直接打开 `http://127.0.0.1:<port>/?ws=local&deck=<相对路径>`。
- 选目录不用手打路径：点「选择文件夹…」弹系统的目录选择器，选完立刻扫描；要粘路径时点「手动输入路径」切回输入框。
- 端口从 8765 起找一个空闲的；启动成功后把目录和端口记进 `~/.dsh/dsh-htmlppt-editor.json`，下次打开面板自动带出来（早期版本的 `dsh-lectern-panel.json` / `lectern.json` 仍会被读）。
- 插件关掉、或 DSH 退出时，它起的 lectern 进程会被收掉，不留孤儿进程继续写你的 deck。

## 编辑器从哪来

**不需要单独装 lectern，也不从 npm 拉它。** 编辑器的**完整上游源码**和**构建产物**都在本包
`editor/` 目录里：`editor/src`（TypeScript 源码）、`editor/cli`（本地编辑器服务）、`editor/dist`
（构建产物，运行时加载的就是它）。Host 半片启动的就是包里这份，与机器上装没装 `lectern-editor` 无关。

找 `cli/index.js` 的顺序：`~/.dsh/dsh-htmlppt-editor.json` 里的 `entry`（手填）→ 本包 `editor/cli/index.js`
→ 全局安装的 `%APPDATA%\npm\node_modules\lectern-editor`、`%LOCALAPPDATA%\npm\node_modules\lectern-editor`、
`~/.npm-global/lib/node_modules/…`、`/usr/local/lib/…`、`/opt/homebrew/lib/…`（只是兜底，通常用不到）。
装上后点「启动」，状态变成「已找到编辑器」即通。

要改编辑器功能：改 `editor/src`，然后 `cd editor && npm ci && npm run build` 重新生成 `editor/dist`。
细节见包内 `editor/UPSTREAM.md`。

## 目录要选对

选 **deck 的上一层**。很多 HTML 幻灯片把 `vendor/`、`assets/` 放在 deck 目录的上一级，用 `../vendor/...` 引用；如果直接把目录选成 deck 自己那层，这些样式表会 404，页面变成白底裸文字。

## 能改什么、不能改什么

- 能改：文字、图片、尺寸、位置、层级、成组、增删元素，保存只写回改动过的那一页，其余按原字节拷贝。
- 安静房间（按 `Q` 或 `&panels=off`）里画布顶部正中有一条格式坞（正常编辑模式由右侧 Inspector 负责，坞会收起）：选中文字时是排版（字体／字号／粗细／斜体／颜色／行高／字距／对齐），选中元素时是对象属性（宽高、圆角、内边距、填充、文字色、边框、不透明度），改完 `Ctrl+S` 写回源码。
- 工具栏的动画按钮把编辑器切进「动画房间」：左侧画布、右侧一列本页动画，按播放顺序编号（deck 自己的 `data-anim`、reveal 的 `fragment`、元素上直接挂的 CSS `animation`），点一行就选中那个元素并当场播它一次，`Play slide` 整页重播。房间里面画布不接点击——这里只编辑动画。
- 日常编辑时动画是暂停的（CSS 动画靠 `lec-no-anim`，脚本起的靠 `cancel()`），切页直接到终态，也更快；动画只在**动画房间**和 Present 里播。
- 不能改：由 deck 自己的运行时脚本生成的东西（导航箭头、页码、`is-active` 状态）。它们在源码里不存在，改完保存不会留下。
- 编辑器是 lectern 自己的页面，跑在独立端口上，不借用 DSH 的主题；DSH 这里只负责起停与开标签页。

## 面板上还有一条

面板底部会显示服务日志尾部；服务启动失败时先看它——最常见的原因是目录选成了文件本身。插件自带的依赖万一没装上，重启一次插件即可。
- **换浏览器打开**：面板「3 · 编辑服务」右下角的「用哪个浏览器打开」把这个 `127.0.0.1` 地址交给 Edge / Chrome 的可执行文件新开一个窗口（不是另起服务）。同一份 deck 在 Chrome 里放动画掉帧、在 Edge 里流畅，编辑器自己换不了浏览器，只能由插件代开。
