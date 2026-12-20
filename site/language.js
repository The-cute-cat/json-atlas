import { resolveInterfaceLanguage } from './interface-language.js';

const english = {
  'JSON Atlas · 只展开你想看的分支': 'JSON Atlas · Explore the JSON you need',
  '在树形画布中逐层展开 JSON 分支，按视区绘制节点。支持按分支搜索、按页阅读大型 JSON 和 JSONL，文件在本机处理。': 'Explore JSON branches on a tree canvas that renders visible nodes. Search within branches and read large JSON and JSONL files page by page, with local processing.',
  '嵌套再深，也可以沿着关心的分支逐层往下读。在树形画布中展开、收起和搜索 JSON 与 JSONL。': 'Follow the branches you care about, however deep the nesting. Expand, collapse, and search JSON and JSONL on a tree canvas.',
  'JSON Atlas 的树形画布与字段搜索界面': 'The JSON Atlas tree canvas and field search',
  '跳到正文': 'Skip to content',
  '主导航': 'Main navigation',
  '功能': 'Features',
  '大文件与内存': 'Large files',
  '下载与试用': 'Downloads',
  '在线试用': 'Try online',
  '本地 JSON / JSONL 阅读与编辑': 'Local JSON and JSONL reading and editing',
  '只展开你想看的': 'Explore the',
  'JSON 分支。': 'JSON you need.',
  '嵌套一深，暂时用不上的分支就占满了屏幕，想看的字段反而难找。用树形画布沿着关心的分支逐层往下读，其余分支可以一直收着。': 'Deeply nested data can bury the fields you need. Follow the branches you care about one level at a time on the tree canvas, leaving the rest collapsed.',
  '在浏览器中试用': 'Try in your browser',
  '下载 Windows 版': 'Download for Windows',
  '免费开源 · 无需账号 · 文件在本机解析': 'Free and open source · No account needed · Files processed locally',
  '阅读流程': 'Reading workflow',
  '从结构到内容': 'From structure to content',
  '按分支展开': 'Explore branches',
  '沿着关心的路径查看对象和数组': 'Follow a path through objects and arrays',
  '定位字段': 'Find fields',
  '搜索键名或值，跳到对应节点': 'Search by key or value and jump to the matching node',
  '阅读与修改': 'Read and edit',
  '在画布中添加主题，或切换到 IDE 编辑': 'Add topics on the canvas or switch to the IDE view to edit',
  '打开试用版，选择一个本地文件': 'Open the web app and choose a local file',
  '树形画布': 'Tree canvas',
  '展开 · 查找 · 定位': 'Expand · Search · Jump to results',
  '查看树形画布原图': 'View the full-size tree canvas screenshot',
  '在树形画布中展开路线数据，用浮动搜索栏定位 distanceKm 字段': 'Route data expanded on the tree canvas, with the search bar finding a distanceKm field',
  '在示例路线数据中查找距离字段。截图使用虚构数据。': 'Searching for a distance field in fictional route data.',
  '阅读、查找与编辑': 'Read, search, and edit',
  '展开关心的分支': 'Expand the branches you need',
  '每次展开一层，父节点留在画布上，方便看清字段属于哪个对象或数组。遇到反复干扰阅读的字段，可以用隐藏规则从树形视图中隐藏它。': 'Expand one level at a time while keeping parent nodes visible so you can see which object or array owns each field. Use rules to hide distracting fields from the tree.',
  '按键名或值查找': 'Search by key or value',
  '搜索键名或值，支持大小写、全词和常用正则。可限定到选中分支，命中后定位到节点并查看路径。': 'Search by key or value with case sensitivity, whole-word matching, and common regular expressions. Search within a selected branch, then jump to a match and inspect its path.',
  '设计结构，编辑原文': 'Design structures and edit source',
  '在画布中添加、重命名和删除主题，或切换到 IDE 编辑与格式化原文。符合设计模式条件的 JSON 可导出为 Java、TypeScript 等七种语言的数据模型。': 'Add, rename, and delete topics on the canvas, or switch to the IDE view to edit and format the source. JSON supported by Design Mode can be exported as data models in seven languages, including Java and TypeScript.',
  '查看设计模式原图': 'View the full-size Design Mode screenshot',
  '设计模式的嵌套对象、添加按钮和主题右键菜单': 'Design Mode showing nested objects, an add button, and a topic context menu',
  '设计模式': 'Design Mode',
  '添加子主题、重命名和调整结构': 'Add child topics, rename them, and adjust the structure',
  '带行号、语法高亮、括号引导线和搜索命中高亮的 IDE 视图': 'IDE view with line numbers, syntax highlighting, bracket guides, and highlighted search results',
  'IDE 视图': 'IDE view',
  '需要修改原文时，切换到文本': 'Switch to text to edit the source',
  '按视区绘制，按页阅读大文件': 'Render visible nodes and read large files in pages',
  '在「设置 → 性能与内存」调整大文件阈值、索引重建方式和后台文件释放策略。详见': 'Set the large-file threshold, index rebuild mode, and background file unloading under Settings → Performance and Memory. See the ',
  '大文件指南': 'large-file guide',
  '按需绘制树形视图': 'Render the tree on demand',
  '宽分支分批展开。内存模式延后绘制大型树的屏外内容，索引模式可用等尺寸占位替换远处的叶子卡片，移回附近时再恢复。展开项过多时，可以精简远处未读节点。': 'Wide branches expand in batches. In-memory mode defers offscreen rendering in large trees. Indexed mode can replace distant leaf cards with same-size placeholders and restore them as you approach. When many branches are open, you can reduce distant unread nodes.',
  '桌面磁盘索引': 'Desktop disk indexing',
  '超过阈值时切换到只读树形视图，每页显示 1～1000 项，可开启懒加载按需扫描，也可自动清理闲置或超出预算的索引。智能重建可复用已有索引，并在内容显示后校验文件。': 'Files above the threshold open in a read-only tree with 1–1,000 items per page. You can enable lazy loading to scan on demand and clean up idle or over-budget indexes. Smart rebuild can reuse an existing index and validate the file after displaying its contents.',
  '按需载入文件标签': 'Load file tabs on demand',
  '小内存模式启动后先载入上次活动的文件，其余标签选中时再载入。后台文件可按闲置时间、载入上限或手动释放，保留标签和阅读位置。': 'Low-memory mode loads the last active file at startup and other tabs when selected. Unload background files by idle time, by the tab limit, or manually while keeping their tabs and reading positions.',
  '查看性能与内存设置原图': 'View the full-size Performance and Memory settings screenshot',
  '性能与内存设置，显示文件载入数量、索引子页缓存、后台释放按钮和同时载入上限': 'Performance and Memory settings showing loaded files, the index child-page cache, background unloading, and the loaded-file limit',
  '性能与内存设置中的文件载入状态和释放策略': 'File loading and unloading in Performance and Memory settings',
  '在线试用版随站点构建更新。桌面下载包的功能与变化见对应版本的': 'The online demo updates with the site. For desktop changes, see the ',
  '发布说明': 'release notes',
  '和': ' and ',
  '更新记录': 'Changelog',
  '。稳定版也可从': '. The stable build is also available from the ',
  '安装。': '.',
  '浏览器版': 'Browser edition',
  '即开即用': 'No installation',
  '先用一份小文件，感受树形阅读与搜索。': 'Start with a small file and try the tree and search views.',
  '在浏览器本地解析文件，不上传文件内容': 'Parse files locally in your browser without uploading them',
  '通过顶部菜单打开文件、切换视图和编辑': 'Open files, switch views, and edit from the top menu',
  '保存时下载修改后的副本': 'Download a copy when you save changes',
  '默认读取上限 64 MiB，可在设置中调到 256 MiB': 'Read up to 64 MiB by default, or raise the limit to 256 MiB',
  '打开浏览器版': 'Open the browser edition',
  '可将试用页另存为 HTML，离线打开。浏览器限制可能影响后台任务。': 'Save the demo as HTML to open it offline. Browser limits may affect background tasks.',
  'Windows 桌面版': 'Windows desktop',
  '完整文件工作流': 'Full file workflow',
  '适合经常阅读本地文件，或处理较大的数据。': 'For regular local file reading and larger datasets.',
  '支持本地文件打开、保存与文件关联': 'Open and save local files with file association support',
  '超过阈值的大型 JSON 和 JSONL 可建立磁盘索引': 'Index JSON and JSONL files above the size threshold on disk',
  '默认阈值 64 MiB，可选 32、128 或 256 MiB': 'Default threshold of 64 MiB, adjustable to 32, 128, or 256 MiB',
  '提供安装包和免安装版': 'Available as an installer or a portable ZIP',
  '查看 Windows 下载': 'See Windows downloads',
  'Windows 10 / 11 x64 · 需要 WebView2。发布页提供稳定版和已公开的预发布版，稳定版也可从': 'Requires WebView2 on Windows 10 or 11 x64. GitHub hosts stable and preview releases. The stable build is also available from the ',
  'GitHub 发布页提供的 Windows 安装包和免安装版程序未配置 Windows 代码签名，可能显示 SmartScreen 提示。带有构建证明的附件可以验证来源和完整性。': 'Windows installers and portable executables on GitHub Releases do not carry Windows code signatures and may trigger SmartScreen. Build attestations let you verify where a download came from and that it matches the build output. ',
  '查看验证方法': 'Learn how to verify downloads',
  'Linux x86_64 桌面从 0.6.0 正式版起在': 'Starting with stable 0.6.0, Linux x86_64 builds are available on ',
  '发布页': 'GitHub Releases',
  '提供 DEB、RPM 和 AppImage。': ' as DEB, RPM, and AppImage packages. ',
  '查看支持的发行版和安装方法': 'See supported distributions and installation instructions',
  'macOS 15 及以上的 Apple 芯片设备可试用': 'On Apple silicon with macOS 15 or later, try the ',
  'macOS 测试构建': 'macOS preview',
  '。下载构建产物需要登录 GitHub。': '. Sign in to GitHub to download the build.',
  '使用前了解': 'Before you start',
  '几个你可能关心的问题。': 'Frequently asked questions',
  '文件会传到服务器吗？': 'Are my files sent to a server?',
  '应用在本机解析、搜索和编辑文件，不提供文件上传或云同步。在线版首次打开需要从站点加载程序和图片；保存后的单文件 HTML 可以离线运行。': 'The app parses, searches, and edits files on your device. It does not offer file uploads or cloud sync. The web app loads its program and images from the site on first use. You can run the saved single-file HTML offline.',
  '支持 JSONL 和有问题的行吗？': 'How does JSON Atlas handle JSONL and invalid lines?',
  '支持 .jsonl、.ndjson 和 .jsonlines。默认跳过无法解析的行，也可在设置中启用严格模式。如果跳过了坏行，请用「另存为」保留原始文件。': 'JSON Atlas supports .jsonl, .ndjson, and .jsonlines. It skips invalid lines by default, and you can enable strict mode in Settings. If lines were skipped, use Save As to preserve the original file.',
  '能编辑多大的文件？': 'How large a file can I edit?',
  '树形编辑和 IDE 面向以内存方式载入的文件。设计模式适用于小于设定上限的 JSON，默认 8 MiB，最高可设为 32 MiB。磁盘索引模式提供只读树形视图。': 'The tree editor and IDE view work with files loaded into memory. Design Mode applies to JSON below its configured size limit, 8 MiB by default and up to 32 MiB. Indexed files open in a read-only tree.',
  '未保存的设计能恢复吗？': 'Can I recover unsaved designs?',
  '设计中的未保存修改会在本机暂存，重启时可以恢复。保存或确认放弃修改后，应用会移除对应草稿。': 'The app stores unsaved design changes locally so you can recover them after restarting. Saving or confirming that you want to discard the changes removes the draft.',
  '遇到问题，怎样提供有效反馈？': 'How can I report a problem?',
  '请在': 'On ',
  '提供应用版本、系统、操作步骤和脱敏后的最小样例。也欢迎分享你实际使用的场景，或通过 Pull Request 改进文档与代码。': ', include the app version, operating system, steps to reproduce, and a minimal example with sensitive data removed. You are also welcome to share how you use the app or contribute documentation and code through a pull request.',
  '从你手上的一份 JSON 开始': 'Start with a JSON file of your own',
  '复杂数据，也能清楚地读。': 'Make sense of complex data.',
  '立即试用': 'Try it now',
  '免费开源 · Apache-2.0': 'Free and open source · Apache-2.0',
  '项目链接': 'Project links',
  '源码': 'Source',
  '使用说明': 'User guide',
  '隐私政策': 'Privacy policy',
  '反馈': 'Feedback',
  '。': '.'
};

function translate(value) {
  const source = value.trim();
  return Object.hasOwn(english, source) ? value.replace(source, () => english[source]) : value;
}

const language = resolveInterfaceLanguage();
document.documentElement.lang = language;

if (language === 'en') {
  document.title = translate(document.title);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    node.nodeValue = translate(node.nodeValue);
  }
  for (const element of document.querySelectorAll('[aria-label], [alt], meta[content]')) {
    for (const attribute of ['aria-label', 'alt', 'content']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, translate(element.getAttribute(attribute)));
    }
  }
  document.querySelector('meta[property="og:locale"]').content = 'en_US';
  for (const link of document.querySelectorAll('[data-english-href]')) {
    link.setAttribute('href', link.dataset.englishHref);
  }
}
