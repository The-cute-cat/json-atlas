# Reading large files in JSON Atlas

Use the Windows desktop edition for large JSON, JSONL, NDJSON, or JSON Lines files. Open a local copy if the source is on a network share.

See [Windows performance measurements](../performance.md) for first opens, cached previews, paging and search on 1, 5 and 10 GB files.

## Choose a file size threshold

Open **View → Settings…**, then choose **Performance and memory → Large-file threshold**. The default is 64 MB. You can choose 32, 64, 128, or 256 MB. The app measures these values in binary units, so 1 MB in the setting equals 1,048,576 bytes. A change applies the next time you open a file.

| File size | Desktop | Browser |
| --- | --- | --- |
| At or below the threshold | Parses the file in memory | Parses the file in memory |
| Above the threshold | Builds a disk index and opens a read-only tree | Asks you to use the desktop app |

Lower the threshold if parsing in memory makes your device sluggish. Indexed files open in tree view and can be browsed and searched in pages.

## Open and reopen an indexed file

The first open scans the file and creates an index in the app's local cache. Wait for both scanning and finalization to finish before browsing. The status changes as the app prepares the index for reading.

Under **Performance and memory → Large-file index rebuild**, **Smart rebuild** can reuse a saved index across restarts and verify it against the file in the background. The app rebuilds when the file size changes, the saved hash is missing, or verification finds a mismatch. Select **Always rebuild** to scan the source each time you open it.

## Read only the pages you need

In **Performance and memory → Large-file reading mode**, select **Lazy loading** before opening a large file on the desktop. **Full index** remains the default. Choose **Items per page** from 1 to 1,000 (default 100). Changing this setting regroups indexed items without rebuilding the index.

Lazy loading starts with one page of array elements, object fields, or JSON Lines records. Scanning can pause inside a nested JSON array. A plus sign after a count means the total is still unknown. Each JSON Lines record is read as a unit, so a single very large record can still take time. Use the corresponding file extension for JSON Lines. Use full indexing for a scalar JSON root.

Open **Index navigation** at the top right of the canvas to see the scanned byte count and indexed pages. Enter an indexed page number to revisit it. Jumping beyond the indexed pages requires confirmation. You can cancel and keep completed pages. If scanning pauses inside a nested branch, the panel shows the path to that branch.

Search covers the current page, including the current pages of its child branches. Unread content has not been validated. Choose **Build full index** to switch this file to full search. This can scan the file from the beginning.

With **Smart rebuild** and **Keep lazy indexes** enabled, the app saves partial indexes and checks the previously scanned bytes on reopen. Changed files start over. Cache cleanup rules apply to both partial and full indexes.

## Manage disk indexes

In **Performance and memory**, set **Index idle days**, **Index disk budget (MiB)**, or both. Each defaults to 0 (off). The desktop app checks after startup, after you change the limits or close tabs, and hourly while running. When a disk budget is set, it also checks after building an index.

Cleanup removes expired indexes first, then the least recently used indexes until the cache fits the budget. Files in the file bar (including unloaded tabs) and indexes in use stay protected, so the cache may exceed the budget. Opening a file whose index was removed rebuilds it from the original document.

## Browse and search

- Expand a branch and use its paging controls to reach later entries.
- Search by key or value. Searching a numeric literal such as `1e21` also matches JSON numbers with the same value, even when stored with different text. Select a node and enable the scope button to limit the search to that branch. The result list shows up to 1,000 matches.
- Long fields start with a preview. A single full-text read or copy has an 8 MiB limit.
- Indexed JSON supports up to 128 levels of nesting and keys up to 64 KiB. Indexed files are read-only.

## Keep expanded trees responsive

- **Expand in pages.** Set **Items per page** (1–1,000, default 100) under **Performance and memory** to change the page size for indexed branches and in-memory branches with more than 3,000 children. Other in-memory branches open in a single page. Use the controls at the end of a branch to replace its current page with another. Collapsing a branch releases its child nodes and cancels pending page requests.
- **Draw near the viewport.** In memory mode, supported browsers can skip painting entire top-level branches outside the viewport while preserving their actual dimensions. In indexed mode, supported WebViews use a buffer around the viewport. Distant leaf cards can be replaced by same-size placeholders, and their page data can become eligible for cache eviction. Panning back or selecting a search match restores the card on demand.
- **Limit bulk expansion.** **Expand all** or **Expand current page** walks the current pages of branches. Bulk expansion stops at about 5,000 mounted nodes. The last loaded page can take the count past this threshold. Choose **Trim distant nodes** to release distant unread nodes while preserving the reading area and its parent paths. Use the placeholder's restore button or search to reopen trimmed content.

In-memory mode still keeps the parsed document in memory. The 32 MiB indexed page-cache budget measures estimated retained page data. Overall memory use also includes the interface and other loaded files.

## Manage memory with multiple files open

**Settings → Performance and memory** shows loaded files and the estimated size of cached index pages. The page estimate covers the front-end page cache. An indexed file can appear here before opening a branch fills that cache.

Use **Release background files** to unload inactive files. You can also set an idle timeout or a simultaneous file limit. Tabs stay available and reload when selected. The active file and files with edits or undo history stay loaded, so the limit can be temporarily exceeded.

When **Files and recovery → Reopen files on restart** is enabled, **Low-memory mode** initially loads only the last active file. Open other restored tabs by selecting them.
