# JSON Atlas

[English](README.md) · [简体中文](docs/README.zh-CN.md) · [日本語](docs/README.ja.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md)

**Open just the JSON branches you want to read.**

JSON Atlas is a free, open-source reader and editor for local JSON, JSONL, and NDJSON files. Expand nested data, find fields by key or value, and edit the source in the IDE view. The app parses, indexes, and searches file contents locally; nothing is uploaded.

[![Release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

[Project site](https://the-cute-cat.github.io/json-atlas/) · [Try in your browser](https://the-cute-cat.github.io/json-atlas/app.html) · [Desktop downloads](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [Report an issue](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![A sample API response on the JSON Atlas tree canvas](assets/screenshots/hero.png)

**A million records in a 10 GB JSONL file.** In a Windows desktop test, JSON Atlas showed the root in **5.36 s** on first open and **0.92–1.09 s** across two reopens with a saved index. You can browse while verification runs. [See the 1, 5 and 10 GB benchmarks](docs/performance.md).

See [Releases](https://github.com/The-cute-cat/json-atlas/releases) for published builds, the [Microsoft Store listing](https://apps.microsoft.com/detail/9NXP62ZFCJXD) for the store edition, the [changelog](CHANGELOG.md) for changes, and the [contribution guide](CONTRIBUTING.md) for build instructions.

On first launch, the interface uses the first supported language in your preferred language list. English and Simplified Chinese are supported, with English as the fallback. In **Settings → Appearance and view → Interface language**, you can choose a language and apply it immediately by restarting the desktop app or refreshing the web app, or apply it later.

### Why I built it

I often opened a JSON file looking for one field and found branches I didn't need taking up most of the screen. The deeper the nesting, the harder it was to follow the branch I cared about. I built JSON Atlas so I could open that branch one level at a time and leave the rest collapsed.

### What it's for

- **Understand unfamiliar structures:** expand objects and arrays level by level, inspect node paths, and hide fields you don't need.
- **Navigate large trees:** branches open in batches, and the tree defers off-screen rendering to reduce work while panning.
- **Find what matters:** search keys or values with case sensitivity, whole words, common regular expressions, and a selected-branch scope.
- **Read JSONL directly:** open line-delimited records without converting them to a JSON array first.
- **Edit small files:** tree editing and the IDE text view share the same content and undo history, with formatting, save, and Save As.

### Choose an edition

| | Windows desktop | Browser |
| --- | --- | --- |
| Best for | Everyday local reading and editing | Try it without installing; start with small files |
| File handling | Builds a disk index above the threshold and reads in pages | Parses in memory below the threshold and refuses larger files |
| Saving | Writes back to the original file or saves a copy | Downloads an edited copy |
| Large-file editing | Indexed mode is read-only | The IDE has limits on structure and text size |

The browser edition loads site resources on first visit but processes file content in your browser. The standalone HTML version can be saved and run offline; browser limits may affect background work. Use the desktop app for large files — first indexing time depends on the data and device.

## Install

The [Releases page](https://github.com/The-cute-cat/json-atlas/releases) includes stable builds and pre-releases. Windows builds provide a bilingual EXE installer and a portable ZIP. Stable releases also offer separate MSI installation wizards in English (`en-US`) and Simplified Chinese (`zh-CN`). You can choose the app language in Settings after installation.

Stable Windows builds are also published to the [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD). The store edition is listed as MSIX, updates through Microsoft Store, and shows the package version (for example `1.5.0.0`) rather than the app version (`0.5.0`).

The desktop app checks GitHub Releases daily for new stable versions. **Check for updates** opens a dialog where you can see the result or turn off automatic checks.

| Edition | Requirements and setup |
| --- | --- |
| Windows desktop | Windows 10 or 11 (64-bit) and Microsoft Edge WebView2. Choose the EXE or MSI installer from [Releases](https://github.com/The-cute-cat/json-atlas/releases). A portable package is also available and requires WebView2. |
| Microsoft Store | Windows 10 or 11 (64-bit). Install the stable build from the [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD). Updates are delivered by Microsoft Store, so the in-app check targets GitHub Releases only. |
| Browser | Open the [browser app](https://the-cute-cat.github.io/json-atlas/app.html). The standalone HTML version can run offline. Saving downloads an edited copy. |
| macOS preview | Apple silicon and macOS 15 or later. Sign in to GitHub and download the artifact from a successful [preview workflow run](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml). Open the DMG and drag the app into Applications. Gatekeeper may block the preview because it is not notarized. |
| Linux desktop | Official x86_64 support starts with stable 0.6.0. Get the `.deb` for Ubuntu 24.04 / 26.04 LTS, Debian 12 / 13, or Linux Mint 22.x, or the `.rpm` for Fedora Workstation 44 / 45 from [Releases](https://github.com/The-cute-cat/json-atlas/releases). |

Official IDE support starts with stable **0.6.0** through the **JSON Atlas Local** plugins. Both offer a read-only tree preview for saved local JSON and JSON Lines files up to 32 MiB. Download the VSIX or ZIP from [GitHub Releases](https://github.com/The-cute-cat/json-atlas/releases), or install from the respective marketplace once the plugin version is available there.

| Plugin | Requirements | Installation |
| --- | --- | --- |
| VS Code | Desktop VS Code 1.90 or later | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [VS Code guide](extensions/vscode/README.md) |
| IntelliJ Platform | Plugin 0.1.8 requires 2026.2 (build `262`) or later with JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [IntelliJ Platform guide](extensions/intellij/README.md) |

If the app reports a missing WebView2 Runtime, install the Evergreen Runtime and try again. [Download WebView2 from Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download).

The Windows installers can associate `.json`, `.jsonl`, `.ndjson`, and `.jsonlines` files. The EXE installer offers a choice, while the MSI registers these types. To switch from EXE to MSI, uninstall the EXE installation first; the MSI keeps compatibility with the existing file-type identifier. If another app is set as the default, choose JSON Atlas under Windows *Settings → Apps → Default apps*. MSI uninstallation clears the current user's local settings, reading history, and cache without prompting; upgrades preserve them. Only app-specific directories are cleared, and other Windows users' data is untouched.

The macOS preview is temporary-signed and not notarized; uninstall it by moving the app to Trash. User data under `~/Library/Application Support/io.hopecat.jsonatlas` and `~/Library/Caches/io.hopecat.jsonatlas` may remain.

On Linux, install the DEB with `sudo apt install ./package.deb` or the RPM with `sudo dnf install ./package.rpm`, substituting the downloaded filename. Arch Linux and openSUSE Tumbleweed can try the AppImage. Linux builds with pre-release tags are preview builds. See [Linux build and test instructions](CONTRIBUTING.md#linux-x86_64-构建与验收).

When a stable update includes a matching Linux package, **Download update** opens the installer download in your browser. Install the downloaded DEB or RPM over your current version, or replace your AppImage. The package manager or AppImage replacement completes the upgrade.

### Verify release downloads

Windows installers and the portable executable distributed through GitHub Releases do not carry Windows code signatures. Windows may show a SmartScreen warning or report an unknown publisher.

For releases that include GitHub Actions build attestations, the release workflow verifies the Windows and Linux packages and the VS Code and IntelliJ Platform plugin files before publication. You can independently verify that your downloaded file matches the bytes produced by this repository's build workflow. Run the following with [GitHub CLI](https://cli.github.com/), replacing `downloaded-file` with the path to the original release attachment. For ZIP files, verify the archive before extracting it.

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

The attestation verifies build provenance and file integrity. Windows uses its own code-signing checks and can still show a warning after verification succeeds. [GitHub's guide to build attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

To remove index caches before uninstalling on Linux, close JSON Atlas and run `json-atlas --clean-index-cache` as your desktop user without sudo. For AppImage, run `./YourFile.AppImage --clean-index-cache` before deleting it. This clears managed indexes in both the default and any configured custom cache directory and preserves your documents and settings. Then remove the package with `sudo apt remove json-atlas` or `sudo dnf remove json-atlas`.

## Quick start

1. Drop a file onto the app, open it with Ctrl/⌘+O, or double-click an associated JSON / JSONL file. JSONL opens directly as one record per line.
2. Click a node's arrow to expand it. Drag the background or scroll to pan; hold Ctrl/⌘ while scrolling to zoom. Small files are parsed in memory; large files load in pages.
3. Press Ctrl/⌘+F for advanced search. Switch between open files in the sidebar; the desktop app distinguishes same-named files by their full local paths.
4. Press Ctrl/⌘+N to create a blank JSON document. Select an object or array and click **+** to add a child or an array item. Applied edits in newly created documents are saved as drafts and can be restored after restart; saving or explicitly discarding a draft clears it.

Paste JSON or JSONL onto the canvas with Ctrl/⌘+V to open a temporary document. The app uses the text from that paste event directly — it does not read the clipboard or trigger a clipboard permission prompt. Search boxes, the IDE, and other inputs keep their normal paste behavior. A pasted document starts unsaved; the first successful desktop save asks for a location, shows the actual filename, and associates the path. Canceling or a failed save leaves it temporary. The browser edition can only download a copy and cannot learn the downloaded file's location. Unsaved pasted documents are excluded from desktop restart recovery, and the app prompts before closing or quitting.

The desktop app accepts local paths only. Copy files from UNC shares or mapped network drives to local storage before opening them.

## Features

- **Reading:** mind-map-style expansion, pan and zoom, and previews for long fields with on-demand full text.
- **Editing:** tree node editing, IDE text editing, formatting, undo, save, and Save As for small files; indexed large files stay read-only.
- **Model export:** preview, copy, or save models inferred from eligible JSON files for Java, Kotlin, TypeScript, C#, Python, Go, and Rust, with options for each language.
- **Finding:** case-sensitive, Unicode whole-word, and common regular-expression search with an optional selected-node scope and two-way result navigation.
- **Organizing:** hide fields, reuse expansion templates, and open JSON embedded in strings as virtual subtrees.
- **Large files:** background disk indexing above the threshold, with on-demand page reads and cancellable scans and searches.
- **Sessions:** preserve the exact expanded array items when switching files and optionally restore the last reading state on restart.
- **Privacy:** file content is never uploaded; parsing, indexing, and search run locally.

Settings use a two-column layout with categories on the left and options on the right, saved automatically. The category list supports arrow keys, Home, and End.

The browser edition shows **File**, **Edit**, **View**, and **Help** at the top. The **More** (⋯) menu follows the desktop layout and includes model export and template commands.

## IDE view

In **Settings → Appearance and view → Keep IDE fold arrows visible**, choose whether fold icons are always shown (off by default; they appear on hover over the line-number area and when keyboard-focused). Folded nodes keep their arrows and a shaded row; the cursor line, matching brackets, and the current nesting guide are highlighted. Icons scale with the font size and have no hover animation. Folding affects display only — saving, formatting, and search use the full content. Search expands folded matches, and a deletion spanning folded content expands it first to avoid removing hidden fields.

In **Settings → Appearance and view → Appearance theme**, choose light, dark, or follow system (the default). Manual choices are saved locally.

In **Settings → Appearance and view → File view mode**, choose *simple structures use the IDE automatically* or *prefer the IDE*. The tree is the default. Use **View → IDE view** to switch the current file on desktop or in the browser. Both views share content, edits, and search results, and IDE search jumps to the matching line.

The IDE edits source text directly, including renaming keys and adding or deleting fields. Changes stay in a working copy until **File → Save** (Ctrl/⌘+S) writes them back or **File → Save As** (Ctrl/⌘+Shift+S) exports a copy. Syntax errors may exist temporarily in the draft and survive a file switch; fix them before switching to the tree view or saving. Both views share undo and redo history with no step limit for ordinary files. Above the configured large-file threshold, history is capped at 50 steps and can shrink to 10 based on snapshot size. The IDE groups consecutive typing into one step. Undo with Ctrl/⌘+Z and redo with Ctrl/⌘+Shift+Z.

Choose **Edit → Format document** or press Ctrl+Alt+L / ⌘+⌥+L. JSON uses two-space indentation. JSONL becomes one record per line with all records shown, regardless of the tree's first-record option. Formatting validates the whole document and reports errors or comment lines. It can be undone.

In the IDE, press Ctrl/⌘ with `+` / `-` to change the font size and Ctrl/⌘+0 to reset, or hold Ctrl/⌘ while scrolling. Brackets are colored by nesting depth with dotted structure guides; brackets inside strings are excluded. Zoom affects display only, not content.

Files above the memory threshold or already disk-indexed always use the tree view. Automatic mode applies to structures with up to 2,000 values and 12 levels; prefer-IDE raises this to 10,000 values and 64 levels. Both cap at about 2 million characters and 20,000 lines, falling back to the tree beyond that. Turning off **Limit IDE for complex files** lets you use the IDE manually for complex files within the threshold.

## Keyboard shortcuts

Common actions adapt the [IDEA Windows keymap](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) and [macOS keymap](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html). **Settings → Keyboard and menus**, button tooltips, and footer hints show Ctrl or ⌘ according to your system.

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Copy selected node content (tree view) | Ctrl+C | ⌘+C |
| Save | Ctrl+S | ⌘+S |
| Save As a copy | Ctrl+Shift+S | ⌘+Shift+S |
| Undo / Redo | Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) | ⌘+Z / ⌘+Shift+Z |
| New blank document | Ctrl+N | ⌘+N |
| Open file | Ctrl+O | ⌘+O |
| Close current file | Ctrl+F4 | ⌘+W |
| Find | Ctrl+F | ⌘+F |
| Next / previous match | F3 / Shift+F3 | ⌘+G / ⌘+Shift+G |
| Format IDE document | Ctrl+Alt+L | ⌘+⌥+L |
| Settings | Ctrl+Alt+S | ⌘+, |
| Switch tree / IDE view (customizable) | Ctrl+Alt+V or Ctrl+Shift+F6 | ⌘+⌥+V |
| Switch tree edit mode (customizable) | Ctrl+Alt+E or Ctrl+Shift+E | ⌘+⌥+E |
| Reset view / IDE font size (customizable) | Ctrl+Alt+0 | ⌘+⌥+0 |
| About JSON Atlas | F1 | F1 |
| Expand all / current page | Ctrl+Shift+Numpad + | ⌘+Shift+Numpad + |
| Collapse all | Ctrl+Shift+Numpad − | ⌘+Shift+Numpad − |
| Next / previous file | Alt+→ / Alt+← | ⌘+Shift+] / ⌘+Shift+[ |

Expand and collapse act on the tree view only and still respect paging and display-node limits. Regular inputs keep their own text undo and cursor movement; document shortcuts do not fire while a dialog is open or an input method is composing text. The original Shift+Alt+F formatting and Ctrl+W close-file (outside inputs) shortcuts remain available.

## Editing nodes

Select a tree node card and press Ctrl/⌘+C to copy its content, same as the right-click *Copy node content*: objects and arrays become formatted JSON, strings become unquoted text. **Settings → Tree reading → Show node selection outline** is off by default; enable it to outline the selected node. Clicking blank canvas clears the selection. Inputs, the IDE, and existing text selections keep normal copy behavior.

Right-click *Copy path* copies the node's full JSON path, for example `$.records[0].metadata`, using bracket notation for special field names. Click a node's arrow to expand one level.

Double-click a vertical branch line to jump to its parent. The parent outline pulses twice to show where you landed. In **Settings → Tree reading**, you can change the double-click action to jump and collapse the branch, or turn it off. The array index style setting can emphasize brackets or underline indexes.

Click the zoom percentage in the lower-right corner to return to 100% around the current canvas center.

Right-click a node and choose **Temporarily hide node** to hide that node and its descendants in the current file's tree view and search. The default matches the exact path. Hold Ctrl while opening the node's context menu and choose the same item to ignore array indexes and hide all matching nodes. **Settings → Tree reading → Temporary hiding mode** sets the default, and Ctrl switches modes for one action. To restore a path, right-click the blank canvas and choose **Manage hidden rules**. Temporary rules clear when you close the file. Use the template editor to save rules that apply across files and match the same structure across array items. **Settings → Keyboard and menus → Context menu** adjusts which items appear and their order.

From **More → Template editor**, check the fields to show on the current canvas. Browse array elements by page or search for field names. A visibility rule applies to matching paths across array elements. Choose **Apply template** to save your changes or **Exit template editor** to discard them and return to reading.

In template mode, press Ctrl+F (⌘+F on Mac) for advanced search with case sensitivity, whole words, and regex. The eye icon hides or shows all matches. When results hit the limit, narrow the query before applying a bulk action.

Right-click a node and choose *Edit node…* to change strings, numbers, booleans, `null`, objects, or arrays. Strings are plain text; other types require valid JSON, and the type selector can change a value's type.

Enable editing from **Edit → Edit mode** and click a card to edit. **Edit → Undo changes** uses the shared undo history described above. With *Vim-style editing shortcuts* enabled, focus the blank canvas and press `i` to enter edit mode or Esc to leave.

Changes stay in a working copy. On desktop, Ctrl/⌘+S or **File → Save** writes back to the original file; if it changed on disk, saving stops and offers to reopen or Save As. You can still undo after saving, and undone changes need another save. **Save As** opens a location picker to export a differently named copy. Closing an unsaved file or quitting prompts for confirmation. The browser edition downloads an edited copy.

Tree-edited JSONL exports only valid records, dropping comments, blank lines, and skipped bad lines. If any lines were skipped on load, a direct save prompts you to use Save As instead of overwriting the original.

When opening an existing file, the tree edit dialog changes a node's value, while the IDE can rename, add, or delete fields. New documents support these structural edits directly on the canvas. Disk-indexed large files and virtual JSON nodes expanded from strings stay read-only.

If an open desktop file is deleted, a copy still in memory becomes unsaved and can be saved to a new location. Indexed or unloaded files show **File missing**, as do files that are still missing when the app restores the previous session.

## Export data models

Open **More → Export data classes…** with a JSON file that meets the design-mode size limit. Choose a language and root type name, then preview, copy, or save the generated code. Options include Java POJO, Record, and Lombok, TypeScript types or Zod schemas, and Python Pydantic or dataclasses. Advanced options include enum and date candidate detection. The preview uses the full document for inference and may display only the beginning of long output. Copy and export use the full generated code.

## Search

A quick search box sits on the toolbar. Press Ctrl+F or choose **View → Find…** for the advanced popover: drag its left handle to move it, click the pin to keep it in place, and its position and pinned state are remembered. It moves back on screen when the window shrinks. The popover starts closed.

Inside, `Aa` toggles case sensitivity, `ab` toggles whole words, and `.*` toggles regex. Enter / Shift+Enter or the arrow keys cycle results; F3 / Shift+F3 also work. Esc or the × closes the popover and keeps results; the × next to the input clears the search. Typing in the top toolbar box returns to quick search, and spaces are kept as query content.

First click a node in the tree, then enable `≡` to search only that node and its descendants; the scope button's tooltip shows the path. Switching files or clearing the search exits the scope. Hidden fields stay excluded, and at most 1,000 matches are listed.

Regex supports groups, character classes, repetition, anchors, and Unicode properties; lookaround and backreferences are not supported, and errors appear below the search bar. Simplify the expression or narrow the scope if a complex pattern takes too long.

## Large files and known limits

Open **View → Settings…** and choose **Performance and memory → Large-file threshold**. The default is 64 MB. The desktop app indexes larger files on disk and can reuse a saved index after restart. See the [large-file guide](docs/guides/large-files.md) for threshold options, index reuse, and memory settings.

- **Paged expansion.** In-memory branches with more than 3,000 children and indexed branches show up to 100 items per page. Other in-memory branches open in a single page. *Expand all* and *Expand current page* work with each branch's current page. Bulk expansion pauses at around 5,000 displayed nodes. Use *Trim distant nodes* or collapse branches to continue.
- **Viewport-aware rendering:** large in-memory trees defer layout and painting for off-screen nodes. Indexed trees can replace distant leaf cards with same-size placeholders and restore them as you pan back or select a search result.
- The indexed page cache has a fixed budget and prioritizes displayed pages. Search lists up to 1,000 matches. Changing the query or closing the document cancels the background search.
- Long fields show a preview; a single full-text read or copy is capped at 8 MiB. Search is not subject to this limit.
- Indexed mode supports at most 128 levels of JSON nesting and field names up to 64 KiB.
- The browser edition opens only files within the threshold and still loads the whole file into memory. Generate the offline single-file build and the site with `npm run build:single` and `npm run build:site`.

For installation or usage questions that need a private reply, contact [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org). This address is for JSON Atlas user support. Unsolicited promotions, automated bulk mail, spam, and messages unrelated to user support will receive no reply. For security reports, see the [security policy](SECURITY.md).

## Star History

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Development and license

Run `npm ci` then `npm run dev` for browser development. For desktop development, install the prerequisites in the [contribution guide](CONTRIBUTING.md) and run `npm run desktop:dev`.

See [Releases](https://github.com/The-cute-cat/json-atlas/releases) for published builds and the [changelog](CHANGELOG.md) for the full history. JSON Atlas is licensed under [Apache-2.0](LICENSE). Copyright © 2026 The_cute_cat and contributors.
