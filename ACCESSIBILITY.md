# JSON Atlas Accessibility

[简体中文](#json-atlas-无障碍声明)

JSON Atlas aims to make local JSON and JSON Lines files easier to read with a keyboard and with adjustable display settings. This statement covers the Windows desktop app, the browser edition, the macOS preview, and the VS Code and IntelliJ Platform previews. See the corresponding installation instructions. [Desktop and browser](README.md#install) · [VS Code extension](extensions/vscode/README.md) · [IntelliJ Platform plugin](extensions/intellij/README.md)

## Available features

- Find and common file and reading actions have keyboard shortcuts. In the standalone app, open **Settings → Keyboard and menus** to see the shortcuts for your platform.
- The standalone app offers light, dark, and system themes. You can zoom the tree canvas and adjust the text size in the IDE-style code view when that view is available.
- The settings tabs support arrow-key navigation. Search results and file loading use accessible status messages.

## Known limitations

- The tree is a visual canvas. Some interactions, including dragging the canvas and using node context menus, may require a pointer. Full keyboard navigation and screen-reader traversal of the tree have yet to be verified.
- In the desktop app, indexed large files use the paged tree view, so the IDE-style code view is unavailable for those files. In the IDE plugins, you can switch between the tree preview and the host IDE's source editor.
- The project has yet to complete a screen-reader compatibility review across browsers, desktop platforms, and IDE hosts, or a formal WCAG conformance assessment.

## Report an accessibility barrier

Use the [bug report form](https://github.com/The-cute-cat/json-atlas/issues/new?template=bug_report.yml) or contact the maintainer at [contact@hopecat.dpdns.org](mailto:contact@hopecat.dpdns.org). Include the app version and edition, operating system and browser or IDE if applicable, assistive technology and version, the action you attempted, and what happened. If a sample helps, provide a small synthetic JSON or JSONL file.

This address is for JSON Atlas maintenance, including accessibility reports. Unsolicited promotions, automated bulk mail, spam, and messages unrelated to the project will receive no reply.

# JSON Atlas 无障碍声明

JSON Atlas 希望用户能通过键盘和可调节的显示设置阅读本地 JSON 与 JSON Lines 文件。本声明适用于 Windows 桌面版、网页版、macOS 测试版以及 VS Code 和 IntelliJ Platform 插件。各版本的安装要求见相关说明。 [桌面与网页版](docs/README.zh-CN.md) · [VS Code 扩展](extensions/vscode/README.md) · [IntelliJ Platform 插件](extensions/intellij/README.md)

## 已提供的功能

- 查找、文件操作和常用阅读操作提供快捷键。独立版可在「设置 → 键盘与菜单」查看当前平台的键位。
- 独立版支持浅色、深色和跟随系统主题。树形画布可缩放，使用 IDE 代码视图时可单独调整字号。
- 设置页的标签可用方向键切换。搜索结果和文件加载进度提供可供辅助技术读取的状态提示。

## 已知限制

- 树形视图使用可视化画布。拖动画布、打开节点右键菜单等操作可能依赖指针设备。完整的键盘导航和屏幕阅读器逐节点浏览尚待验证。
- 桌面版的磁盘索引文件使用分页树形视图，无法切换到应用内的 IDE 代码视图。IDE 插件可配合宿主的源文件编辑器使用。
- 项目尚未完成跨浏览器、桌面平台和 IDE 的屏幕阅读器兼容性测试，也未完成正式的 WCAG 符合性评估。

## 反馈无障碍问题

可通过 GitHub 提交问题，或发邮件联系维护者。请说明应用版本和版本类型、操作系统、浏览器或 IDE、辅助技术及其版本，并描述当时尝试的操作和遇到的障碍。如需附样本，请使用小型合成 JSON 或 JSONL 文件。 [Bug 报告表单](https://github.com/The-cute-cat/json-atlas/issues/new?template=bug_report.yml) · [contact@hopecat.dpdns.org](mailto:contact@hopecat.dpdns.org)

该邮箱用于 JSON Atlas 项目维护，包括无障碍问题反馈。未经请求的推广、自动化群发、垃圾邮件及与项目无关的邮件不予回复。
