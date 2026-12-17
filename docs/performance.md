# JSON Atlas performance on 1, 5 and 10 GB files

**English** · [简体中文](performance.zh-CN.md) · [Download for Windows](https://github.com/The-cute-cat/json-atlas/releases)

How quickly can you inspect a **10 GB JSONL log with one million records**? In our Windows desktop test, JSON Atlas launched, built the index and displayed the root in **5.36 seconds**. Expanding the root showed the first 100 records in another **75 ms**. On the first reopen with a saved index, the file was ready to browse **1.09 seconds** after launch.

Your files stay on your computer. The desktop app keeps an index on disk and reads branches as you expand them. We tested six files dominated by long text fields. Short records with many fields or deeply nested structures can behave quite differently.

## First open and cached preview

![First-open times for JSONL and JSON at three sizes. Values are listed below.](../assets/first-open.svg)

| File | Records | First open | Cached preview | Search ready on reopen |
| --- | ---: | ---: | ---: | ---: |
| 1 GB JSONL | 100,000 | 1.38 s | 0.84 s | 1.48 s |
| 1 GB JSON | 100,000 | 1.54 s | 0.87 s | 1.50 s |
| 5 GB JSONL | 500,000 | 3.25 s | 0.84–0.94 s | 3.94–4.21 s |
| 5 GB JSON | 500,000 | 3.44 s | 0.87–1.99 s | 3.93–5.17 s |
| 10 GB JSONL | 1,000,000 | 5.36 s | 0.92–1.09 s | 7.19–7.50 s |
| 10 GB JSON | 1,000,000 | 6.03 s | 0.89–0.95 s | 7.00–7.41 s |

All three times start at app launch. Ranges show both reopens for the 5 and 10 GB files. **First open** includes startup, scanning, indexing and displaying the root. **Cached preview** is the time to start browsing an unchanged file after restarting the app. Search and copy become available when background verification finishes. For example, the 10 GB JSON array could be browsed at 0.89 seconds and searched at 7.41 seconds on the first reopen. Both times are measured from the same launch.

**Startup baseline.** Across five launches without a file, the median time to the landing page plus two animation frames was **0.865 s** (range 0.761–1.596 s). Startup and file work can overlap, so subtracting this baseline would not isolate indexing time.

Under **View → Settings → Performance and memory**, choose **Smart rebuild** and enable previews during verification. Changes to the source can trigger a rebuild.

## From the first record to the millionth

| File | Expand first 100 | Read last 100 | Disk index |
| --- | ---: | ---: | ---: |
| 1 GB JSONL | 30 ms | 2.5 ms | 0.4 MB |
| 1 GB JSON | 30 ms | 1.5 ms | 17.2 MB |
| 5 GB JSONL | 32 ms | 3.2 ms | 4 MB |
| 5 GB JSON | 30 ms | 1.8 ms | 172 MB |
| 10 GB JSONL | 75 ms | 2.9 ms | 8 MB |
| 10 GB JSON | 31 ms | 2.1 ms | 344 MB |

- **Expand first 100** measures the first open from clicking the root toggle until 100 child nodes are mounted and the next animation frame arrives. The records are collapsed, ready to inspect individually.
- **Read last 100** measures a direct request for the final page of summaries. It includes communication between the desktop front end and Rust, bypasses the front-end page cache and excludes painting. Each value is the median of five requests.
- **Disk index** includes the index data and supporting tables. JSONL can use line offsets, while JSON tracks individual nodes. The line index for this **10 GB JSONL file took 8 MB**, or **0.08%** of the source size.

During the first open and first page expansion, the highest sampled private commit for the app and its WebView2 processes was **347 MiB for 10 GB JSONL** and **325 MiB for 10 GB JSON**. Expanding many branches, opening several files or viewing long values can increase memory use.

### Paging and inspecting the millionth record

In each of two runs on the 10 GB JSONL file, we jumped to 30 nonadjacent pages of 100 records each, revisited them in the same order, then clicked **Load more** 30 times. Each measurement checks the first record index and includes two animation frames after the new page is mounted.

| Operation (60 each) | Median | P95 | Slowest page | Longest frame interval |
| --- | ---: | ---: | ---: | ---: |
| First visit to a page | 33.3 ms | 33.5 ms | 34.9 ms | 16.8 ms |
| Revisit the same pages | 33.3 ms | 33.6 ms | 33.9 ms | 16.8 ms |
| Click through consecutive pages | 50.0 ms | 50.2 ms | 50.9 ms | 17.0 ms |

Jumps call the tree paging logic directly. Clicking also triggers UI navigation. Revisits allow front-end cache reuse and still check the source file. First visits refer to pages not yet requested in this run. OS caching can still apply. Two animation frames alone take about 33 ms here, limiting what these numbers tell us about cache lookup costs.

With the last page already visible, expanding the **millionth record** to show its six fields took **50.8 and 51.4 ms**. Across 20 expansions of the last record on each of the final ten pages in two runs, the median was 51.4 ms and P95 was 53.5 ms.

## A common field and a single match at the end

We pressed Enter in the quick search box after verification, with the first page open. Timing ends two animation frames after the result count appears and the first matching node is highlighted.

| File | Frequent key `service` | Unique value `endmarkz` |
| --- | ---: | ---: |
| 1 GB JSONL | 185 ms | 12.35 s |
| 1 GB JSON | 187 ms | 15.81 s |
| 5 GB JSONL | 184–195 ms | 61.34 s |
| 5 GB JSON | 189–197 ms | 76.78 s |
| 10 GB JSONL | 177–203 ms | 116.87 s |
| 10 GB JSON | 203–221 ms | 175.29 s |

Every record has a `service` key. JSON Atlas lists the first 1,000 hits, highlights `$[0].service` and can stop scanning once it detects another hit. Only the last record has `endmarkz` in its `tag` field, so this search traverses the entire document. In both 10 GB files the only match was `$[999999].tag`.

If you already know which branch to inspect, select it and restrict the search to that node in the Find panel. You can cancel a search in progress.

### Search options and cancellation

We searched for a missing value in the 10 GB JSONL file. We pressed Esc about one second into each of the first two searches and 58 seconds into the third, then immediately sent drag input. All three queries cleared. **Esc to canvas movement plus two animation frames took 41.0–49.1 ms**. The search requests settled in 31.2–43.3 ms. This test measures responsiveness after cancellation only.

### Search options and result limits on 1 GB JSONL

Each row is one desktop data-source call, including interprocess communication but excluding input debounce, UI navigation and rendering. The default test query was `service` with a 1,000-result limit.

| Query | Results | Elapsed |
| --- | ---: | ---: |
| Plain text | 1,000 | 137.9 ms |
| Case-sensitive | 1,000 | 134.5 ms |
| Whole word | 1,000 | 151.1 ms |
| Regex `^serv[i]ce\x20` (trailing space) | 1,000 | 113.6 ms |
| Data-source limit of 1 | 1 | 3.5 ms |
| Scope restricted to the first record | 1 | 10.6 ms |
| No match for `absentmarker` | 0 | 11,203.1 ms |

The frequent key reaches the result limit near the beginning of each file. Across ten UI runs on the six samples, `service` took 177–221 ms including matching, returning paths, locating and highlighting the first result, and waiting for frames. Sparse matches and more complex expressions may require considerably more work.

## Panning a tree with 5,000 nodes

In a separate test with a 684,521-byte JSON file, we brought the 101st array item into view, clicked **Expand all** and waited for the in-memory tree to reach 5,000 displayed nodes. We then performed ten drags in two runs, letting the canvas settle before each drag.

The **95th percentile frame interval was 16.8–16.9 ms** per drag. Across all ten drags, the longest interval was 33.4 ms. This measures canvas responsiveness in memory mode. Large indexed files use paged browsing.

### Zooming and stress-testing indexed trees

With only the first 100 records of the 10 GB JSONL file expanded at the root, we tested wheel input and dragging at 45% (the minimum), 100% and 198% zoom. Two device pixel ratios, three zoom levels and two actions gave 12 runs of 32 movement or wheel events each. Every run had a **P95 frame interval of about 16.8 ms**. The longest intervals were 33.8 ms at a device pixel ratio of 1.5 and 17.0 ms at a forced ratio of 2. The viewports differed at about 960 × 466 and 720 × 287 CSS pixels, so the comparison cannot isolate pixel density.

### How long does bulk expansion of 4,999 indexed nodes take?

A separate 70,683,193-byte nested JSON stress file had 18 paginated branches. Timing began with the root collapsed and ended with 4,999 nodes mounted and all 823 page calls settled. These historical measurements use different development builds on the same stress file.

| Build | Expansion | P99 frame interval | Longest interval | Peak private commit |
| --- | ---: | ---: | ---: | ---: |
| Initial build, one run | 156.39 s | Unrecorded | 3,651 ms | 926 MiB |
| Batched offscreen card removal, one run | 79.32 s | Unrecorded | 150 ms | 825 MiB |
| Later incremental registration build, range of three runs | 85.5–165.8 s | 133–317 ms | 167–400 ms | 759–988 MiB |

Rendering thousands of nodes at once is expensive and varied considerably between runs. For a single field, opening just the relevant branch avoids much of that UI work.

## How do wait times and memory scale?

Across a tenfold increase in file size, sampled peak private commit for the process tree was **313–347 MiB** during the first open and expansion of one page. With this record structure and one page open, memory did not grow in proportion to file size.

| File | Wait after preview (s) | Effective verification (GB/s) | Full search (MB/s) | Index / source | First open peak (MiB) | Reopen and search peak (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 GB JSONL | 0.646 | 1.55 | 81.0 | 0.04% | 339 | 337 |
| 1 GB JSON | 0.631 | 1.58 | 63.2 | 1.72% | 313 | 337 |
| 5 GB JSONL | 3.006–3.368 | 1.48–1.66 | 81.5 | 0.08% | 313 | 350 |
| 5 GB JSON | 3.061–3.186 | 1.57–1.63 | 65.1 | 3.44% | 313 | 337 |
| 10 GB JSONL | 6.270–6.414 | 1.56–1.59 | 85.6 | 0.08% | 347 | 360 |
| 10 GB JSON | 6.045–6.520 | 1.53–1.65 | 57.0 | 3.44% | 325 | 336 |

- **Wait after preview** is the interval from visible root to search availability within the same launch. Dividing source size by this interval estimates verification throughput including scheduling and UI overhead. On the first 10 GB JSONL reopen, 7.499 − 1.085 = 6.414 seconds, about 1.56 GB/s.
- **Full search** divides source size by end-to-end unique-value query time. For 10 GB JSONL, 10,000 MB ÷ 116.874 seconds ≈ 85.6 MB/s. This includes parsing, matching and navigation, so it cannot measure disk bandwidth.
- **Index / source** uses unrounded byte counts for the index and its supporting tables. The memory columns cover separate launches, one run per cell. The reopen peak spans verification, paging and both searches. It does not isolate search memory.

### Memory over time, two open files and rebuilding the index

In these additional 10 GB JSONL tests the sampler waited 50 ms between process-tree readings. Summed working sets can count shared pages more than once. The active WebView2 page’s used JS heap overlaps with the other columns. All memory values are in MiB.

| Checkpoint | Private commit | Summed working sets | JS heap |
| --- | ---: | ---: | ---: |
| About 1.8 s after the landing page appeared (median of 5) | 266.6 | 489.6 | 2.1 |
| Root displayed using a saved index | 280.2 | 496.2 | 2.0 |
| Verification complete | 295.7 | 523.7 | 2.1 |
| Individual peaks during the 58 s no-match search interval | 329.8 | 566.4 | Unmeasured |
| 15 s after cancelling and closing the file | 310.2 | 564.8 | 2.4 |
| After 90 page changes in separate paging runs (two-run range) | 393.8–395.8 | 623.1–631.6 | 3.2 |

After ten additional record expansions in the second paging run, the app estimated 112 cached pages at 4.19 MiB against a 32 MiB budget. With the 1 GB and 10 GB JSONL files both open and verified, process-tree private commit was about 284 MiB. Across 12 alternating tab switches with both trees collapsed, a click to the correct root plus two frames took a median of 17.75 ms and a maximum of 33.0 ms.

In a separate test, appending a newline to the 10 GB JSONL file triggered a rebuild. The root appeared 4.745 s after launch. We detected the new index manifest at 11.193 s. The 6.448 s interval includes background hashing and publishing the manifest. While loading, a Settings button click to the open panel plus two frames took 74.5 ms. These are single observations.

By manifest detection the desktop host process had consumed about 10.53 CPU seconds and Windows process I/O counters recorded 8.62 MB written. The host used about 56.5 CPU seconds during the 58 s search interval. These counters exclude WebView2 processes. Process writes include other I/O and cannot establish physical SSD writes.

## Test conditions

- Windows 11 build 26200, Intel Core Ultra 7 155H, 31.5 GiB of OS-visible RAM. We automated the desktop interface through WebView2 using a separate Release build from the JSON Atlas development tree carrying version 0.6.0-beta.2.
- 1 GB = 10⁹ bytes, 1 MB = 10⁶ bytes, 1 MiB = 2²⁰ bytes. Each object occupies 9,999 bytes plus a separator. Each JSON array is one byte larger than its JSONL counterpart. Most bytes are repeated ASCII text.
- The main tables use one initial open per file. We reopened each 1 GB file once and each larger file twice, running the end-of-file query on the second reopen for the larger files. The frequent-key column covers all reopens. Last-page times come from the first reopen. The OS file cache was left intact. Even a first index build may use cached data. Cold-disk performance was not tested. Timings exclude file generation. We checked the root dimensions and record count, then waited two animation frames. Hashing for future reuse can continue after the first display.
- For the main tables, we sampled process-tree private bytes every 250 ms. Sampling can miss brief peaks. Private commit, resident physical memory and disk cache usage are different measures.
- Additional tests use the same release-mode desktop build unless marked historical. Percentiles for page and frame timings use nearest rank. Frame intervals come from `requestAnimationFrame`. Desktop tests used a device pixel ratio of 1.5 unless otherwise noted.
- Windows desktop uses a read-only disk index above 64 MiB by default. Browser and editor extensions have separate limits. The largest sample here was 10 GB. Hardware, disk caching, structure and search terms all affect performance.

## Measurements by launch

The 16 independent launches include six first opens and ten cached reopens. All times are in milliseconds (ms). A dash indicates a measurement omitted from that run.

### Source and index sizes

| File | Source bytes | Index bytes |
| --- | ---: | ---: |
| 1 GB JSONL | 1000000000 | 400000 |
| 1 GB JSON | 1000000001 | 17200048 |
| 5 GB JSONL | 5000000000 | 4000000 |
| 5 GB JSON | 5000000001 | 172000072 |
| 10 GB JSONL | 10000000000 | 8000000 |
| 10 GB JSON | 10000000001 | 344000072 |

### Startup, expansion and memory

Root visibility and search readiness are both timed from launch. First-page expansion starts at the root click. Peak private commit covers the entire run.

| File | Launch | Root visible | Expand first page | Search ready | Peak private commit (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 GB JSONL | First | 1377 | 30 | — | 339 |
| 1 GB JSONL | Reopen 1 | 838 | 134 | 1484 | 337 |
| 1 GB JSON | First | 1538 | 30 | — | 313 |
| 1 GB JSON | Reopen 1 | 868 | 147 | 1499 | 337 |
| 5 GB JSONL | First | 3247 | 32 | — | 313 |
| 5 GB JSONL | Reopen 1 | 838 | 127 | 4206 | 323 |
| 5 GB JSONL | Reopen 2 | 936 | 154 | 3942 | 350 |
| 5 GB JSON | First | 3441 | 30 | — | 313 |
| 5 GB JSON | Reopen 1 | 869 | 147 | 3930 | 322 |
| 5 GB JSON | Reopen 2 | 1985 | 163 | 5171 | 337 |
| 10 GB JSONL | First | 5364 | 75 | — | 347 |
| 10 GB JSONL | Reopen 1 | 1085 | 126 | 7499 | 319 |
| 10 GB JSONL | Reopen 2 | 921 | 151 | 7191 | 360 |
| 10 GB JSON | First | 6031 | 31 | — | 325 |
| 10 GB JSON | Reopen 1 | 885 | 146 | 7405 | 311 |
| 10 GB JSON | Reopen 2 | 954 | 29 | 6999 | 336 |

### Last-page reads and search

Each reopen includes five consecutive reads of the last page. Search times cover the frequent key `service` and the unique value `endmarkz` in the final record.

| File | Launch | Last page reads (5 in order) | `service` | `endmarkz` |
| --- | ---: | ---: | ---: | ---: |
| 1 GB JSONL | Reopen 1 | 2.6, 2.1, 2.5, 2.7, 2.1 | 185 | 12345 |
| 1 GB JSON | Reopen 1 | 3.1, 1.8, 1.3, 1.5, 1.4 | 187 | 15813 |
| 5 GB JSONL | Reopen 1 | 4.2, 2.4, 2.3, 8, 3.2 | 195 | — |
| 5 GB JSONL | Reopen 2 | 2.8, 1.9, 2.3, 2, 1.8 | 184 | 61344 |
| 5 GB JSON | Reopen 1 | 1.8, 5.7, 2.6, 1.6, 1.6 | 189 | — |
| 5 GB JSON | Reopen 2 | 3.5, 2, 1.8, 2.1, 2.6 | 197 | 76777 |
| 10 GB JSONL | Reopen 1 | 3.3, 2.5, 2.3, 2.9, 3.2 | 203 | — |
| 10 GB JSONL | Reopen 2 | 2.2, 2, 1.7, 4.8, 2.1 | 177 | 116874 |
| 10 GB JSON | Reopen 1 | 2.6, 2.1, 1.8, 1.8, 2.7 | 221 | — |
| 10 GB JSON | Reopen 2 | 6.2, 2.1, 1.9, 1.6, 1.6 | 203 | 175290 |

## Generate the same test files

Save the code as `sample.mjs` and run `node sample.mjs 1 jsonl` with Node.js. Choose `1`, `5` or `10` for the size and `json` or `jsonl` for the format. Each run creates one file. Allow disk space for both the source and its index.

```js
import { openSync, closeSync, writeSync } from 'node:fs';

const [size, format] = process.argv.slice(2);
if (!['1', '5', '10'].includes(size) || !['json', 'jsonl'].includes(format)) {
  throw new Error('node sample.mjs <1|5|10> <json|jsonl>');
}
const rows = Number(size) * 100_000;
const array = format === 'json';
const file = openSync(`events-${size}gb.${format}`, 'wx');
const item = { id: '0000000', service: 'checkout', region: 'eu',
  ok: true, tag: 'ordinary', body: '' };
item.body = 'request processed '.repeat(600).slice(0, 9999 - JSON.stringify(item).length);
try {
  let block = array ? '[' : '';
  for (let i = 0; i < rows; i++) {
    item.id = String(i).padStart(7, '0');
    if (i === rows - 1) item.tag = 'endmarkz';
    block += JSON.stringify(item) + (array ? (i === rows - 1 ? ']' : ',') : '\n');
    if ((i + 1) % 500 === 0) {
      if (writeSync(file, block) !== block.length) throw new Error('Incomplete write');
      block = '';
    }
  }
} finally {
  closeSync(file);
}
```

[Project overview](../README.md) · [Large-file guide](guides/large-files.md) · [Download the desktop app](https://github.com/The-cute-cat/json-atlas/releases)
