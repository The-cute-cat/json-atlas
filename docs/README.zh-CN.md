# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**只展开你想看的 JSON 分支。**

JSON Atlas 是一款免费开源的本地 JSON / JSONL / NDJSON 阅读与编辑工具。展开嵌套数据，按字段名或值查找字段，需要修改原文时切换到 IDE 视图。解析、索引和搜索都在本机完成，文件内容不会上传。

[![release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE)

[项目介绍与浏览器试用](https://the-cute-cat.github.io/json-atlas/) · [下载桌面版](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [反馈问题](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![JSON Atlas：在树形画布中展开示例接口响应](../assets/screenshots/hero.png)

**10 GB，100 万条 JSONL 记录。** Windows 桌面版实测，首次打开 **5.36 秒**显示根节点，两次复用已保存索引时 **0.92–1.09 秒**可预览。后台核验期间就能展开分支。[查看 1、5、10 GB 文件的性能测试](performance.zh-CN.md)。

### 为什么做 JSON Atlas

以前看一份 JSON，我经常只是想找某个字段，屏幕上却挤满了暂时用不上的分支。嵌套一深，往下翻几屏就容易忘记自己看到哪一层。我做 JSON Atlas，就是想在一张树形画布上，想看哪条分支就展开哪条，沿着它一层层读下去，其余分支先收着。

## 功能

- **阅读**：导图式展开、平移与缩放；长字段先显示预览，需要时再读取全文；字符串里的内嵌 JSON 可作为虚拟子树展开。
- **查找**：支持区分大小写、Unicode 全词以及常用正则表达式搜索，可限定在选中节点范围内，并支持双向循环跳转结果。
- **大文件**：宽分支分批展开并按页读取；超过阈值时在后台建立磁盘索引，按需读取页面，扫描与搜索都可以取消。
- **JSONL**：直接打开逐行记录，无需先转换为 JSON 数组。
- **编辑**：树形节点编辑与 IDE 文本视图共用内容和撤销历史，小文件支持格式化、保存与另存为；磁盘索引的大文件保持只读。
- **数据类导出**：为符合条件 JSON 文件推断数据模型，可预览、复制或保存 Java、Kotlin、TypeScript、C#、Python、Go 和 Rust 代码。
- **整理**：隐藏字段、复用展开模板，切换文件或恢复会话时保留实际展开的数组条目。
- **隐私**：文件内容从不上传，解析、索引和搜索都在本机运行。

### 选择版本

| | 桌面版 | 浏览器版 |
| --- | --- | --- |
| 用途 | 日常本地文件阅读与编辑 | 免安装试用，先从小文件开始 |
| 文件处理 | 超过阈值时建立磁盘索引，按页读取 | 阈值以内在内存中解析，超过阈值的文件拒绝打开 |
| 保存 | 写回原文件或另存为 | 下载修改副本 |
| 大文件编辑 | 磁盘索引模式只读 | IDE 视图有字符数、行数与结构复杂度限制 |

浏览器版首次打开需加载站点资源，但文件内容在浏览器中处理。离线单文件版可保存后离线运行；浏览器限制可能影响后台工作。大文件建议使用桌面版，首次索引耗时取决于数据与设备。

## 下载与安装

[发布页](https://github.com/The-cute-cat/json-atlas/releases) 提供稳定版与预发布版：中英文双语 EXE 安装包和免安装 ZIP 包，稳定版还提供英文（`en-US`）和简体中文（`zh-CN`）两种 MSI 安装包。稳定版 Windows 版本也以 MSIX 形式发布在 [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD)，商店版由商店负责更新，显示的版本号是包版本（例如 `1.5.0.0`），与应用内版本（`0.5.0`）不同。

首次启动时，应用按系统语言偏好顺序选择第一个受支持的语言（英语和简体中文，未匹配时使用英语）。可在「设置 → 外观与视图 → 界面语言」更换语言，之后重启桌面应用或刷新网页版即可生效。

| 版本 | 运行要求与安装方式 |
| --- | --- |
| Windows 桌面版 | Windows 10 / 11（64 位）及 Microsoft Edge WebView2。从[发布页](https://github.com/The-cute-cat/json-atlas/releases)选择 EXE / MSI 安装包或免安装包。 |
| Microsoft Store | Windows 10 / 11（64 位）。从 [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) 安装稳定版；由商店负责更新，应用内「检查更新」只面向 GitHub Releases。 |
| 浏览器版 | 打开[浏览器版](https://the-cute-cat.github.io/json-atlas/app.html)。离线单文件版可离线运行；保存会下载修改副本。 |
| macOS 测试版 | Apple 芯片，macOS 15 或更高版本。从成功的 [macOS 预览流程](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml)运行记录中下载产物。测试包未经过公证，可能被 Gatekeeper 拦截。 |
| Linux 桌面版 | 自 0.6.0 稳定版起正式支持 x86_64：`.deb` 适用于 Ubuntu 24.04 / 26.04 LTS、Debian 12 / 13 或 Linux Mint 22.x；`.rpm` 适用于 Fedora Workstation 44 / 45。Arch Linux 与 openSUSE Tumbleweed 可试用 AppImage。 |

桌面版默认每天检查一次 GitHub Releases 上的稳定版本；「检查更新」会打开独立弹窗，可查看结果或关闭自动检查。当稳定版更新包含匹配的 Linux 包时，「下载更新」会在浏览器中打开安装包下载地址，直接覆盖当前版本安装或替换 AppImage 即可。若启动时提示缺少 WebView2 运行时，请从 [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download) 安装 Evergreen Runtime 后重试。

Windows 安装包可关联 `.json`、`.jsonl`、`.ndjson` 和 `.jsonlines`。EXE 安装时可选择是否关联，MSI 则会注册这些类型；从 EXE 切换到 MSI 时需先卸载旧安装。如果系统已有默认应用，可在 Windows「设置 → 应用 → 默认应用」中选择 JSON Atlas。卸载 MSI 会不经提示清除当前用户的本地设置、阅读历史和缓存，升级时会保留这些数据；仅清理应用专用目录，不影响其他 Windows 用户的数据。macOS 上把应用移到废纸篓即可卸载，`~/Library/Application Support/io.hopecat.jsonatlas` 和 `~/Library/Caches/io.hopecat.jsonatlas` 下的用户数据可能保留。

Linux 上使用 `sudo apt install ./package.deb` 或 `sudo dnf install ./package.rpm` 安装。带预发布标签的构建为预览版。卸载前如需清理索引缓存，请先关闭 JSON Atlas，再以桌面用户身份（不要使用 sudo）运行 `json-atlas --clean-index-cache`（AppImage 为 `./YourFile.AppImage --clean-index-cache`），这样不会影响文档与设置；之后用 `apt remove` 或 `dnf remove` 移除软件包。参见 [Linux 构建与验收说明](../CONTRIBUTING.md#linux-x86_64-构建与验收)。

自 0.6.0 稳定版起，JSON Atlas 通过 **JSON Atlas Local** 插件正式支持 IDE，为已保存的本地 JSON 和 JSON Lines 文件提供只读树形预览，文件上限为 32 MiB。

| 插件 | 运行要求 | 安装入口 |
| --- | --- | --- |
| VS Code | 桌面版 VS Code 1.90 或更高版本 | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [扩展说明](../extensions/vscode/README.md) |
| IntelliJ Platform | 插件 0.1.8 需要 2026.2（构建号 `262`）或更高版本，并需要 JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [插件说明](../extensions/intellij/README.md) |

### 验证发布附件

通过 GitHub Releases 分发的 Windows 安装包和免安装版程序未配置 Windows 代码签名，因此 Windows 可能显示 SmartScreen 提示或「未知发布者」。对于带 GitHub Actions 构建证明的版本，可使用 [GitHub CLI](https://cli.github.com/) 验证下载文件是否与构建产物一致；将 `downloaded-file` 换成原始附件路径，ZIP 请在解压前验证：

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

构建证明用于验证产物来源与文件完整性；Windows 仍会执行自己的代码签名检查，验证通过后也可能显示提示。[GitHub 构建证明说明](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## 快速上手

1. 把文件拖入应用、用 Ctrl/⌘+O 打开，或双击已关联的 JSON / JSONL 文件。JSONL 会直接按每行一条记录打开。
2. 点击节点旁的箭头展开节点。拖动背景或滚动滚轮平移；按住 Ctrl/⌘ 滚动缩放。小文件在内存中解析，大文件按页加载。
3. 按 Ctrl/⌘+F 打开高级查找。可在侧栏切换已打开的文件；桌面版按完整本地路径区分同名文件。
4. 按 Ctrl/⌘+N 新建空白 JSON 文档。选中对象或数组后点击 **+** 添加子节点或数组元素。新建文档中已应用的修改会保存为草稿，重启后可恢复；保存或明确放弃草稿后清除。

在画布上按 Ctrl/⌘+V 可粘贴 JSON 或 JSONL 并打开为临时文档，应用直接使用本次粘贴事件中的文本。临时文档初始为未保存状态，不纳入桌面版重启恢复，首次成功保存时会要求选择位置；取消或保存失败则保持临时状态。浏览器版只能下载副本。桌面版仅接受本地磁盘路径，打开 UNC 共享或映射的网络磁盘文件前请先复制到本地。

## IDE 视图

在「设置 → 外观与视图 → 文件查看方式」中选择「简单结构自动使用 IDE」或「优先使用 IDE」，默认为树形视图。桌面版和浏览器版都可通过「查看 → IDE 视图」切换当前文件的视图。两种视图共用内容、修改和查找结果，IDE 中的搜索会跳到对应行。

自动模式适用于最多 2000 个值、12 层嵌套的结构；优先 IDE 放宽到 10000 个值、64 层。两者均限制为约 200 万字符、20000 行，超过后自动回退到树形视图。超过内存阈值或已建立磁盘索引的文件始终使用树形视图；关闭「限制复杂文件使用 IDE」后，可在阈值内手动对复杂文件使用 IDE。

IDE 直接编辑源文本，包括重命名键名、新增或删除字段。修改先保留在工作副本中，直到通过「文件 → 保存」（Ctrl/⌘+S）写回，或用「文件 → 保存为」（Ctrl/⌘+Shift+S）导出副本。草稿中可能暂时存在语法错误，切换文件后仍会保留；在切换到树形视图或保存前需要先修正。两种视图共用撤销和重做历史，普通文件不限步数；超过大文件阈值后，历史最多保留 50 步，并可能根据快照大小缩减到 10 步。

选择「编辑 → 格式化文档」或按 Ctrl+Alt+L / ⌘+⌥+L 格式化，JSON 使用两空格缩进；JSONL 会整理为每行一条记录，不受树形视图「首条记录」选项影响。格式化会校验完整文档，提示错误或注释行，且可以撤销。折叠、按嵌套层级着色的括号和结构引导线可辅助阅读；折叠只影响显示，「设置 → 外观与视图 → IDE 折叠箭头常驻显示」控制折叠图标是否始终显示。按 Ctrl/⌘ 加 `+` / `-` 可调整 IDE 字号，Ctrl/⌘+0 恢复默认，按住 Ctrl/⌘ 滚动滚轮也可缩放。缩放只影响显示，不修改内容。

## 键盘快捷键

常用操作参考 [IDEA Windows 键位](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)与 [macOS 键位](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html)，更多快捷键与右键菜单项可在「设置 → 键盘与菜单」中自定义。界面会按系统显示 Ctrl 或 ⌘。

| 操作 | Windows / Linux | macOS |
| --- | --- | --- |
| 打开文件 / 新建空白文档 | Ctrl+O / Ctrl+N | ⌘+O / ⌘+N |
| 保存 / 另存为 | Ctrl+S / Ctrl+Shift+S | ⌘+S / ⌘+Shift+S |
| 撤销 / 重做 | Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y） | ⌘+Z / ⌘+Shift+Z |
| 查找 / 下一个 / 上一个匹配 | Ctrl+F、F3 / Shift+F3 | ⌘+F、⌘+G / ⌘+Shift+G |
| 格式化 IDE 文档 | Ctrl+Alt+L | ⌘+⌥+L |
| 切换树形 / IDE 视图 | Ctrl+Alt+V 或 Ctrl+Shift+F6 | ⌘+⌥+V |
| 切换树形编辑模式 | Ctrl+Alt+E 或 Ctrl+Shift+E | ⌘+⌥+E |
| 展开全部 / 全部收起 | Ctrl+Shift+小键盘 + / − | ⌘+Shift+小键盘 + / − |
| 设置 / 关于 | Ctrl+Alt+S / F1 | ⌘+, / F1 |
| 关闭当前文件 | Ctrl+F4 | ⌘+W |

展开和收起只作用于树形视图，仍遵守分页和显示节点数量限制。普通输入框保留自身的文字撤销和光标移动；弹窗开启或输入法正在组字时，不执行上述文档快捷键。

## 编辑节点

单击树形节点卡片后按 Ctrl/⌘+C 复制节点内容，与右键「复制节点内容」一致：对象和数组为格式化 JSON，字符串为不带外层引号的文本。右键「复制路径」会复制节点的完整 JSON 路径，例如 `$.records[0].metadata`。输入框、IDE 和已有文字选区保留普通复制行为。

点击节点旁的箭头展开一级。双击分支竖线可跳到父节点；在「设置 → 树形阅读」中可以更改该操作或关闭它。点击右下角的缩放百分比可围绕当前画布中心恢复到 100%。

右键「临时隐藏节点」可在当前文件的树形视图和搜索结果中隐藏该节点及其子级；按住 Ctrl 打开右键菜单并选择同一项，可忽略数组下标并隐藏所有匹配节点。可在画布空白处的右键菜单中通过「管理隐藏规则」恢复路径；临时规则在关闭文件时清除。在「更多 → 模板编辑」中勾选要跨文件和数组元素显示的字段，「应用模板」保存规则，「退出模板编辑」放弃更改。模板模式支持 Ctrl/⌘+F 高级查找，点击眼睛图标可隐藏或显示所有匹配项。

右键「编辑节点…」可修改字符串、数字、布尔值、`null`、对象或数组；字符串直接输入文本，其他类型需要合法 JSON。开启「编辑 → 编辑模式」后点击卡片即可编辑；「编辑 → 撤销修改」使用共用的撤销历史。启用「Vim 风格快捷键」后，在画布空白处按 `i` 进入编辑模式，按 Esc 退出。新建文档支持直接在画布上执行结构编辑；磁盘索引的大文件以及从字符串展开的虚拟 JSON 节点保持只读。

修改先保存在工作副本中。桌面版按 Ctrl/⌘+S 或选择「文件 → 保存」写回原文件；如果原文件在磁盘上已变更，保存会停止并提供重新打开或另存为。保存后仍可撤销。关闭未保存的文件或退出时会提示确认；浏览器版保存会下载修改副本。树形编辑后的 JSONL 只导出有效记录，丢弃注释、空行以及被跳过的坏行；如果加载时跳过了某些行，直接保存会提示改用另存为。已打开的桌面文件被删除时，内存中的副本会变为未保存状态，可另存到新位置；索引或已卸载的文件会显示「文件缺失」。

## 导出数据类

对于符合设计模式大小限制的 JSON 文件，打开「更多 → 导出数据类…」，选择语言（Java POJO、Record 或 Lombok；TypeScript 类型或 Zod 模式；Python Pydantic 或 dataclass；Kotlin、C#、Go、Rust）和根类型名称，即可预览、复制或保存生成的代码。选项包括枚举和日期候选识别。推断使用完整文档；较长的输出在预览中可能只显示开头，复制和导出会使用完整代码。

## 查找

工具栏上有快捷搜索框。按 Ctrl+F 或选择「查看 → 查找…」打开高级查找浮窗：拖动左侧手柄可移动，点击图钉可固定位置，位置与固定状态会被记住。`Aa` 切换区分大小写，`ab` 切换全词，`.*` 切换正则。Enter / Shift+Enter、方向键或 F3 / Shift+F3 在结果间循环；Esc 或 × 关闭浮窗并保留结果。正则支持分组、字符类、重复、锚点与 Unicode 属性，不支持环视和反向引用，出错时会显示在查找栏下方。

先在树中点击一个节点，再开启 `≡`，即可只在该节点及其子级中查找；切换文件或清除搜索会退出范围限制。被隐藏的字段仍被排除，最多列出 1000 个匹配项。

搜索框输入 `1e21` 这类数字字面量时，也会按数值匹配 JSON 数字，即使文件中的写法不同；正则搜索与字符串内容仍按文本匹配。

## 大文件与已知限制

在「查看 → 设置… → 性能与内存 → 大文件阈值」中设置阈值（默认 64 MB）。桌面版会为超过阈值的文件在磁盘上建立索引，并在重启后复用已保存的索引。阈值选项、索引复用与内存设置见[大文件指南](guides/large-files.md)。

- **分批展开。** 磁盘索引模式的分支和内存模式下超过 3000 项的分支每页显示 1～1000 项，默认 100 项，可在「性能与内存 → 每页显示项数」调整；其他内存分支一次展开。批量展开在约 5000 个显示节点时暂停，可精简远处节点或收起分支后继续。
- **懒加载。** 在「性能与内存 → 大文件阅读模式」中选择「懒加载」，打开大文件时先只建立第一页，翻页时继续扫描。可在「索引导航」中查看进度、跳页或「建立完整索引」；懒加载期间只搜索当前页。
- **磁盘索引清理。** 在「性能与内存」中设置「索引闲置天数」或「索引磁盘预算（MiB）」，可自动清理未使用的磁盘索引，默认关闭；文件栏内各文件的索引和正在使用的索引会被保留。
- **按视区渲染**：大型内存树会推迟屏外节点的布局与绘制；索引树会把远处的叶子卡片替换为等尺寸占位，平移回来或选中搜索结果时再恢复。
- 索引页面缓存有固定预算，优先保留正在显示的页面；更改查询或关闭文档会取消后台搜索。
- 长字段只显示预览，单次全文读取或复制上限为 8 MiB（查找不受此限制）。
- 索引模式最多支持 128 层 JSON 嵌套，字段名最长 64 KiB。
- 浏览器版只打开阈值以内的文件，并会将整份文件载入内存。

安装或使用问题需要私下沟通时，可联系 [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org)。该邮箱用于 JSON Atlas 用户支持，未经请求的推广、自动群发、垃圾邮件及与用户支持无关的邮件不予回复。安全漏洞报告请参阅[安全策略](../SECURITY.md)。

## Star 历史

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## 开发与许可

浏览器开发先运行 `npm ci` 再运行 `npm run dev`。桌面开发请按[贡献指南](../CONTRIBUTING.md)安装前置依赖后运行 `npm run desktop:dev`。已发布版本见 [Releases](https://github.com/The-cute-cat/json-atlas/releases)，完整历史见[更新记录](../CHANGELOG.md)。JSON Atlas 使用 [Apache-2.0](../LICENSE) 许可证。版权所有 © 2026 The_cute_cat 和其他贡献者。
