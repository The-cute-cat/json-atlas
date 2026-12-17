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

## Panning a tree with 5,000 nodes

In a separate test with a 684,521-byte JSON file, we brought the 101st array item into view, clicked **Expand all** and waited for the in-memory tree to reach 5,000 displayed nodes. We then performed ten drags in two runs, letting the canvas settle before each drag.

The **95th percentile frame interval was 16.8–16.9 ms** per drag. Across all ten drags, the longest interval was 33.4 ms. This measures canvas responsiveness in memory mode. Large indexed files use paged browsing.

## Test conditions

- Windows 11 build 26200, Intel Core Ultra 7 155H, 31.5 GiB of OS-visible RAM. We automated the desktop interface through WebView2 using a separate Release build from the JSON Atlas development tree carrying version 0.6.0-beta.2.
- 1 GB = 10⁹ bytes, 1 MB = 10⁶ bytes, 1 MiB = 2²⁰ bytes. Each object occupies 9,999 bytes plus a separator. Each JSON array is one byte larger than its JSONL counterpart. Most bytes are repeated ASCII text.
- One initial open per file. We reopened each 1 GB file once and each larger file twice, running the end-of-file query on the second reopen for the larger files. The frequent-key column covers all reopens. Last-page times come from the first reopen. The OS file cache was left intact. Timings exclude file generation. We checked the root dimensions and record count, then waited two animation frames. Hashing for future reuse can continue after the first display.
- We sampled process-tree private bytes every 250 ms. Sampling can miss brief peaks. Private commit, resident physical memory and disk cache usage are different measures.
- Windows desktop uses a read-only disk index above 64 MiB by default. Browser and editor extensions have separate limits. The largest sample here was 10 GB. Hardware, disk caching, structure and search terms all affect performance.

<details>
<summary>Generate the same test files</summary>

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

</details>

[Project overview](../README.md) · [Large-file guide](guides/large-files.md) · [Download the desktop app](https://github.com/The-cute-cat/json-atlas/releases)
