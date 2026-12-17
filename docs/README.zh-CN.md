# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**只展开你想看的 JSON 分支。**

本地 JSON / JSONL 阅读与编辑工具。展开接口响应、嵌套配置和逐行记录，搜索键名或值并定位到节点；需要修改原文时，切换到 IDE 文本视图。文件内容在本机处理，不上传。

[![release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE)

[浏览器试用与项目介绍](https://the-cute-cat.github.io/json-atlas/) · [下载桌面版](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [反馈问题](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![JSON Atlas：在树形画布中展开示例接口响应，搜索并定位字段](../assets/screenshots/hero.png)

**10 GB，100 万条 JSONL 记录。** Windows 桌面版实测，首次打开 **5.36 秒**显示根节点，两次复用索引时 **0.92–1.09 秒**可预览。后台核验期间就能展开分支。[查看 1、5、10 GB 文件的打开、翻页和搜索实测](performance.zh-CN.md)。

### 为什么做 JSON Atlas

以前看一份 JSON，我经常只是想找某个字段，屏幕上却挤满了暂时用不上的分支。嵌套一深，往下翻几屏就容易忘记自己看到哪一层。我做 JSON Atlas，就是想在一张树形画布上，想看哪条分支就展开哪条，沿着它一层层读下去，其余分支先收着。

首次启动时，应用按系统语言偏好顺序选择第一个受支持的语言。目前支持英语和简体中文，未匹配时使用英语。在「设置 → 外观与视图 → 界面语言」更换语言后，可选择立即重启桌面应用、刷新网页，或稍后应用。

### 适合用来做什么

- **读懂陌生结构**：逐层展开对象与数组，查看节点路径，隐藏无关字段。
- **浏览大型树形结构**：宽分支分批展开，屏外内容按需绘制，减少平移时的布局和绘制开销。
- **定位关心的内容**：搜索键名或值，支持全词、常用正则与选中分支范围搜索。
- **查看 JSONL 记录**：直接打开逐行数据，无需先转换为 JSON 数组。
- **修改小文件**：节点编辑与 IDE 文本视图共用内容和撤销；支持格式化、保存与另存为。

### 选择版本

| | 桌面版 | 浏览器版 |
| --- | --- | --- |
| 用途 | 日常本地文件阅读与编辑 | 免安装试用，先从小文件开始 |
| 文件处理 | 超过阈值时建立磁盘索引，按页读取 | 阈值以内在内存中解析，超过阈值的文件拒绝打开 |
| 保存 | 写回原文件或另存为 | 下载修改副本 |
| 大文件编辑 | 磁盘索引模式只读 | IDE 视图有字符数、行数与结构复杂度限制 |

在线版首次打开需加载站点资源，文件内容在浏览器中处理。试用页可另存为单个 HTML 离线运行；浏览器限制可能影响后台任务。大文件建议使用桌面版，首次索引耗时取决于数据与设备。

已发布版本见 [Releases](https://github.com/The-cute-cat/json-atlas/releases)，稳定版也可从 [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) 安装。改动见 [更新记录](../CHANGELOG.md)，开发与构建说明见 [贡献指南](../CONTRIBUTING.md)。

## 下载与安装

自 **0.6.0 正式版**起，JSON Atlas 通过 **JSON Atlas Local** 插件正式支持 VS Code 和 IntelliJ Platform。两款插件均可在 IDE 内以只读树形视图预览已保存的本地 JSON 和 JSON Lines 文件，上限为 32 MiB。可从 [GitHub 发布页](https://github.com/The-cute-cat/json-atlas/releases) 下载 VSIX 或 ZIP 手动安装，也可在对应插件版本上架后从商店安装。

| 插件 | 运行要求 | 安装入口 |
| --- | --- | --- |
| VS Code | 桌面版 VS Code 1.90 或更高版本 | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [扩展说明](../extensions/vscode/README.md) |
| IntelliJ Platform | 插件 0.1.8 需要 2026.2（构建号 `262`）或更高版本，并需要 JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [插件说明](../extensions/intellij/README.md) |

[发布页](https://github.com/The-cute-cat/json-atlas/releases) 提供中英文双语 EXE 安装包和免安装 ZIP。正式版还提供英文（`en-US`）和简体中文（`zh-CN`）两种 MSI，按安装向导语言选择即可。安装后可在设置中切换应用界面语言。若启动时提示缺少 WebView2，请安装 Microsoft 提供的 Evergreen Runtime 后重试。[下载 WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download)。

稳定版也发布在 [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD)。商店版以 MSIX 包分发，由商店负责更新，显示的版本号是包版本（例如 `1.5.0.0`），与应用内版本（`0.5.0`）不同。

桌面版默认通过 GitHub Releases 每天检查一次正式版本，有新版本时会在应用内提醒。菜单中的「检查更新…」会打开独立弹窗，可查看结果或关闭自动检查。点击提醒会用默认浏览器打开发布页，由你选择安装包。

- 系统要求：Windows 10 / 11（64 位）。界面依赖 Microsoft Edge WebView2 运行时（Windows 11 与较新的 Windows 10 已自带）。
- 从 [Releases](https://github.com/The-cute-cat/json-atlas/releases) 下载所需版本的 `*-setup.exe` 或 `.msi`，选择一种安装即可。
- 也可以从 [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) 安装稳定版。商店版由商店更新，应用内的「检查更新」只面向 GitHub Releases，不会提示商店版本。
- 支持关联 `.json`、`.jsonl`、`.ndjson`、`.jsonlines`。EXE 安装时可选择关联，MSI 会注册这些文件类型；如系统已有默认应用，可在 Windows 的“打开方式”中选择 JSON Atlas。
- 免安装试用：[打开浏览器版](https://the-cute-cat.github.io/json-atlas/app.html)。浏览器版与桌面版共用阅读界面，不提供原生磁盘索引与文件关联。
- 从 EXE 切换到 MSI 时，先卸载旧安装方式，再安装新包。MSI 保留对原有文件类型标识的兼容；如果 Windows 已将格式设为其他应用，请在“设置 → 应用 → 默认应用 → JSON Atlas”中确认默认打开方式。
- Windows MSI 和 EXE 正常卸载时自动清除当前用户的磁盘索引缓存，包括迁移到自定义目录的索引。自动更新保留缓存。MSI 还会清除本地设置和阅读历史。EXE 的其他应用数据仍由卸载界面的选项控制。原始 JSON / JSONL 文件会保留。

### macOS 测试版

面向搭载 Apple 芯片（M 系列）的 Mac，测试范围从 macOS 15 开始。到 [GitHub Actions](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml) 打开一次成功的运行，登录后在 **Artifacts** 下载 `JSON-Atlas-macOS-arm64-preview`。解压并打开 DMG，把 JSON Atlas 拖入「应用程序」。测试包使用临时签名，未经过 Apple 公证，可能被 Gatekeeper 拦截。

把 JSON Atlas 从「应用程序」移到废纸篓即可卸载。卸载不会自动清理用户数据；`~/Library/Application Support/io.hopecat.jsonatlas` 和 `~/Library/Caches/io.hopecat.jsonatlas` 等应用专用目录如果存在，可能会保留。

### Linux 桌面版

从 **0.6.0 正式版**起，[发布页](https://github.com/The-cute-cat/json-atlas/releases)提供 Linux x86_64 桌面安装包。Ubuntu 24.04 / 26.04 LTS、Debian 12 / 13 和 Linux Mint 22.x 使用 `.deb`，用 `sudo apt install './包名.deb'` 安装。Fedora Workstation 44 / 45 使用 `.rpm`，用 `sudo dnf install './包名.rpm'` 安装。

Arch Linux 和 openSUSE Tumbleweed 可试用 AppImage。在终端用 `chmod +x './文件名.AppImage'` 后直接运行。若系统缺少 FUSE 2，可以用 `./文件名.AppImage --appimage-extract-and-run` 启动。带预发布标签的 Linux 下载包用于试用。参见[构建与验收说明](../CONTRIBUTING.md#linux-x86_64-构建与验收)。

### 验证发布附件

GitHub Releases 提供的 Windows 安装包和免安装版程序未配置 Windows 代码签名。运行时，Windows 可能显示 SmartScreen 提示或「未知发布者」。

对于带有 GitHub Actions 构建证明的版本，发布工作流会在公开前验证 Windows、Linux 和 VS Code、IntelliJ Platform 插件的附件。下载后，你也可以确认文件与本仓库工作流构建的产物一致。使用 [GitHub CLI](https://cli.github.com/) 执行下面的命令，将「下载的文件」换成原始附件的路径。ZIP 文件请在解压前验证。

```sh
gh attestation verify "下载的文件" --repo The-cute-cat/json-atlas
```

构建证明用于验证产物来源和文件完整性。Windows 独立检查代码签名，构建证明通过后仍可能显示提示。[GitHub 构建证明说明](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## 快速上手

1. 拖入文件、使用“文件 → 打开文件…”（Ctrl+O），或双击已关联的 JSON / JSONL 文件。
2. 点击节点旁的箭头展开；在空白处拖动或滚动滚轮平移，按住 Ctrl 配合滚轮缩放。小文件直接在内存中读取，大文件按页加载。
3. 按 Ctrl+F 或选择“查看 → 查找…”打开高级查找，定位到匹配的节点。
4. 打开的多个文件组成工作区，可在侧栏切换；同名文件按完整路径区分。

在主页或画布空白处按 Ctrl/⌘+V，即可把剪贴板中的 JSON / JSONL 文本打开为左侧的临时文件。直接使用本次粘贴事件携带的文本，不主动读取剪贴板，也不会触发剪贴板读取授权窗口。搜索框、IDE 和其他输入框保留普通粘贴行为。

临时文件首次打开即标记为未保存。桌面版首次保存时选择位置，成功后会显示实际文件名并关联该路径，后续保存写回此文件；取消或保存失败时仍保留临时状态。浏览器版保存只下载副本，无法获取下载文件的本地位置。从剪贴板打开的桌面临时文件不会加入重启恢复列表，关闭或退出时会提示。

按 Ctrl/⌘+N 新建空白 JSON 文档。选中对象或数组后，点击右侧「＋」添加子主题或数组元素。新建设计中已应用的修改会自动暂存，重启后可恢复，保存成功或确认放弃后清除草稿。

桌面版仅接受本地磁盘路径，不支持 UNC 共享路径或映射的网络磁盘；请先把需要阅读的文件复制到本地。取消加载会停止当前批次中尚未打开的文件。

## 功能

- **阅读**：导图式展开、平移、缩放；长字段先显示预览，需要时再读取全文。
- **编辑**：小文件支持节点编辑、IDE 文本编辑、格式化、撤销、保存与另存为；大文件索引模式保持只读。
- **数据类导出**：为符合设计模式条件的 JSON 生成 Java、Kotlin、TypeScript、C#、Python、Go 或 Rust 数据模型，可预览、复制或另存代码。
- **查找**：区分大小写、Unicode 全词、常用正则，可限定在当前选中节点范围内；结果支持双向循环跳转。
- **整理**：隐藏无关字段、套用展开模板、把字符串里的内嵌 JSON 作为子树展开。
- **大文件**：超过阈值的文件在后台建立磁盘索引，展开和搜索时按需读取；扫描与搜索都可以取消。
- **会话**：文件切换时保留实际展开的数组条目，可选择在重启后恢复上次的阅读状态。
- **隐私**：文件内容不上传，解析、索引与搜索在本机完成。

设置使用左侧分类、右侧选项的两栏界面，修改自动保存；左侧分类支持方向键、Home 和 End 切换。

网页版顶部也有「文件」「编辑」「查看」「帮助」菜单。右上角「更多」（⋯）沿用桌面版的选项，包括导出数据类和模板操作。

## IDE 查看方式

在“设置 → 外观与视图 → IDE 折叠箭头常驻显示”选择是否始终显示折叠图标，默认关闭，鼠标移到行号区域时即时显示；键盘聚焦折叠按钮时也会显示。已折叠节点的箭头始终显示，折叠行有整行底色；光标所在行、配对括号及当前层级引导线会显示定位提示。细线图标随字号缩放，显示与悬停均无动画；点击可折叠或展开对象与数组。折叠只影响显示，保存、格式化和搜索仍使用完整内容。搜索定位会展开折叠区域；跨越折叠内容的删除会先展开，避免误删隐藏字段。

在“设置 → 外观与视图 → 外观主题”选择白天、夜间或跟随系统。默认跟随系统，并实时响应系统外观变化；手动选择会保存在本机设置中。

在「设置 → 外观与视图 → 文件查看方式」选择「简单结构自动使用 IDE」或「优先使用 IDE」，即可用带行号、语法高亮的代码视图阅读。默认使用树形视图。桌面版和网页版都可通过「查看 → IDE 视图」临时切换当前文件。两种视图共用修改后的内容、撤销与查找结果，IDE 中的搜索会跳到对应行。

IDE 视图默认可以直接编辑原文，包括修改键名、新增和删除字段。修改先保留在工作副本中，通过“文件 → 保存”（Ctrl/⌘+S）写回当前文件，或“文件 → 另存为…”（Ctrl/⌘+Shift+S）导出副本。输入期间可以暂时存在语法错误，错误草稿在切换文件后仍会保留；修正后才能切到树形视图或保存。两种视图共用编辑历史，普通文件的撤销和重做不限步数。超过设置中的大文件阈值后，最多保留 50 步，按快照体积缩减时至少保留 10 步。IDE 合并连续输入，可按 Ctrl/⌘+Z 撤销、Ctrl/⌘+Shift+Z 重做。

选择「编辑 → 格式化文档」或按 Ctrl+Alt+L / ⌘+⌥+L。JSON 使用两空格缩进。JSONL 整理为每行一条记录，所有记录都会显示，不受树形视图「首条记录」选项影响。格式化会校验完整内容，遇到错误或注释行会提示，格式化也可以撤销。

IDE 内按 Ctrl/⌘ 加 `+` / `-` 放大或缩小字号，Ctrl/⌘+0 恢复默认；也支持按住 Ctrl/⌘ 滚动滚轮。括号按嵌套层级着色，配合细虚线结构引导线阅读；字符串内的括号不参与配色。缩放仅影响代码显示，不修改内容。

超过设置的内存阈值或已建立磁盘索引的文件始终使用树形视图。自动模式适用于最多 2000 个值、12 层嵌套的结构；优先 IDE 放宽到 10000 个值、64 层。两者均限制为约 200 万字符、20000 行，超过后自动回退到树形视图，避免复杂文件拖慢界面。关闭「限制复杂文件使用 IDE」后，可手动对阈值以内的复杂文件使用 IDE。

## 键盘快捷键

常用操作参考 [IDEA Windows 键位](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)与 [macOS 键位](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html)，按阅读器已有功能适配。“设置 → 键盘与菜单”、按钮提示与底部说明会按系统显示 Ctrl 或 ⌘。

| 操作 | Windows / Linux | macOS |
| --- | --- | --- |
| 复制选中节点内容（树形视图） | Ctrl+C | ⌘+C |
| 保存 | Ctrl+S | ⌘+S |
| 另存为副本 | Ctrl+Shift+S | ⌘+Shift+S |
| 撤销 / 重做 | Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y） | ⌘+Z / ⌘+Shift+Z |
| 新建空白文档 | Ctrl+N | ⌘+N |
| 打开文件 | Ctrl+O | ⌘+O |
| 关闭当前文件 | Ctrl+F4 | ⌘+W |
| 查找 | Ctrl+F | ⌘+F |
| 下一个 / 上一个匹配 | F3 / Shift+F3 | ⌘+G / ⌘+Shift+G |
| 格式化 IDE 文档 | Ctrl+Alt+L | ⌘+⌥+L |
| 设置 | Ctrl+Alt+S | ⌘+, |
| 切换树形 / IDE 视图（自定义） | Ctrl+Alt+V 或 Ctrl+Shift+F6 | ⌘+⌥+V |
| 切换树形编辑模式（自定义） | Ctrl+Alt+E 或 Ctrl+Shift+E | ⌘+⌥+E |
| 重置视图 / IDE 字号（自定义） | Ctrl+Alt+0 | ⌘+⌥+0 |
| 关于 JSON Atlas | F1 | F1 |
| 展开全部 / 当前页 | Ctrl+Shift+小键盘 + | ⌘+Shift+小键盘 + |
| 全部收起 | Ctrl+Shift+小键盘 − | ⌘+Shift+小键盘 − |
| 下一个 / 上一个文件 | Alt+→ / Alt+← | ⌘+Shift+] / ⌘+Shift+[ |

展开和收起只作用于树形视图，仍遵守分页和显示节点数量限制。普通输入框保留自身的文字撤销和光标移动；弹窗开启或输入法正在组字时，不执行上述文档操作。原有 Shift+Alt+F 格式化与 Ctrl+W 在非输入区域关闭文件的操作仍可使用。

## 修改节点

单击树形节点卡片选中后，按 Ctrl/⌘+C 复制节点内容，与右键“复制节点内容”一致：对象和数组为格式化 JSON，字符串为不带外层引号的文本。“设置 → 树形阅读 → 显示节点选中描边”默认关闭，开启后为选中节点显示描边；关闭不影响复制。点击画布空白处取消选择。输入框、IDE 和已有文字选区保留原有复制行为。

右键菜单中的“复制路径”会复制该节点的完整 JSON 路径，例如 `$.records[0].metadata`；特殊字段名使用方括号表示。展开一级可直接点击节点旁的箭头。

双击分支竖线可跳到父节点，父节点描边会闪烁两次，便于定位。在「设置 → 树形阅读」可改为跳转并收起分支，或关闭此操作。也可用「数组下标样式」为数组下标突出显示括号或添加下划线。

点击画布右下角的缩放百分比，可围绕当前画布中心恢复到 100%。

在树形视图右键选择「临时隐藏节点」，可从当前文件的树形视图和搜索结果中隐藏该节点及其子级。默认精准匹配路径。按住 Ctrl 右键节点，再选同一项，可忽略数组下标并隐藏所有匹配的节点。「设置 → 树形阅读 → 临时隐藏方式」可更改默认方式，Ctrl 会临时切换到另一种方式。右键画布空白处，打开「管理隐藏规则」即可逐条还原，关闭文件后会自动清除临时规则。模板编辑器保存的规则可跨文件使用，并匹配数组元素中的相同结构。「设置 → 键盘与菜单 → 右键菜单」可调整项目的显示和顺序。

从「更多 → 模板编辑」可在当前画布勾选要显示的字段。数组可以分页浏览，也可以按键名查找后续元素里的字段。同一字段路径的显隐规则适用于各数组元素。「应用模板」保存规则，「退出模板编辑」放弃本次更改并返回阅读。

模板模式下按 Ctrl+F（Mac 上按 ⌘+F）打开高级查找，支持区分大小写、全词和正则。点击眼睛可隐藏所有匹配节点，再点一次可显示它们。搜索结果达到上限时，请缩小范围后再批量操作。

右键点击节点并选择“编辑节点…”，修改字符串、数字、布尔值、null、对象或数组。字符串直接输入文本，其他类型需填写合法 JSON，也可以通过类型选择器改变值的类型。

通过顶部「编辑 → 编辑模式」开启后，点击卡片即可编辑。普通文件可通过「编辑 → 撤销修改」逐步撤销，步数不限。启用「Vim 风格快捷键」后，在画布空白处点击取得焦点，按小写 i 进入编辑模式，按 Esc 退出。

修改先保存在工作副本中。桌面版按 Ctrl/⌘+S 或选择“文件 → 保存”写回当前文件；如果原文件已被其他程序修改，会停止保存并提示重新打开或另存为。保存后仍可撤销，撤销产生的修改需要再次保存。“另存为…”会弹出保存位置选择窗口，导出不同名称的副本。关闭尚未保存的文件或退出应用会提示确认。浏览器预览的保存会下载修改副本。

JSONL 节点编辑后的文本仅保留有效记录，不保留注释、空白行及被跳过的坏行。如果加载时跳过了有问题的行，直接保存会提示使用“另存为”，避免覆盖原始记录。

打开已有文件时，树形视图的编辑弹窗用于修改节点值，可在 IDE 中重命名、新增或删除字段。新建文档可直接在画布上执行这些结构编辑。磁盘索引大文件和字符串中展开的虚拟 JSON 节点保持只读。

桌面版检测到原文件被删除时，仍在内存里的内容会标为未保存，可另存到新位置。索引文件和已释放文件会显示「文件缺失」，重启恢复时仍找不到原文件的标签也会显示这个状态。

## 导出数据类

对于符合设计模式大小限制的 JSON，打开「更多 → 导出数据类…」，选择目标语言和根类型名称，即可预览、复制或另存生成的代码。可选择 Java 普通 POJO、Record 或 Lombok、TypeScript 类型或 Zod 模式、Python Pydantic 或 dataclass 等。枚举和日期候选识别位于高级设置。推断使用完整文档，较长的代码预览可能只显示开头，复制和导出使用完整代码。

## 查找

工具栏上有固定的搜索框。按 Ctrl+F 或选择“查看 → 查找…”打开高级查找浮窗：拖动左侧手柄可移动，点击图钉可锁定位置；位置和锁定状态会被记住，缩小窗口时自动移回可见区域。浮窗每次启动默认关闭。

浮窗内 `Aa` 切换大小写，`ab` 切换全词，`.*` 切换正则。Enter / Shift+Enter 或上下箭头在结果间循环，F3 / Shift+F3 同样可用。Esc 或右上角 × 关闭浮窗并保留结果；输入框旁的 × 清除搜索。在顶部搜索框输入新内容会恢复普通搜索，空格作为查询内容保留。

先点击树中的节点，再开启 `≡`，即只在该节点及其下级内容中查找，范围按钮的提示会显示对应路径。文件切换或清除搜索会退出范围限制。被隐藏的字段继续排除，最多列出前 1000 个匹配节点。

正则支持分组、字符组、重复、锚点与 Unicode 属性；暂不支持环视和反向引用，错误会显示在查找栏下方。复杂表达式长时间无法完成时，请简化表达式或缩小查找范围。

## 大文件与已知限制

在「查看 → 设置… → 性能与内存 → 大文件处理阈值」中可选 32、64、128 或 256 MB，默认 64 MB。桌面版为超过阈值的文件建立磁盘索引，智能重建模式可在重启后复用已保存的索引。分页、索引重建与多文件内存设置见[大文件指南](guides/large-files.md)（英文）。

- **分批展开。** 内存模式下，超过 3000 项的分支每页显示最多 100 项，其余分支一次展开。磁盘索引模式下，每个分支每页最多显示 100 项。「展开全部」和「展开当前页」处理各分支当前页，批量展开达到约 5000 个显示节点时会暂停。可以精简远处节点或收起分支后继续。
- **按视区绘制**。内存模式下，支持该特性的浏览器可以跳过屏外顶层分支的绘制，并保留实际布局尺寸。磁盘索引模式下，远离视区的叶子卡片可换成等尺寸占位，平移回来或通过搜索定位时按需恢复。
- 索引子页缓存有固定预算，优先保留正在查看的页面。搜索最多列出 1000 条匹配，改换查询或关闭文档会取消后台搜索。
- 长字段只显示预览，单次全文读取或复制上限 8 MiB；查找不受此限制。
- 索引模式不支持超过 128 层的 JSON 嵌套，以及超过 64 KiB 的字段名。
- 正式安装包面向 Windows。浏览器版仅打开阈值以内的文件，仍需将整份文件载入内存。离线单文件版与站点可分别通过 `npm run build:single` 和 `npm run build:site` 生成。

安装或使用问题若需要私下沟通，可联系 [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org)。该邮箱用于 JSON Atlas 用户支持。未经请求的推广、自动化群发、垃圾邮件及与用户支持无关的邮件不予回复。报告安全漏洞请参阅[安全披露说明](../SECURITY.md)。

## Star 历史

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## 开发

开发环境、构建、测试和贡献说明见 [贡献指南](../CONTRIBUTING.md)。最短启动流程：

```powershell
git clone https://github.com/The-cute-cat/json-atlas.git
cd json-atlas
npm ci
npm run desktop:dev
```

欢迎通过 [Issues](https://github.com/The-cute-cat/json-atlas/issues/new/choose) 报告问题和提出建议。请提供版本、操作步骤和脱敏后的最小样例，避免提交真实业务文件或个人信息。

## 许可

JSON Atlas 使用 Apache-2.0 许可证，见 [LICENSE](../LICENSE)。版权所有 (c) 2026 The_cute_cat 和其他贡献者。
