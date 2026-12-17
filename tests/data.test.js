import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocument, parseJsonl, searchData, walkData, PAGE_SIZE, encodeDataPath, normalizeDataPath } from '../src/data.js';
import { pageRange } from '../src/paging.js';

test('JSON handles BOM, primitive roots, and a mislabeled JSONL file', () => {
  assert.deepEqual(parseDocument('\uFEFF{"中文":1}', 'data.json').parsed, { 中文: 1 });
  assert.equal(parseDocument('null', 'data.json').parsed, null);
  assert.equal(parseDocument('false', 'data.json').parsed, false);
  const result = parseDocument('{"a":1}\n{"a":2}', 'data.json');
  assert.equal(result.kind, 'jsonl');
  assert.deepEqual(result.records, [{ a: 1 }, { a: 2 }]);
  assert.match(parseDocument('invalid', 'data.json').error, /JSON/);
});

test('JSONL preserves error line numbers and strict-mode comment evidence', () => {
  const result = parseJsonl('\uFEFF{"a":1}\r\n\n# comment\n// comment\ninvalid\n{"a":2}\n');
  assert.deepEqual(result.records, [{ a: 1 }, { a: 2 }]);
  assert.equal(result.totalLines, 7);
  assert.deepEqual(result.bad.map(b => b.line), [3, 4, 5]);
  assert.deepEqual(result.bad.map(b => !!b.comment), [true, true, false]);
  assert.equal(parseDocument('', 'empty.jsonl').records.length, 0);
  assert(parseDocument('', 'empty.jsonl').error);
});

test('JSON does not silently import individual valid lines from mixed content', () => {
  for (const text of ['# Markdown heading\n42', 'name\n42\n43', '---\ntrue', 'ok\n{"a":1}']) {
    const json = parseDocument(text, 'renamed.JSON');
    assert.equal(json.kind, 'json');
    assert.match(json.error, /JSONL/);
    const jsonl = parseDocument(text, 'records.jsonl');
    assert.equal(jsonl.error, null);
    assert.equal(jsonl.bad.length, 1);
  }
});

test('file worker rejects disguised binary files and malformed UTF-8', async () => {
  let response;
  globalThis.self = { postMessage: value => { response = value; } };
  try {
    await import('../src/parser.worker.js');
    const load = async content => {
      const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : Uint8Array.from(content);
      await self.onmessage({ data: {
        language:'en', name:'renamed.jsonl', size:bytes.length, bytes:bytes.buffer
      } });
      return response;
    };
    assert.match((await load('%PDF-1.7\n42')).error, /binary/);
    assert.match((await load([0xff, 0xd8, 0xff])).error, /binary/);
    assert.match((await load([0, 0, 0, 24, 102, 116, 121, 112])).error, /binary/);
    assert.match((await load([0xff, 0xfe, 0x31, 0])).error, /UTF-16/);
    assert.match((await load([34, 0xff, 34])).error, /not valid UTF-8/);
    assert.deepEqual((await load('\uFEFF{"value":"\\u0000"}\n42')).result.records, [{value:'\0'}, 42]);
  } finally {
    delete globalThis.self;
  }
});

test('TXT uses the whole JSON document before falling back to JSONL', () => {
  for (const text of ['{"a":1}', '[1,2]', 'false', '{\n"a":1\n}']) {
    const result = parseDocument(text, 'data.txt');
    assert.equal(result.kind, 'json');
    assert.deepEqual(result.parsed, JSON.parse(text));
  }
  assert.equal(parseDocument('{"a":1}\n{"a":2}', 'data.txt').kind, 'jsonl');
  assert.equal(parseDocument('{"a":1}', 'data.jsonl').kind, 'jsonl');
});

test('paths preserve numeric object keys and bracket text while normalizing array indices', async () => {
  const keys = ['0', '1', '01', 'a[12]', 'quote"[12]', 'slash\\"[42]'];
  for (const key of keys) {
    const path = encodeDataPath([7, key]);
    assert.equal(path, `$[7][${JSON.stringify(key)}]`);
    assert.equal(normalizeDataPath(path), `$[0][${JSON.stringify(key)}]`);
  }
  const value = { '0': 'keep', '1': 'secret', 'a[12]': 'keep', 'a[0]': 'secret' };
  const hidden = new Set(['$["1"]', '$["a[0]"]']);
  assert.deepEqual((await searchData(value, 'keep', { hidden })).hits, [['0'], ['a[12]']]);
  assert.deepEqual((await searchData(value, 'secret', { hidden })).hits, []);
});

test('large JSONL scans without a split-line array and preserves last record', () => {
  const text = Array.from({ length: 100000 }, (_, id) => JSON.stringify({ id, text: '中文示例' })).join('\n');
  const result = parseDocument(text, 'large.ndjson');
  assert.equal(result.records.length, 100000);
  assert.equal(result.records.at(-1).id, 99999);
  assert.equal(result.bad.length, 0);
});

test('search reaches unloaded pages, respects hidden fields and index base', async () => {
  const value = Array.from({ length: 10000 }, (_, i) => ({ content: `value-${i}`, secret: 'hidden' }));
  const result = await searchData(value, 'value-9999');
  assert.deepEqual(result.hits, [[9999, 'content']]);
  const hidden = await searchData(value, 'hidden', { hidden: new Set(['$[0].secret']) });
  assert.deepEqual(hidden.hits, []);
  const labels = [...walkData(['x'], 'root', 1)];
  assert.equal(labels[1].text, '1 x');
});

test('literal search matches equivalent numbers without normalizing strings or regex', async () => {
  const value = JSON.parse('{"big":1e21,"string":"1e+21","uint64":18446744073709551615}');
  const decimal = '1000000000000000000000';
  assert.deepEqual((await searchData(value, decimal)).hits, [['big']]);
  assert.deepEqual((await searchData(value, decimal, { wholeWord: true })).hits, [['big']]);
  assert.deepEqual((await searchData(value, decimal, { regex: true })).hits, []);
  assert.deepEqual((await searchData(value, '1e+21')).hits, [['big'], ['string']]);
  assert.deepEqual((await searchData(value, '18446744073709551615')).hits, [['uint64']]);
  assert.equal(String(value.uint64), '18446744073709552000');
});

test('search yields, cancels obsolete work and caps broad queries', async () => {
  let cancelled = false, yielded = false;
  const value = Array.from({ length: 10000 }, (_, i) => ({ id: i }));
  const result = await searchData(value, 'does not exist', {
    cancelled: () => cancelled,
    yieldTask: async () => { yielded = true; cancelled = true; }
  });
  assert(yielded);
  assert.equal(result, null);
  const capped = await searchData(value, 'id');
  assert.equal(capped.hits.length, 1000);
  assert(capped.truncated);
});

test('iterative search handles deeply nested data without a recursive stack overflow', async () => {
  let value = 'needle';
  for (let i = 0; i < 1500; i++) value = { child: value };
  const result = await searchData(value, 'needle');
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].length, 1500);
});

test('paging handles boundaries, last page, empty arrays and out-of-range indices', () => {
  assert.equal(PAGE_SIZE, 100);
  assert.deepEqual(pageRange(10001, 9999), { start: 9900, end: 10000 });
  assert.deepEqual(pageRange(10001, 10000), { start: 10000, end: 10001 });
  assert.deepEqual(pageRange(0), { start: 0, end: 0 });
  assert.deepEqual(pageRange(7, 500), { start: 0, end: 7 });
});
