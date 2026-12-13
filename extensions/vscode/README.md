# JSON Atlas Local for Visual Studio Code

Open local JSON and JSON Lines files as an interactive tree beside the VS Code text editor. Follow a nested branch, jump to a search match, or copy a node's path while keeping the source file open.

## Open a preview

- In Explorer, right-click a supported file and choose **Open in JSON Atlas Local**.
- With the source file active, run **Open in JSON Atlas Local** in the Command Palette to open the preview beside it.
- To switch the current tab to the preview, right-click the editor tab and choose **Reopen Editor With… → JSON Atlas Local**.
- To assign your own shortcut, open **Keyboard Shortcuts** and search for `jsonAtlas.openPreview`.

## Browse and search

- **Browse.** Expand objects and arrays one branch at a time. Drag the canvas to pan and use the zoom controls to get a closer look. Right-click empty canvas space to expand everything, collapse everything, or reset the view.
- **Search.** With the preview focused, press **Ctrl+F** (**Cmd+F** on macOS) to search keys and values. Advanced search supports case sensitivity, whole words, regular expressions, and limiting matches to the selected branch.
- **Inspect nodes.** Right-click a node to copy its JSON path or temporarily hide it. Enable **View full value** or **Copy value** in the node menu settings when you need those actions.
- **Generate data classes.** In a valid JSON file smaller than 8 MiB, right-click empty canvas space and choose **Export data classes…**. Preview and copy code for Java, Kotlin, TypeScript, C#, Python, Go, or Rust.

## Settings

Open **Settings → Extensions → JSON Atlas Local**, or search for `@ext:The-cute-cat.json-atlas-local`. Set the preview theme, tree layout, initial expansion depth, array labels, JSON Lines handling, Vim-style navigation, and node menu visibility and order. The node menu order can be edited in `settings.json`.

To use the plugin's JSON file icons in Explorer and editor tabs, choose **JSON Atlas Local** under **Preferences: File Icon Theme**. To turn them off, select your previous file icon theme. VS Code applies one file icon theme to the whole window, so other files and folders use this theme's fallback icons.

Preferences saved by earlier versions migrate to VS Code user settings. Any values already configured there take precedence.

## Supported files

Desktop VS Code can preview local `.json`, `.jsonl`, `.ndjson`, and `.jsonlines` files up to **32 MiB**. The preview reads the saved file locally in read-only mode. Close and reopen the preview to pick up saved changes. The standalone [JSON Atlas desktop app](https://github.com/The-cute-cat/json-atlas) supports disk indexing for larger files.

## 简体中文快速开始

在资源管理器里右键文件，选择 **用 JSON Atlas Local 打开**，即可打开只读树形预览。聚焦预览后按 **Ctrl+F**（macOS 为 **⌘F**）查找键名和值。到 **设置 → 扩展 → JSON Atlas Local** 调整主题、布局、JSONL 读取方式和右键菜单。扩展支持最大 **32 MiB** 的本地文件。

[Project documentation](https://github.com/The-cute-cat/json-atlas) · [Report an issue](https://github.com/The-cute-cat/json-atlas/issues)

## Build from source

From the repository root, run `npm ci` and `npm run build:vscode`. The unpacked extension is in `dist/vscode`. Launch an Extension Development Host with `code --extensionDevelopmentPath=<absolute path to dist/vscode>`, or run `npx @vscode/vsce package` from that folder to create a VSIX. Install the package with **Extensions → … → Install from VSIX…**.
