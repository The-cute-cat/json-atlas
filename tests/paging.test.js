import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { MemoryDataSource } from '../src/data-source.js';
import { MAX_RENDERED_CHILDREN, PAGE_SIZE } from '../src/data.js';
import { IndexedDataSource } from '../src/large-files.js';
import { msg, setLanguage, t } from '../src/i18n.js';
import { PageCache } from '../src/page-cache.js';

test.before(() => setLanguage('zh-CN'));

class Element {
  children = [];
  attributes = {};
  get previousElementSibling() {
    const siblings = this.parentElement?.children;
    return siblings?.[siblings.indexOf(this) - 1] ?? null;
  }
  get nextElementSibling() {
    const siblings = this.parentElement?.children;
    return siblings?.[siblings.indexOf(this) + 1] ?? null;
  }
  appendChild(child) { this.children.push(child); child.parentElement = this; return child; }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  insertBefore(child, reference) { this.children.splice(this.children.indexOf(reference), 0, child); child.parentElement = this; }
  remove() { const parent = this.parentElement; parent.children.splice(parent.children.indexOf(this), 1); this.parentElement = null; }
  setAttribute(key, value) { this.attributes[key] = value; }
}
const sourceText = readFileSync(new URL('../src/paging.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export function', 'function');
const { pagedChildren, discardPagedTree } = runInNewContext(sourceText + '\n;({pagedChildren, discardPagedTree})', {
  msg, t, MAX_RENDERED_CHILDREN, PAGE_SIZE, AbortController, setTimeout, document: { createElement: () => new Element() }
});
const settle = () => new Promise(resolve => setImmediate(resolve));
const event = { stopPropagation() {} };

test('returning to a mounted page clears a failed navigation diagnostic', async () => {
  const memory = Object.assign(new MemoryDataSource(Array.from({length:201}, (_, i) => i)), {paged:true});
  let fail = false;
  const {node, container, items} = mount({paged:true, getChildren: (...args) => fail ? Promise.reject(new Error('read failed')) : memory.getChildren(...args)});
  await node._ensureChildren();
  const first = items()[0];
  fail = true;
  assert.equal(await node._ensureChildren(undefined, 100), false);
  assert.equal(node._pageError, 'read failed');
  fail = false;
  assert.equal(await node._ensureChildren(undefined, 0), true);
  assert.equal(node._pageError, null);
  assert.equal(items()[0], first);
  assert.equal(container.children.at(-1).children[1].textContent, '1–100 / 201');
});
function mount(source, firstArrayOnly = false, callbacks = {}) {
  const node = new Element(), container = new Element();
  node.appendChild(container);
  pagedChildren(node, container, source, [], item => Object.assign(new Element(), { item }), callbacks.changed ?? (() => {}), firstArrayOnly, callbacks);
  return { node, container, items: () => container.children.filter(child => child.item).map(child => child.item) };
}

test('mount callbacks see new page items even when the view update is deferred', async () => {
  const source = Object.assign(new MemoryDataSource(Array.from({length: 101}, (_, i) => i)), {paged: true});
  let changed = 0;
  const pages = [];
  const {node, container} = mount(source, false, {
    onMount(children) {
      assert(children.every(child => child.parentElement === container));
      pages.push(Array.from(children, child => child.item.value));
    },
    changed: () => { changed++; }
  });
  await node._ensureChildren(undefined, 0, true);
  await node._ensureChildren(undefined, 0, true);
  assert.equal(changed, 0);
  assert.deepEqual(pages, [Array.from({length: 100}, (_, i) => i)]);
  await node._ensureChildren(undefined, 100);
  assert.equal(changed, 1);
  assert.deepEqual(pages[1], [100]);
});

test('object and array navigation loads pages by offset, including the final page', async () => {
  for (const value of [Array.from({ length: 201 }, (_, i) => i), Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`key${i}`, i]))]) {
    const { node, container, items } = mount(Object.assign(new MemoryDataSource(value), {paged:true}));
    assert(await node._ensureChildren());
    assert.equal(items().length, 100);
    container.children.at(-1).children[2].onclick(event);
    await settle();
    assert.equal(items()[0].value, 100);
    container.children.at(-1).children[2].onclick(event);
    await settle();
    assert.equal(items().length, 1);
    assert.equal(items()[0].value, 200);
    container.children.at(-1).children[0].onclick(event);
    await settle();
    assert.equal(items()[0].value, 100);
  }
});

test('template editor requests only the first array element', async () => {
  const { node, container, items } = mount(new MemoryDataSource([{}, {}, {}]), true);
  await node._ensureChildren();
  assert.equal(items().length, 1);
  assert.equal(items()[0].key, 0);
  assert.equal(container.children.length, 1);
});

test('memory documents expose all ordinary children without page navigation', async () => {
  const { node, container, items } = mount(new MemoryDataSource(Array.from({length:301},(_,i)=>i)));
  await node._ensureChildren(); assert.equal(items().length, 301);
  assert.equal(container.children.some(n => n.className === 'page-navigation'), false);
});

test('wide branches load at most 3000 children per batch and can jump to later items', async () => {
  const { node, container, items } = mount(new MemoryDataSource(Array.from({length:7005},(_,i)=>i)));
  await node._ensureChildren();
  assert.equal(items().length, 3000);
  const next = container.children.at(-1).children[2];
  assert.equal(next.textContent, '加载更多');
  await next.onclick(event);
  assert.equal(items().length, 3000);
  assert.equal(items()[0].key, 3000);
  await node._ensureChildren(7004);
  assert.equal(items()[0].key, 6000);
  assert.equal(items().at(-1).key, 7004);
  assert.equal(container.children.at(-1).children[2].disabled, true);
  await container.children.at(-1).children[0].onclick(event);
  assert.equal(items()[0].key, 3000);
});

test('trimmed wide roots preserve nearby nodes and restore removed ranges with bounded paging', async () => {
  const { node, container, items } = mount(new MemoryDataSource(Array.from({ length: 5005 }, (_, i) => i)));
  await node._ensureChildren();
  const first = container.children[0];
  let disposed = 0;
  for (const child of container.children.slice(1900, 3000)) child._disposeBudget = () => disposed++;
  let yielded = 0;
  await node._trimChildren(new Set(container.children.slice(1900, 3000)), async () => {
    assert.equal(container.children[0], first);
    yielded++;
  });
  assert(yielded > 0);
  assert.equal(items().length, 1900); assert.equal(container.children[0], first); assert.equal(disposed, 1100);
  const hint = container.children.find(child => child.className === 'trimmed-range');
  hint.children[1].onclick(event); await settle();
  assert.equal(items().length, 100); assert.equal(items()[0].key, 1900);
  assert.equal(container.children.at(-1).className, 'page-navigation');
  await node._ensureChildren(5004);
  assert.equal(items().at(-1).key, 5004); assert.equal(items().length, 5);
});

test('trimmed object keys on the same original page are recreated rather than skipped', async () => {
  const { node, container, items } = mount(new MemoryDataSource(Object.fromEntries(Array.from({ length: 205 }, (_, i) => [`key.${i}`, i]))));
  await node._ensureChildren();
  await node._trimChildren(new Set(container.children.slice(50)));
  await node._ensureChildren('key.75');
  assert.equal(items().length, 100); assert(items().some(item => item.key === 'key.75'));
});

test('resuming an interrupted trim counts a continuous range once and restores its first page', async () => {
  const {node, container, items} = mount(new MemoryDataSource(Array.from({length:420}, (_, i) => i)));
  await node._ensureChildren();
  const original = [...container.children];
  const hints = () => container.children.filter(child => child.className === 'trimmed-range');
  let current = true;
  await node._trimChildren(new Set(original.slice(200, 239)), async () => { current = false; }, () => current);
  assert.equal(hints()[0].children[0].textContent, '已精简 32 项远处内容');
  await node._trimChildren(new Set([...original.slice(232, 239), ...original.slice(240, 244)]));
  assert.equal(hints().length, 2);
  await node._trimChildren(new Set([original[199], original[239]]));
  assert.equal(hints().length, 1);
  assert.equal(hints()[0].children[0].textContent, '已精简 45 项远处内容');
  hints()[0].children[1].onclick(event);
  await settle();
  assert.equal(items()[0].key, 100);
});

test('late responses cannot repopulate a collapsed branch, even if the source ignores abort', async () => {
  let resolve;
  const { node, container } = mount({ getChildren: () => new Promise(r => { resolve = r; }) });
  const pending = node._ensureChildren();
  await settle();
  node._discardChildren();
  resolve({ start: 0, end: 1, total: 1, items: [{ key: 0 }] });
  assert.equal(await pending, false);
  assert.equal(container.children.length, 0);
  assert.equal(node.attributes['aria-busy'], 'false');
});

test('only the newest requested page is committed when results arrive out of order', async () => {
  const requests = [];
  const { node, items } = mount({ getChildren: (_path, options) => new Promise(resolve => requests.push({ options, resolve })) });
  const old = node._ensureChildren(0);
  await settle();
  const latest = node._ensureChildren(100);
  await settle();
  requests[1].resolve({ start: 100, end: 101, total: 201, items: [{ key: 100 }] });
  assert(await latest);
  requests[0].resolve({ start: 0, end: 1, total: 201, items: [{ key: 0 }] });
  assert.equal(await old, false);
  assert.equal(items()[0].key, 100);
});

test('discarding a tree cancels requests in descendant branches', async () => {
  let resolve;
  const parent = new Element();
  const { node, container } = mount({ getChildren: () => new Promise(r => { resolve = r; }) });
  parent.appendChild(node);
  const pending = node._ensureChildren();
  await settle();
  discardPagedTree(parent);
  resolve({ start: 0, end: 1, total: 1, items: [{ key: 0 }] });
  assert.equal(await pending, false);
  assert.equal(container.children.filter(child => child.item).length, 0);
  assert.equal(node.attributes['aria-busy'], 'false');
});

test('failed loads can be retried and do not leave a branch permanently busy', async () => {
  let fail = true;
  const memory = new MemoryDataSource([42]);
  const { node, container, items } = mount({ getChildren: (...args) => fail ? Promise.reject(new Error('test read error')) : memory.getChildren(...args) });
  assert.equal(await node._ensureChildren(), false);
  assert.equal(node.attributes['aria-busy'], 'false');
  assert.match(container.children[0].textContent, /test read error/);
  fail = false;
  container.children[0].children[0].onclick(event);
  await settle();
  assert.equal(items()[0].value, 42);
  assert.equal(node._pageError, null);
});

test('mounted pages retain cache leases and release them on page change and subtree discard', async () => {
  const memory = new MemoryDataSource(Array.from({ length: 205 }, (_, i) => i));
  const cache = new PageCache({ maxEntries: 2 });
  const source = new IndexedDataSource(async (op, id, args) => {
    if (op === 'page') return memory.getChildren(args.path, args);
  }, 'paging', { root: memory.getRoot() }, true, { cache });
  const { node, container, items } = mount(source);
  await node._ensureChildren(); await settle(); assert.equal(cache.stats.pinned, 1);
  node._setPageRetained(false); assert.equal(cache.stats.pinned, 0);
  node._setPageRetained(true); assert.equal(cache.stats.pinned, 1);
  container.children.at(-1).children[2].onclick(event); await settle();
  assert.equal(items()[0].value, 100); assert.equal(cache.stats.pinned, 1);
  discardPagedTree(node); assert.equal(cache.stats.pinned, 0);
  node._discardChildren(); assert.equal(cache.stats.pinned, 0);
  source.dispose(); assert.equal(cache.stats.bytes, 0);
});
