/**
 * Interface language for the editor chrome.
 *
 * The deck is the person's own file and is never translated — only the editor's
 * own labels, tooltips and hints are. Everything static is translated once, in
 * `h()` (`src/ui/dom.ts`), by looking the English text up here; template strings
 * call `zh('中文', 'English')` at the point where they are built.
 */

const STORAGE_KEY = 'lectern:lang';

let cached: 'zh' | 'en' | null = null;

/** The language the chrome is drawn in. */
export function lang(): 'zh' | 'en' {
  if (cached) return cached;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  const asked = new URLSearchParams(location.search).get('lang');
  const wanted = asked ?? stored;
  if (wanted === 'zh' || wanted === 'en') {
    cached = wanted;
  } else {
    const tag = (navigator.language || document.documentElement.lang || 'en').toLowerCase();
    cached = tag.startsWith('zh') ? 'zh' : 'en';
  }
  return cached;
}

export function isChinese(): boolean {
  return lang() === 'zh';
}

/** Chinese text when the chrome is Chinese, English otherwise. */
export function zh(chinese: string, english: string): string {
  return isChinese() ? chinese : english;
}

/** Marks the document so CSS can adjust spacing for Chinese. */
export function applyLanguage(): void {
  const root = document.documentElement;
  root.lang = isChinese() ? 'zh-CN' : 'en';
  root.classList.toggle('lec-zh', isChinese());
}

/**
 * English → Chinese for every fixed string the chrome shows. A missing entry
 * falls through as English, so the editor still works if one is forgotten.
 */
const DICT: Record<string, string> = {
  // Menus
  'Lectern menu': 'Lectern 菜单',
  'Open folder…': '打开文件夹…',
  'Open another deck in this folder…': '打开本目录里的另一份 deck…',
  'New deck…': '新建 deck…',
  'Try the demo deck': '试试示例 deck',
  Autosave: '自动保存',
  'Download a copy…': '下载一份副本…',
  'Export Markdown (Quarto)…': '导出 Markdown（Quarto）…',
  'Reload from disk': '从磁盘重新加载',
  Tutorial: '教程',
  'Keyboard shortcuts': '快捷键',
  'About Lectern': '关于 Lectern',
  Save: '保存',
  Present: '演示',
  Discard: '放弃',
  Cancel: '取消',
  Create: '创建',
  Delete: '删除',
  Close: '关闭',
  'Close dialog': '关闭对话框',
  'Close panel': '关闭面板',
  Clear: '清除',
  Paste: '粘贴',
  Copy: '复制',
  'Copy slide': '复制本页',
  'Delete slide': '删除本页',
  'Add slide': '新增一页',
  'New slide': '新建幻灯片',
  'Download HTML': '下载 HTML',

  // Toolbar
  Slide: '幻灯片',
  Text: '文字',
  'Note for AI': '给 AI 的便签',
  Image: '图片',
  Shape: '形状',
  Arrange: '排列',
  Done: '完成',
  'Insert a text box': '插入文本框',
  'Insert a heading': '插入标题',
  'Insert a bullet list': '插入项目符号',
  'Insert an image': '插入图片',
  'Insert a shape': '插入形状',
  'More objects': '更多对象',
  'Align, distribute, order': '对齐、分布、层级',
  'Snap to guides': '吸附参考线',
  'Zoom in': '放大',
  'Zoom out': '缩小',
  'Zoom to fit': '适应窗口',
  'fit': '适应',
  'Show/hide slide navigator': '显示 / 隐藏缩略图栏',
  'Map of the deck — sections across, stacks down (M)': '整本 deck 的地图：横向是章节，纵向是堆叠（M）',
  'Speaker notes': '演讲备注',
  'Slide HTML': '幻灯片 HTML',
  'All notes for AI in this deck': '整本 deck 里给 AI 的便签',
  'Show/hide inspector': '显示 / 隐藏属性面板',
  'Animation room — watch and step through what animates here': '动画房间：只看这一页有什么动画、点一下就重播',
  'Quiet mode — hide the panels, keep the compass (Q)': '安静模式：藏起面板，只留罗盘（Q）',
  'Save and open the presentation in a new tab': '保存并在新标签页打开演示',
  'Finish editing (Esc)': '结束编辑（Esc）',
  Bold: '加粗',
  Italic: '斜体',
  Underline: '下划线',
  Strikethrough: '删除线',
  'Bullet list': '项目符号',
  'Numbered list': '编号列表',
  Link: '链接',
  'Clear formatting': '清除格式',
  'Clear colour': '清除颜色',
  'Alt text': '替代文字',
  Background: '背景',

  // Inspector
  Format: '格式',
  Deck: '整本',
  'Position & size': '位置与尺寸',
  'Fill & border': '填充与描边',
  Build: '播放',
  Classes: '样式类',
  'Add a class': '添加样式类',
  'add class…': '添加类…',
  'Classes defined by the deck stylesheet appear here.': 'deck 样式表里定义的类会出现在这里。',
  Layout: '布局',
  'In flow': '跟随排版',
  Free: '自由定位',
  'Positioned by the slide layout; dragging nudges it': '由幻灯片排版决定位置；拖动只会微调',
  'Free-floating, positioned absolutely': '自由摆放，绝对定位',
  Rotate: '旋转',
  Font: '字体',
  Size: '字号',
  Style: '字形',
  Colour: '颜色',
  'Line height': '行高',
  'Theme default': '主题默认',
  Serif: '衬线',
  'Sans-serif': '无衬线',
  Monospace: '等宽',
  Default: '默认',
  Regular: '常规',
  Weight: '字重',
  'Font size': '字号',
  Fill: '填充',
  Opacity: '不透明度',
  Border: '描边',
  'Border width': '描边粗细',
  'Border colour': '描边颜色',
  Radius: '圆角',
  Padding: '内边距',
  Shadow: '阴影',
  none: '无',
  Appear: '触发方式',
  'on click': '点击时',
  'Align left': '左对齐',
  Centre: '居中',
  'Align right': '右对齐',
  Justify: '两端对齐',
  Align: '对齐',
  'Align text': '文字对齐',
  'Align centre': '水平居中',
  'Align objects': '对齐对象',
  'Align to slide': '相对幻灯片对齐',
  Left: '左',
  Right: '右',
  Top: '上',
  Bottom: '下',
  Middle: '垂直居中',
  Distribute: '分布',
  'Distribute horizontally': '水平分布',
  'Distribute vertically': '垂直分布',
  'Bring to front': '置于顶层',
  'Bring forward': '上移一层',
  'Send backward': '下移一层',
  'Send to back': '置于底层',
  'Detach from layout (free)': '脱离排版（自由定位）',
  'Detach from layout': '脱离排版',
  'Return to layout flow': '回到排版流',
  'Click an object on the slide to format it.': '点选幻灯片上的对象来修改它的属性。',
  'Double-click text to edit it. Drag on empty space to select several objects.':
    '双击文字可以直接编辑；在空白处拖动可以框选多个对象。',
  'Add a slide to get started.': '先新增一页再开始。',
  'Open a deck to get started.': '先打开一份 deck 再开始。',
  'Slide settings': '幻灯片设置',
  'Deck settings': '整本设置',
  Transition: '切换效果',
  'Auto-animate': '自动动画',
  'Auto-slide': '自动翻页',
  'Deck position': '在整本中的位置',
  'Slide position': '本页位置',
  Advanced: '高级',
  Comment: '备注',
  Author: '作者',
  Title: '标题',

  // Shapes / objects
  Rectangle: '矩形',
  'Rounded rectangle': '圆角矩形',
  Ellipse: '椭圆',
  'Outlined box': '描边框',
  Line: '直线',
  Arrow: '箭头',
  Callout: '标注框',
  Table: '表格',
  'Code block': '代码块',
  'Equation (LaTeX)': '公式（LaTeX）',
  'Web embed (iframe)': '网页嵌入（iframe）',
  'no math plugin loaded': '没有加载公式插件',

  // Animation room
  Animations: '动画',
  'Play slide': '播放本页',
  'Slides are held still while you edit. This room lets them run.':
    '编辑时幻灯片是静止的；这个房间让它跑起来。',
  'Slides are held still while you edit. This room lets them run. ': '编辑时幻灯片是静止的；这个房间让它跑起来。',
  'Nothing animates on this slide yet.': '本页还没有动画。',
  'Animations on this slide': '本页的动画',
  entrance: '入场',
  fragment: '分步',
  css: 'CSS',
  'entrance animation': '入场动画',

  // Panels
  Notes: '备注',
  'AI notes': 'AI 便签',
  'No notes yet.': '还没有便签。',
  'This deck has no AI notes.': '这份 deck 没有给 AI 的便签。',
  'Add a note': '添加便签',
  'Dismiss note': '收起便签',
  'Copy as prompt': '复制为提示词',

  // Dialogs and states
  'Choose an image': '选择图片',
  'Add image file…': '添加图片…',
  'Cannot load image': '图片加载失败',
  'Could not open the deck': '打不开这份 deck',
  'Creating deck…': '正在创建 deck…',
  'Changed on disk': '磁盘上的文件已改变',
  'Discard the unsaved changes in this deck?': '放弃这份 deck 里还没保存的修改？',
  'Could not access the clipboard.': '无法访问剪贴板。',
  'Drop an image here, or click to choose one': '把图片拖到这里，或点击选择',
  'Drag · double / triple-click': '拖动 · 双击 / 三击',
  'Double-click': '双击',
  'Double-click a note to dismiss it': '双击便签可以收起它',
  'Nothing here yet': '这里还没有内容',
  Actions: '操作',
  Back: '返回',
  Arrows: '方向键',
  Autoplay: '自动播放',
  'at the end': '在末尾',
  'at the top': '在开头',
  'between two slides': '在两页之间',
  'blank = document order': '留空 = 按文档顺序',
  'center (default)': '居中（默认）',
  'cover (default)': '铺满（默认）',
  'default (fade-in)': '默认（淡入）',
  'bottom left': '左下角',
  'bottom right': '右下角',
  'deck default': '跟随 deck 默认',
  'currentColor': '跟随文字颜色',
  'Bring the hidden chrome back while held': '按住时临时显示被隐藏的界面',
  'Constrain / keep aspect': '保持比例',
  'Drag a stacked slide within its own stack, or use the HTML view to move it out.':
    '堆叠里的幻灯片只能在堆叠内拖动；要移出去请用 HTML 视图。',
  'Copy the deck (with reveal.js) into a folder you choose and open it from there':
    '把这份 deck（连同 reveal.js）复制到你选的文件夹，并从那里打开',
  'Present mode opens the deck itself in a new tab.': '演示会在新标签页里打开这份 deck 本身。',
  'This is the deck as the audience sees it.': '这一屏就是观众看到的样子。',
  'Back to the editor': '回到编辑器',
  'You are editing': '你正在编辑',
  'Saved': '已保存',
  'Saved.': '已保存。',
  'Saving…': '保存中…',
  'Unsaved changes': '有未保存的修改',
  'Reload': '重新加载',
  'Keep my changes': '保留我的修改',
  'Use the file on disk': '使用磁盘上的版本',
  // Tooltips and names that only appear as attributes
  Undo: '撤销',
  Redo: '重做',
  'Finish editing': '结束编辑',
  Inspector: '属性',
  Tools: '工具',
  'Play this slide from the top': '从第一步重播本页',
  'Leave an instruction on the slide for Claude or a colleague — hidden when presenting':
    '在幻灯片上给 AI 或同事留一句话——演示时不会显示',
  'Leave an instruction on the slide for Claude or a colleague — hidden when presenting (or right-click the slide)':
    '在幻灯片上给 AI 或同事留一句话——演示时不会显示（也可以右键幻灯片）',
  'Map of the deck — sections across, stacks down': '整本 deck 的地图：横向是章节，纵向是堆叠',
  'Quiet mode — hide the panels, keep the compass': '安静模式：藏起面板，只留罗盘',
  'Bold (while editing text)': '加粗（编辑文字时）',
  'Toggle the slide navigator': '显示 / 隐藏缩略图栏',
  'Zoom in (+)': '放大（+）',
  'Zoom out (−)': '缩小（−）',
  'map of the deck': '整本 deck 的地图',
  'Map of the deck (M)': '整本 deck 的地图（M）',
  'Map of the deck': '整本 deck 的地图',
  'Quiet room (the default) — show or hide the panels': '安静房间（默认）：显示或隐藏面板',
  'All notes': '全部便签',
  'Notes for AI': '给 AI 的便签',
};

/** Translates one fixed English label. Unknown text is returned unchanged. */
export function t(english: string): string {
  if (!isChinese()) return english;
  return DICT[english] ?? english;
}

/** All known pairs, for tests and for spotting leftovers. */
export function dictionary(): Readonly<Record<string, string>> {
  return DICT;
}

/**
 * Translates the few labels that are assembled at run time (counts, the status
 * bar, “Slide 3 · 4 / 12”). Fixed wording is handled by `t()`; this only rewrites
 * the pieces around the numbers.
 */
export function tf(text: string): string {
  if (!isChinese() || !text) return text;
  let out = text;
  out = out.replace(/\bAdding (.+?)…/u, '正在添加 $1…');
  out = out.replace(/\bSlide (\S+) · (\d+) \/ (\d+)/u, '第 $2 / $3 页');
  out = out.replace(/\bSlide (\S+) · /u, '第 $1 页 · ');
  out = out.replace(/ · saving…/u, ' · 保存中…');
  out = out.replace(/ · unsaved/u, ' · 未保存');
  out = out.replace(/ · autosave/u, ' · 自动保存');
  out = out.replace(/\b(\d+) animations?\b/u, '$1 个动画');
  out = out.replace(/\b(\d+) slides? · /u, '$1 页 · ');
  out = out.replace(/\b(\d+) hidden\b/u, '隐藏 $1 页');
  out = out.replace(/\b(\d+) named sections?\b/u, '$1 个命名章节');
  out = out.replace(/\bno named sections?\b/u, '未分节');
  out = out.replace(/\b(\d+) objects\b/u, '$1 个对象');
  if (out === 'fit') return '适应';
  if (out === 'Multiple objects') return '多个对象';
  out = out.replace(/^Slide (\d+(?:\.\d+)?)$/u, '第 $1 页');
  out = out.replace(/^Deck (\d+)$/u, '整本 $1');
  return out;
}
