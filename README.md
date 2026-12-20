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

### Why I built it

I often opened a JSON file looking for one field and found branches I didn't need taking up most of the screen. The deeper the nesting, the harder it was to follow the branch I cared about. I built JSON Atlas so I could open that branch one level at a time and leave the rest collapsed.

## Features

- **Reading:** mind-map-style expansion, pan and zoom, previews for long fields with on-demand full text, and JSON embedded in strings opened as virtual subtrees.
- **Finding:** case-sensitive, Unicode whole-word, and common regular-expression search with an optional selected-node scope and two-way result navigation.
- **Large files:** branches open in batches with paged reads; above the threshold, a background disk index serves pages on demand, and scans and searches can be cancelled.
- **JSONL:** open line-delimited records directly without converting them to a JSON array first.
- **Editing:** tree node editing and an IDE text view sharing the same content and undo history, with formatting, save, and Save As for small files; indexed large files stay read-only.
- **Model export:** preview, copy, or save models inferred from eligible JSON files for Java, Kotlin, TypeScript, C#, Python, Go, and Rust.
- **Organizing:** hide fields, reuse expansion templates, and preserve expanded array items when switching files or restoring a session.
- **Privacy:** file content is never uploaded; parsing, indexing, and search run locally.

### Choose an edition

| | Windows desktop | Browser |
| --- | --- | --- |
| Best for | Everyday local reading and editing | Try it without installing; start with small files |
| File handling | Builds a disk index above the threshold and reads in pages | Parses in memory below the threshold and refuses larger files |
| Saving | Writes back to the original file or saves a copy | Downloads an edited copy |
| Large-file editing | Indexed mode is read-only | The IDE has limits on structure and text size |

The browser edition loads site resources on first visit but processes file content in your browser. The standalone HTML version can be saved and run offline; browser limits may affect background work. Use the desktop app for large files — first indexing time depends on the data and device.

## Install

[Releases](https://github.com/The-cute-cat/json-atlas/releases) includes stable builds and pre-releases: a bilingual Windows EXE installer and portable ZIP, plus separate MSI installers in English (`en-US`) and Simplified Chinese (`zh-CN`) for stable releases. Stable Windows builds are also published to the [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) as MSIX; the store edition updates through Microsoft Store and shows the package version (for example `1.5.0.0`) rather than the app version (`0.5.0`).

The interface uses the first supported language in your preferred language list (English and Simplified Chinese; English fallback). Change it in **Settings → Appearance and view → Interface language**, then restart the desktop app or refresh the web app to apply.

| Edition | Requirements and setup |
| --- | --- |
| Windows desktop | Windows 10/11 (64-bit) and Microsoft Edge WebView2. Use the EXE/MSI installer or portable package from [Releases](https://github.com/The-cute-cat/json-atlas/releases). |
| Microsoft Store | Windows 10/11 (64-bit). Stable build from the [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD); updates come from the Store, so the in-app check targets GitHub Releases only. |
| Browser | Open the [browser app](https://the-cute-cat.github.io/json-atlas/app.html). The standalone HTML version runs offline; saving downloads an edited copy. |
| macOS preview | Apple silicon and macOS 15+. Download the artifact from a successful [preview workflow run](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml). Not notarized; Gatekeeper may block it. |
| Linux desktop | Official x86_64 support starts with stable 0.6.0: `.deb` for Ubuntu 24.04 / 26.04 LTS, Debian 12 / 13, or Linux Mint 22.x; `.rpm` for Fedora Workstation 44 / 45. Arch Linux and openSUSE Tumbleweed can try the AppImage. |

The desktop app checks GitHub Releases daily for stable versions; **Check for updates** opens a dialog with the result and a toggle for automatic checks. When a stable update includes a matching Linux package, **Download update** opens the installer download in your browser; install it over the current version or replace the AppImage. If the app reports a missing WebView2 Runtime, install the Evergreen Runtime from [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download).

The Windows installers can associate `.json`, `.jsonl`, `.ndjson`, and `.jsonlines`. The EXE installer offers a choice while the MSI registers these types; uninstall the EXE before switching to the MSI. If another app is set as the default, choose JSON Atlas under Windows *Settings → Apps → Default apps*. MSI uninstallation clears the current user's local settings, reading history, and cache without prompting; upgrades preserve them. Only app-specific directories are cleared, and other Windows users' data is untouched. On macOS, uninstall by moving the app to Trash; user data under `~/Library/Application Support/io.hopecat.jsonatlas` and `~/Library/Caches/io.hopecat.jsonatlas` may remain.

On Linux, install the DEB with `sudo apt install ./package.deb` or the RPM with `sudo dnf install ./package.rpm`. Builds with pre-release tags are previews. To remove index caches before uninstalling, close JSON Atlas and run `json-atlas --clean-index-cache` (or `./YourFile.AppImage --clean-index-cache`) as your desktop user without sudo; this preserves documents and settings. Then remove the package with `apt remove` or `dnf remove`. See the [Linux build and test instructions](CONTRIBUTING.md#linux-x86_64-构建与验收).

Official IDE support starts with stable **0.6.0** through the **JSON Atlas Local** plugins, offering a read-only tree preview for saved local JSON and JSON Lines files up to 32 MiB.

| Plugin | Requirements | Installation |
| --- | --- | --- |
| VS Code | Desktop VS Code 1.90 or later | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [VS Code guide](extensions/vscode/README.md) |
| IntelliJ Platform | Plugin 0.1.8 requires 2026.2 (build `262`) or later with JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [IntelliJ Platform guide](extensions/intellij/README.md) |

### Verify release downloads

Windows installers and the portable executable distributed through GitHub Releases do not carry Windows code signatures, so Windows may show a SmartScreen warning or report an unknown publisher. For releases that include GitHub Actions build attestations, verify with [GitHub CLI](https://cli.github.com/), replacing `downloaded-file` with the original attachment path (verify ZIP archives before extracting):

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

Attestations verify build provenance and file integrity; Windows still applies its own code-signing checks and may show a warning after verification succeeds. [GitHub's guide to build attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## Quick start

1. Drop a file onto the app, open it with Ctrl/⌘+O, or double-click an associated JSON / JSONL file. JSONL opens directly as one record per line.
2. Click a node's arrow to expand it. Drag the background or scroll to pan; hold Ctrl/⌘ while scrolling to zoom. Small files are parsed in memory; large files load in pages.
3. Press Ctrl/⌘+F for advanced search. Switch between open files in the sidebar; the desktop app distinguishes same-named files by their full local paths.
4. Press Ctrl/⌘+N to create a blank JSON document. Select an object or array and click **+** to add a child or an array item. Edits in new documents are saved as drafts and restored after restart; saving or explicitly discarding a draft clears it.

Paste JSON or JSONL onto the canvas with Ctrl/⌘+V to open a temporary document; the app uses the text from that paste event directly. A pasted document starts unsaved, is excluded from desktop restart recovery, and asks for a location on the first successful save; canceling or a failed save leaves it temporary. The browser edition only downloads a copy. The desktop app accepts local paths only — copy files from UNC shares or mapped network drives to local storage before opening them.

## IDE view

In **Settings → Appearance and view → File view mode**, choose *simple structures use the IDE automatically* or *prefer the IDE*; the tree is the default. Use **View → IDE view** to switch the current file on desktop or in the browser. Both views share content, edits, and search results, and IDE search jumps to the matching line.

Automatic mode applies to structures with up to 2,000 values and 12 levels; prefer-IDE raises this to 10,000 values and 64 levels. Both cap at about 2 million characters and 20,000 lines, falling back to the tree beyond that. Files above the memory threshold or already disk-indexed always use the tree view; turning off **Limit IDE for complex files** lets you use the IDE manually for complex files within the threshold.

The IDE edits source text directly, including renaming keys and adding or deleting fields. Changes stay in a working copy until **File → Save** (Ctrl/⌘+S) writes them back or **File → Save As** (Ctrl/⌘+Shift+S) exports a copy. Syntax errors may exist temporarily in the draft and survive a file switch; fix them before switching to the tree view or saving. Both views share undo and redo history with no step limit for ordinary files; above the large-file threshold, history is capped at 50 steps and can shrink to 10 based on snapshot size.

Choose **Edit → Format document** or press Ctrl+Alt+L / ⌘+⌥+L to format with two-space indentation; JSONL becomes one record per line regardless of the tree's first-record option. Formatting validates the whole document, reports errors or comment lines, and can be undone. Folding, bracket coloring by nesting depth, and structure guides help while reading; folding affects display only, and **Settings → Appearance and view → Keep IDE fold arrows visible** controls whether fold icons are always shown. Ctrl/⌘ with `+` / `-` changes the IDE font size, Ctrl/⌘+0 resets it, and Ctrl/⌘+scroll also zooms. Zoom affects display only.

## Keyboard shortcuts

Common actions adapt the [IDEA Windows keymap](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) and [macOS keymap](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html); more shortcuts and context menu items can be customized in **Settings → Keyboard and menus**. Ctrl or ⌘ is shown according to your system.

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Open file / New blank document | Ctrl+O / Ctrl+N | ⌘+O / ⌘+N |
| Save / Save As | Ctrl+S / Ctrl+Shift+S | ⌘+S / ⌘+Shift+S |
| Undo / Redo | Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) | ⌘+Z / ⌘+Shift+Z |
| Find / Next / previous match | Ctrl+F, F3 / Shift+F3 | ⌘+F, ⌘+G / ⌘+Shift+G |
| Format IDE document | Ctrl+Alt+L | ⌘+⌥+L |
| Switch tree / IDE view | Ctrl+Alt+V or Ctrl+Shift+F6 | ⌘+⌥+V |
| Switch tree edit mode | Ctrl+Alt+E or Ctrl+Shift+E | ⌘+⌥+E |
| Expand all / Collapse all | Ctrl+Shift+Numpad + / − | ⌘+Shift+Numpad + / − |
| Settings / About | Ctrl+Alt+S / F1 | ⌘+, / F1 |
| Close current file | Ctrl+F4 | ⌘+W |

Expand and collapse act on the tree view only and still respect paging and display-node limits. Regular inputs keep their own text undo and cursor movement; document shortcuts do not fire while a dialog is open or an input method is composing text.

## Editing nodes

Select a tree node card and press Ctrl/⌘+C to copy its content, same as right-click *Copy node content*: objects and arrays become formatted JSON, strings become unquoted text. Right-click *Copy path* copies the node's full JSON path, for example `$.records[0].metadata`. Inputs, the IDE, and existing text selections keep normal copy behavior.

Click a node's arrow to expand one level. Double-click a vertical branch line to jump to its parent; **Settings → Tree reading** changes that action or turns it off. Clicking the zoom percentage in the lower-right corner returns to 100% around the current canvas center.

Right-click **Temporarily hide node** to hide a node and its descendants in the current file's tree view and search; hold Ctrl while opening the context menu to ignore array indexes and hide all matching nodes. Restore paths from **Manage hidden rules** on the blank-canvas context menu; temporary rules clear when you close the file. From **More → Template editor**, check fields to show across files and array items; **Apply template** saves the rule and **Exit template editor** discards changes. Template mode supports Ctrl/⌘+F advanced search, and the eye icon hides or shows all matches.

Right-click *Edit node…* to change strings, numbers, booleans, `null`, objects, or arrays; strings are plain text while other types require valid JSON. Enable **Edit → Edit mode** to edit by clicking a card; **Edit → Undo changes** uses the shared undo history. With *Vim-style editing shortcuts* enabled, press `i` on the blank canvas to edit and Esc to leave. New documents support structural edits directly on the canvas; disk-indexed large files and virtual JSON nodes expanded from strings stay read-only.

Changes stay in a working copy. On desktop, Ctrl/⌘+S or **File → Save** writes back to the original file; if it changed on disk, saving stops and offers to reopen or Save As. You can still undo after saving. Closing an unsaved file or quitting prompts for confirmation; the browser edition downloads an edited copy. Tree-edited JSONL exports only valid records, dropping comments, blank lines, and skipped bad lines; if lines were skipped on load, a direct save prompts you to use Save As instead. If an open desktop file is deleted, a copy still in memory becomes unsaved and can be saved to a new location; indexed or unloaded files show **File missing**.

## Export data models

Open **More → Export data classes…** with a JSON file that meets the design-mode size limit. Choose a language (Java POJO, Record, or Lombok; TypeScript types or Zod schemas; Python Pydantic or dataclasses; Kotlin, C#, Go, Rust) and root type name, then preview, copy, or save the generated code. Options include enum and date candidate detection. Inference uses the full document; the preview may show only the beginning of long output, while copy and export use the full code.

## Search

A quick search box sits on the toolbar. Press Ctrl+F or choose **View → Find…** to open the advanced popover: drag its left handle to move it, click the pin to keep it in place, and the position and pinned state are remembered. `Aa` toggles case sensitivity, `ab` toggles whole words, and `.*` toggles regex. Enter / Shift+Enter, the arrow keys, or F3 / Shift+F3 cycle results; Esc or the × closes the popover and keeps results. Regex supports groups, character classes, repetition, anchors, and Unicode properties; lookaround and backreferences are not supported, and errors appear below the search bar.

First click a node in the tree, then enable `≡` to search only that node and its descendants; switching files or clearing the search exits the scope. Hidden fields stay excluded, and at most 1,000 matches are listed.

A plain search for a numeric literal such as `1e21` also matches JSON numbers with the same value, even when the stored text is written differently. Regex searches and string content still match by text.

## Large files and known limits

Open **View → Settings… → Performance and memory → Large-file threshold** (default 64 MB). The desktop app indexes larger files on disk and can reuse a saved index after restart. See the [large-file guide](docs/guides/large-files.md) for threshold options, index reuse, and memory settings.

- **Paged expansion.** Choose 1–1,000 items per page (default 100) for indexed branches and in-memory branches with more than 3,000 children. Other in-memory branches open in one page. Bulk expansion pauses at around 5,000 displayed nodes.
- **Lazy loading.** Under **Performance and memory**, choose **Lazy loading** to start with one page of a large file. Use **Index navigation** to continue scanning, revisit pages, or build a full index. Search covers only the current page in lazy mode.
- **Disk index cleanup.** Under **Performance and memory**, set **Index idle days**, **Index disk budget (MiB)**, or both to remove unused disk indexes automatically; both are off by default. Indexes for files in the file bar and indexes in use are kept.
- **Viewport-aware rendering:** large in-memory trees defer layout and painting for off-screen nodes; indexed trees replace distant leaf cards with same-size placeholders and restore them as you pan back or select a search result.
- The indexed page cache has a fixed budget and prioritizes displayed pages; changing the query or closing the document cancels background search.
- Long fields show a preview; a single full-text read or copy is capped at 8 MiB (search is not subject to this limit).
- Indexed mode supports at most 128 levels of JSON nesting and field names up to 64 KiB.
- The browser edition opens only files within the threshold and loads the whole file into memory.

For installation or usage questions that need a private reply, contact [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org). This address is for JSON Atlas user support. Unsolicited promotions, automated bulk mail, spam, and messages unrelated to user support will receive no reply. For security reports, see the [security policy](SECURITY.md).

## Star History

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Development and license

Run `npm ci` then `npm run dev` for browser development. For desktop development, install the prerequisites in the [contribution guide](CONTRIBUTING.md) and run `npm run desktop:dev`. See [Releases](https://github.com/The-cute-cat/json-atlas/releases) for published builds and the [changelog](CHANGELOG.md) for the full history. JSON Atlas is licensed under [Apache-2.0](LICENSE). Copyright © 2026 The_cute_cat and contributors.
