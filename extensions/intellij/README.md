# JSON Atlas Local for IntelliJ Platform

Right-click a local `.json`, `.jsonl`, `.ndjson`, or `.jsonlines` file in the Project tool window and choose **Open in JSON Atlas Local**. The action is also available via **Find Action** when a supported file is selected or active. The preview opens as a **[JSON Atlas Local]** tab in the main editor area with the tree canvas, search, zoom, and node path and value copying. Double-clicking the source file still opens the standard text editor.

The preview reads the saved file in read-only mode, up to 32 MiB. Close and reopen the tab to reload saved changes. Version 0.1.8 requires IntelliJ Platform 2026.2 (build `262`) or later with a working JCEF runtime. The plugin declares an open-ended build range. See the compatible IDEs listed for your plugin version on [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local).

Right-click the canvas to expand, collapse, or reset the view. Press **Ctrl+F** (**Cmd+F** on macOS) with the preview focused to search. Configure the preview in **Settings → Tools → JSON Atlas Local**. Previously saved preferences are retained.

Enable **Use JSON Atlas Local file icons** on the same settings page to replace the icons for local JSON and JSON Lines files in the Project view, source editor tabs, and JSON Atlas Local preview tabs. The option is off by default.

In a valid JSON file smaller than 8 MiB, right-click empty canvas space and choose **Export data classes…** to preview and copy code for Java, Kotlin, TypeScript, C#, Python, Go, or Rust. To assign your own shortcut for opening the preview, search for **Open in JSON Atlas Local** in **Settings → Keymap**.

See the [Chinese changelog](CHANGELOG.md) or the **What's New** tab in the IDE's plugin settings.

## Build

Use Node.js 26, JDK 25, and Gradle 9. From the repository root:

```shell
npm ci
npm run build:intellij-preview
gradle -p extensions/intellij buildPlugin
```

Add `-PidePath="D:/path/to/IDE"` to build against a local 2026.2 IDE installation. The ZIP is in `extensions/intellij/build/distributions`. Install it via **Settings → Plugins → ⚙ → Install Plugin from Disk…**. For an isolated development instance, replace `buildPlugin` with `runIde`.

Run `gradle -p extensions/intellij verifyPlugin` after building the preview to check binary compatibility against both IntelliJ IDEA branches.
