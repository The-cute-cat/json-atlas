import { getLanguage, msg, normalizeLanguage, saveLanguage, setLanguage, t } from '../src/i18n.js';
import { valueAt, replaceValue, editObjectTopic, parseEdit, serializeDocument } from '../src/editing.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
import { MAX_FILE_BYTES, MAX_RENDERED_CHILDREN, PAGE_SIZE, searchData, parseDocument, encodeDataPath, normalizeDataPath, isHiddenDataPath } from '../src/data.js';
import { MemoryDataSource } from '../src/data-source.js';
import { sharedPageCache } from '../src/page-cache.js';
import { normalizeThreshold, needsIndex, IndexedDataSource, IndexTimeEstimate } from '../src/large-files.js';
import { ViewportWindow } from '../src/viewport-window.js';
import { NodeBudget, nodeDistance } from '../src/node-budget.js';
import { compileSearch } from '../src/search-pattern.js';
import { ideModel, renderIde, normalizeViewMode, parseIdeText, formatIdeText, ideTextLines, ideProjection, ideRawOffset, ideProjectedEdit } from '../src/ide-view.js';
import { normalizeTheme, watchTheme } from '../src/theme.js';
import { installTooltips } from '../src/tooltips.js';
import { isMacPlatform, shortcutLabel, shortcutAction, shortcutAlternativeLabel } from '../src/shortcuts.js';
import { generateModel } from '../src/model-export.js';
import { highlightModelCode } from '../src/model-highlight.js';

test.before(() => setLanguage('zh-CN'));

// A small DOM harness for reader state transitions; this does not test layout/WebView2.
class Element {
  children = [];
  dataset = {};
  className = '';
  value = '';
  listeners = new Map();
  style = { setProperty(name, value) { this[name] = value; } };
  classList = {
    contains: name => this.className.split(' ').includes(name),
    add: (...names) => { this.className = [...new Set([...this.className.split(' '), ...names])].join(' '); },
    remove: (...names) => { this.className = this.className.split(' ').filter(n => !names.includes(n)).join(' '); },
    toggle: (name, force) => {
      const on = force ?? !this.classList.contains(name);
      if (on) this.classList.add(name); else this.classList.remove(name);
      return on;
    }
  };
  get firstElementChild() { return this.children[0] || null; }
  get previousElementSibling() {
    const siblings = this.parentElement?.children;
    return siblings?.[siblings.indexOf(this) - 1] || null;
  }
  get nextElementSibling() {
    const siblings = this.parentElement?.children;
    return siblings?.[siblings.indexOf(this) + 1] || null;
  }
  set innerHTML(value) { this.replaceChildren(); this.textContent = value; }
  appendChild(child) { if(child.parentElement) child.remove(); this.children.push(child); child.parentElement = this; return child; }
  insertBefore(child, reference) {
    if(!reference) return this.appendChild(child);
    if(child.parentElement) child.remove();
    this.children.splice(this.children.indexOf(reference), 0, child);
    child.parentElement = this;
    return child;
  }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  replaceChildren(...children) { this.children.forEach(child => { child.parentElement = null; }); this.children = []; this.append(...children); }
  contains(node) {
    for(let current = node; current; current = current.parentElement){
      if(current === this) return true;
    }
    return false;
  }
  addEventListener(name, handler, capture = false) {
    const previous = this.listeners.get(name);
    if (!previous) {
      this.listeners.set(name, handler);
      return;
    }
    // Keep both tree click handlers and run the capture handler first.
    const [first, second] = capture ? [handler, previous] : [previous, handler];
    this.listeners.set(name, event => {
      first(event);
      return second(event);
    });
  }
  setAttribute() {}
  getAttribute() { return null; }
  removeAttribute() {}
  close() { this.open = false; }
  showModal() { this.open = true; }
  remove() { if(this.parentElement) this.parentElement.children = this.parentElement.children.filter(child=>child!==this); this.parentElement=null; }
  focus() {}
  select() {}
  click() { if(!this.disabled) this.listeners.get('click')?.({target:this}); }
  setSelectionRange(start,end,direction){ Object.assign(this,{selectionStart:start,selectionEnd:end,selectionDirection:direction}); }
  setPointerCapture() {}
  getBoundingClientRect() { return { width: 610, height: 102, bottom: 54 }; }
  querySelectorAll(selector) {
    const result = [];
    const groups = selector.split(',').map(s => s.trim().split('.').filter(Boolean));
    const matches = el => groups.some(names => names.every(name => el.classList.contains(name)));
    const pending = [...this.children].reverse();
    while (pending.length) {
      const child = pending.pop();
      if (matches(child)) result.push(child);
      pending.push(...child.children.toReversed());
    }
    return result;
  }
}

const source = readFileSync(new URL('../src/reader.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '')
  .replaceAll('import.meta.url', '"file:///reader.js"');
const pagingSource = readFileSync(new URL('../src/paging.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export function', 'function');

function reader(storage = new Map(), native = {}) {
  const elements = new Map();
  const frames = [];
  const keyListeners = new Map();
  let toolbarBottom = 54;
  const document = {
    body: Object.assign(new Element(), {matches:() => false}),
    documentElement: new Element(),
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, new Element());
        if(id === 'findPanel') elements.get(id).hidden = true;
      }
      return elements.get(id);
    },
    createElement: () => new Element(),
    createTextNode: text => Object.assign(new Element(), {textContent:text}),
    addEventListener(name, listener) { keyListeners.set(name, listener); },
    querySelector: () => ({ getBoundingClientRect: () => ({ bottom: toolbarBottom }) })
  };
  const context = {
    getLanguage, msg, normalizeLanguage, saveLanguage: value => saveLanguage(value, context.localStorage), t, initializeLanguage() {},
    document, TextEncoder, window: { innerWidth: 1440, innerHeight: 900, addEventListener() {} }, navigator: { platform: 'Win32' },
    localStorage: {
      get length() { return storage.size; },
      key: index => [...storage.keys()][index] ?? null,
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    requestAnimationFrame: callback => frames.push(callback),
    setTimeout: (callback, delay) => [0, 80].includes(delay) ? setTimeout(callback, delay) : 1, clearTimeout() {},
    desktop: false, connectDesktop: async () => {}, updateWindowTitle() {}, updateWindowTheme() {},
    readResourceUsage: async () => ({}),
    MAX_FILE_BYTES, searchData, parseDocument, MemoryDataSource, sharedPageCache, normalizeThreshold, needsIndex, IndexTimeEstimate, AbortController, ViewportWindow, NodeBudget, nodeDistance,
    pagingPageSize:PAGE_SIZE, pagingMaxChildren:MAX_RENDERED_CHILDREN,
    valueAt, replaceValue, editObjectTopic, parseEdit, serializeDocument, ideModel, renderIde, normalizeViewMode, parseIdeText, formatIdeText, ideTextLines, ideProjection, ideRawOffset, ideProjectedEdit, normalizeTheme, watchTheme,
    encodePath: encodeDataPath, normalizePath: normalizeDataPath, isHiddenDataPath, compileSearch,
    console, performance, Blob, File, manifest, isMacPlatform, shortcutLabel, shortcutAction, shortcutAlternativeLabel, installTooltips, generateModel, highlightModelCode, ...native
  };
  const paging = `const {pagedChildren, discardPagedTree} = ((PAGE_SIZE, MAX_RENDERED_CHILDREN) => {
    ${pagingSource}
    return {pagedChildren, discardPagedTree};
  })(pagingPageSize, pagingMaxChildren);\n`;
  const api = runInNewContext(paging + source + `
    ;({ buildDoc, resolveDoc, activateDoc, collectSession, saveSession, expandByPaths, expandLevels, expandOne, positionFindPanel,
      beginNodeEdit, applyNodeEdit, applyIdeChange, toggleIdeFold, handleIdeInput, formatIde, openEditor, relabelArrayIndexes, searchTree, nodeContentText, closeDoc, loadFile, openPaths, showNodeLimit, collapseAll, updateVirtualization, saveCurrentDocument,
      openPastedText, selectCopyNode, releaseIdleDocuments, checkOpenFilePaths, searchEditorKeys, expandAll, syncCanvasLocation,
      allDocs: () => docs,
      add: doc => docs.push(doc), configure: value => Object.assign(settings, value),
      setTemplate: value => { template = value; }, template: () => template,
      state: () => ({ activeDocId, currentRootLabel, doc: activeDoc(), view: { ...mainView.state } }) });`, context);
  return { api, document, elements, storage, keyListeners, window: context.window, setToolbarBottom: value => {toolbarBottom=value;}, flush: async () => { while (frames.length) await frames.shift()(); } };
}

test('embedded previews apply live IDE preferences and delegate opening settings', async () => {
  const messages = [];
  const windowListeners = new Map();
  const {api, document, elements} = reader(new Map(), {
    window:{innerWidth:1440, innerHeight:900, addEventListener:(type, handler) => windowListeners.set(type, handler),
      jsonAtlasPreviewHost:{theme:'dark',postMessage:message => messages.push(message)}}
  });
  assert.equal(messages[0].type, 'ready');
  const receive = windowListeners.get('message');
  assert.equal(document.documentElement.dataset.theme, 'dark');
  await receive({data:{type:'theme',value:'light'}});
  assert.equal(document.documentElement.dataset.theme, 'light');
  await receive({data:{type:'settings',value:'{"theme":"dark"}'}});
  await receive({data:{type:'theme',value:'light'}});
  assert.equal(document.documentElement.dataset.theme, 'dark');
  await receive({data:{type:'settings',value:'{"theme":"system"}'}});
  assert.equal(document.documentElement.dataset.theme, 'light');
  await windowListeners.get('message')({data:{type:'settings',value:'{"indexBase":1,"strictJsonl":true}'}});
  const doc = api.buildDoc('{"value":42}\ninvalid\n', 'sample.jsonl', 21);
  api.add(doc);
  api.activateDoc(doc.id);
  assert.ok(api.resolveDoc(doc).error);
  assert.equal(elements.has('ctxCanvasSettings'), false);
  assert.equal(elements.has('ctxCanvasFind'), false);
  elements.get('settingsBtn').click();
  assert.equal(messages.at(-1).type, 'openSettings');
  assert.equal(elements.get('settingsMask').classList.contains('open'), false);
  await windowListeners.get('message')({data:{type:'settings',value:'{"strictJsonl":false}'}});
  assert.equal(api.resolveDoc(doc).error, undefined);
});

test('IntelliJ advanced search docks above the canvas and opens and closes with its usual shortcuts', () => {
  const storage = new Map();
  const {api, elements, keyListeners} = reader(storage, {
    window:{innerWidth:800, innerHeight:600, addEventListener(){}, jsonAtlasPreviewHost:{theme:'dark',postMessage(){}}}
  });
  const doc = api.buildDoc('{"name":"Atlas"}', 'sample.json', 16);
  api.add(doc); api.activateDoc(doc.id);
  const panel = elements.get('findPanel');
  assert.equal(elements.get('viewer').firstElementChild, panel);
  assert.equal(elements.get('closeFindBtn').parentElement, panel);
  assert.equal(elements.get('findDragHandle').hidden, true);
  assert.equal(elements.get('pinFindBtn').hidden, true);
  assert.equal(panel.hidden, true);
  assert.equal(elements.get('searchInput').placeholder, '搜索');
  assert.equal(elements.get('searchCount').textContent, '0 个结果');

  keyListeners.get('keydown')({key:'f',code:'KeyF',ctrlKey:true,preventDefault(){}});
  assert.equal(panel.hidden, false);
  assert.equal(panel.style.left, undefined);
  panel.listeners.get('keydown')({key:'Escape',preventDefault(){},stopPropagation(){}});
  assert.equal(panel.hidden, true);
  assert.equal(storage.has('json-atlas_find-window_v2'), false);
});

test('desktop settings export uses the save dialog and handles cancellation and errors', async () => {
  const calls = [];
  let destination = null;
  const {api,elements} = reader(new Map(), {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    saveDocumentCopy:async (name,text,originalPath,protectedPaths) => {
      calls.push({name, payload:JSON.parse(text), originalPath, protectedPaths:[...protectedPaths]});
      if(destination instanceof Error) throw destination;
      return destination;
    }
  });
  const doc = api.buildDoc('{"example":1}','example.json',13);
  doc.path = 'D:/example.json';
  api.add(doc);
  api.configure({nodeSelectionStyle:true});
  api.setTemplate({paths:['$.example']});
  const button = elements.get('exportSettingsBtn');
  const exportSettings = button.listeners.get('click');
  const toast = elements.get('toast');
  const pending = exportSettings();
  assert.equal(button.disabled,true);
  await exportSettings();
  await pending;
  assert.equal(button.disabled,false);
  assert.equal(calls.length,1);
  const [{name,payload,originalPath,protectedPaths}] = calls;
  assert.equal(name,'json-atlas-settings.json');
  assert.equal(originalPath,null);
  assert.deepEqual(protectedPaths,['D:/example.json']);
  assert.equal(payload.app,'json-atlas');
  assert.equal(payload.appName,'JSON Atlas');
  assert.equal(payload.appVersion,manifest.version);
  assert.equal(payload.version,1);
  assert.equal(payload.settings.nodeSelectionStyle,true);
  assert.deepEqual(payload.template,{paths:['$.example']});
  assert.equal(toast.classList.contains('show'),false);
  destination = 'D:/backups/settings.json';
  await exportSettings();
  assert.equal(toast.textContent,'设置已导出');
  destination = new Error('磁盘写入失败');
  await exportSettings();
  assert.match(toast.textContent,/导出设置失败.*磁盘写入失败/);
  assert.equal(button.disabled,false);
});

test('design drafts recover without session restore and are cleared on save or discard', async () => {
  const storage = new Map();
  const saved = [];
  const native = {desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    saveDocumentCopy:async (name, text) => { saved.push([name, JSON.parse(text)]); return 'C:/untitled.json'; }};
  const first = reader(storage, native);
  first.elements.get('newDocBtn').click();
  await first.flush();
  first.elements.get('tree').firstElementChild._card.children.find(child => child.className === 'topic-add').click();
  await first.flush();
  assert.equal([...storage.keys()].some(key => key.includes('lastfile')),false);

  const reopened = reader(storage, native);
  await reopened.flush();
  assert.equal(reopened.api.state().doc.dirty,true);
  assert.equal(reopened.api.state().doc.temporary,true);
  assert.deepEqual(JSON.parse(reopened.api.state().doc.text),{'子主题':{}});
  await reopened.api.saveCurrentDocument();
  assert.deepEqual(saved[0][1],{'子主题':{}});
  assert.equal(reader(storage, native).api.allDocs().length,0);

  reopened.elements.get('newAnotherBtn').click();
  await reopened.flush();
  const id = reopened.api.state().doc.id;
  reopened.api.closeDoc(id);
  reopened.elements.get('discardEditCancel').click();
  await Promise.resolve();
  assert.equal(reader(storage, native).api.allDocs().length,1);
  reopened.api.closeDoc(id);
  reopened.elements.get('discardEditConfirm').click();
  await Promise.resolve();
  assert.equal(reader(storage, native).api.allDocs().length,0);
});

test('blank documents offer topic actions in the tree and save as ordinary JSON', async () => {
  const saves = [];
  const {api,elements,keyListeners,flush} = reader(new Map(), {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    saveDocumentCopy:async(name,text) => { saves.push([name,JSON.parse(text),Buffer.byteLength(text)]); return 'C:\\plan.json'; }
  });
  api.configure({viewMode:'ide'});
  elements.get('newDocBtn').click();
  await flush();
  assert.equal(elements.get('ideView').hidden,true);
  assert.equal(elements.get('designDock').hidden,true);
  assert.equal(elements.get('designRename').disabled,true);
  assert.equal(api.state().doc.dirty,true);
  const settingsToggle = elements.get('optTopicDock');
  const setDock = checked => settingsToggle.listeners.get('change')({target:{checked}});
  setDock(true);
  assert.equal(elements.get('designDock').hidden,false);
  setDock(false);
  assert.equal(elements.get('designDock').hidden,true);

  const tree = elements.get('tree');
  const rootCard = () => tree.firstElementChild._card;
  const badge = card => card.querySelectorAll('.badge')[0].textContent;
  assert.equal(tree.firstElementChild._keyEl.textContent,'root');
  assert.equal(badge(rootCard()),'Object · 0');
  const plus = card => card.children.find(child => child.className === 'topic-add');
  plus(rootCard()).click();
  await flush();
  assert.equal(Object.hasOwn(api.state().doc.parsed,'子主题'),true);
  assert.equal(badge(rootCard()),'Object · 1');
  assert.equal(badge(tree.querySelectorAll('.node-card').find(card => card !== rootCard())),'未指定类型');
  const editedBytes = Buffer.byteLength(api.state().doc.text);
  assert.ok(editedBytes > api.state().doc.text.length);
  assert.ok(elements.get('fileSub').textContent.startsWith(`${editedBytes} B ·`));
  assert.equal(plus(rootCard()),undefined);
  api.selectCopyNode(tree.firstElementChild);
  plus(rootCard()).click();
  await flush();
  assert.equal(Object.hasOwn(api.state().doc.parsed,'子主题 2'),true);
  elements.get('undoEditBtn').click();
  await flush();
  elements.get('undoEditBtn').click();
  await flush();

  assert.ok(elements.get('fileSub').textContent.startsWith('3 B ·'));

  const submit = name => {
    elements.get('designTopicName').value = name;
    elements.get('designTopicForm').listeners.get('submit')({preventDefault(){}});
  };
  const keydown = key => keyListeners.get('keydown')({key,target:elements.get('viewport'),preventDefault(){}});
  const openRootMenu = () => tree.listeners.get('contextmenu')({
    target:{closest:() => ({closest:() => tree.firstElementChild})},
    preventDefault(){}, stopPropagation(){}, clientX:100, clientY:100
  });
  openRootMenu();
  assert.equal(elements.get('topicMenu').hidden,false);
  assert.equal(elements.get('ctxTopicSibling').disabled,true);
  elements.get('ctxTopicChild').click(); submit('计划');
  await flush();
  assert.equal(elements.get('designRename').disabled,false);
  keydown('Tab'); submit('调研');
  await flush();
  keydown('Enter'); submit('调研');
  assert.match(elements.get('designTopicError').textContent,/同级主题/);
  submit('开发');
  await flush();
  keydown('F2'); submit('__proto__');
  await flush();
  keydown('Delete');
  await flush();
  elements.get('designUndo').click();
  await flush();
  await api.saveCurrentDocument();
  assert.equal(saves[0][0],'未命名-1.json');
  assert.deepEqual(saves[0][1],{计划:{调研:{},['__proto__']:{}}});
  assert.equal(api.state().doc.path,'C:\\plan.json');
  assert.equal(api.state().doc.dirty,false);
  assert.ok(elements.get('fileSub').textContent.startsWith(`${saves[0][2]} B ·`));
  const opened = api.buildDoc('{}','opened.json',2);
  api.add(opened); api.activateDoc(opened.id);
  openRootMenu();
  assert.equal(elements.get('topicMenu').hidden,true);
  assert.equal(plus(rootCard()),undefined);
});

test('IDE folding retains source for save, formatting and search and guards hidden deletions', async () => {
  const writes = [];
  const {api,elements} = reader(new Map(),{desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{}, saveNativeDocument:async(...args)=>writes.push(args)}); api.configure({viewMode:'ide'});
  const raw = '{\n  "a": {\n    "secret": 1\n  },\n  "b": 2\n}';
  const doc = api.buildDoc(raw,'fold.json',raw.length); doc.path='C:\\fold.json'; api.add(doc); api.activateDoc(doc.id);
  const input = elements.get('ideInput');
  api.toggleIdeFold(1); assert.equal(input.value.includes('secret'),false);
  assert.equal(doc.text,raw); assert.equal(doc.dirty,undefined);
  api.handleIdeInput(''); assert.equal(doc.text,raw); assert.equal(input.value,raw);
  api.toggleIdeFold(1); api.handleIdeInput(input.value.replace('"b": 2','"b": 3'));
  assert.equal(doc.parsed.a.secret,1); assert.equal(doc.parsed.b,3);
  api.toggleIdeFold(1); await api.saveCurrentDocument(); assert.match(writes[0][1],/secret/); assert.equal(doc.ideFolds.size,1);
  api.toggleIdeFold(1); api.formatIde(); assert.equal(doc.parsed.a.secret,1); assert.match(input.value,/secret/);
  api.toggleIdeFold(1); await api.searchTree('secret');
  assert.equal(doc.ideFolds.size,0); assert.match(input.value,/secret/);
});

test('theme preference persists and is shown when settings reopen', () => {
  const {elements,storage,keyListeners} = reader();
  const selector = elements.get('optTheme'); selector.value = 'dark';
  selector.listeners.get('change')({target:selector});
  const reopened = reader(storage);
  reopened.keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  assert.equal(reopened.elements.get('optTheme').value,'dark');
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  assert.equal(selector.value,'dark');
});

test('only double-clicking a branch line jumps to its parent and optionally collapses the subtree', async () => {
  const {api, elements, storage, window, flush} = reader();
  window.matchMedia = query => ({matches:query === '(prefers-reduced-motion: reduce)'});
  const doc = api.buildDoc('{"parent":{"child":1},"sibling":2}', 'tree.json', 40);
  api.add(doc);
  api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree');
  const root = tree.firstElementChild;
  const children = node => node.children.find(child => child.classList.contains('children')).children;
  await api.expandOne(root);
  const [parent] = children(root);
  await api.expandOne(parent);
  const [child] = children(parent);
  for(const node of [parent, root]){
    node.isConnected = true;
    node.firstElementChild.getBoundingClientRect = () => ({left:0, top:0, width:160, height:36});
  }
  elements.get('viewport').getBoundingClientRect = () => ({left:0, top:0, width:800, height:600});
  const highlighted = () => tree.querySelectorAll('.branch-parent-arrival');
  const line = child.children.find(el => el.classList.contains('branch-line-target'));
  const outerLine = parent.children.find(el => el.classList.contains('branch-line-target'));
  const nestedGroup = child.parentElement;
  tree.listeners.get('pointerover')({type:'pointerover', target:line});
  assert(nestedGroup.classList.contains('branch-line-hover'));
  assert.equal(parent.parentElement.classList.contains('branch-line-hover'), false);
  tree.listeners.get('pointerout')({type:'pointerout', target:line, relatedTarget:outerLine});
  assert.equal(nestedGroup.classList.contains('branch-line-hover'), false);
  const clickLine = () => tree.listeners.get('click')({target:line});
  const doubleClickLine = (target = line) => tree.listeners.get('dblclick')({target});
  const select = elements.get('optBranchLineAction');
  const choose = value => {
    elements.get('settingsBtn').click();
    select.value = value;
    select.listeners.get('change')();
    elements.get('settingsClose').click();
  };

  elements.get('settingsBtn').click();
  assert.equal(select.value, 'jump');
  assert.equal(tree.classList.contains('branch-lines-interactive'), true);
  elements.get('settingsClose').click();

  choose('off');
  assert.equal(tree.classList.contains('branch-lines-interactive'), false);
  const reopened = reader(storage);
  assert.equal(reopened.elements.get('tree').classList.contains('branch-lines-interactive'), false);
  doubleClickLine();
  assert.equal(parent.classList.contains('selected-node'), false);
  assert.deepEqual(highlighted(), []);

  choose('jump');
  clickLine();
  assert.equal(parent.classList.contains('selected-node'), false);
  assert.deepEqual(highlighted(), []);
  doubleClickLine();
  assert.equal(tree.classList.contains('branch-lines-interactive'), true);
  assert.equal(parent.classList.contains('selected-node'), true);
  assert.equal(parent.classList.contains('open'), true);
  assert.match(elements.get('pathText').textContent, /\$\.parent$/);
  assert.deepEqual(highlighted(), []);
  await flush();
  assert.deepEqual(highlighted(), [parent._card]);

  doubleClickLine(outerLine);
  assert.equal(root.classList.contains('selected-node'), true);
  await flush();
  assert.deepEqual(highlighted(), [root._card]);

  choose('collapse');
  clickLine();
  assert.equal(parent.classList.contains('open'), true);
  doubleClickLine();
  assert.equal(parent.classList.contains('open'), false);
  assert.equal(children(parent).length, 0);
  assert.equal(root.classList.contains('open'), true);
  await flush();
  assert.deepEqual(highlighted(), [parent._card]);
  tree.listeners.get('animationend')({animationName:'branch-parent-arrival', target:parent._card});
  assert.deepEqual(highlighted(), []);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).branchLineAction, 'collapse');
});

test('language changes prompt for a desktop restart and respect unsaved edits', async () => {
  let restarts = 0;
  const {api, elements, storage} = reader(new Map(), {
    desktop:true, guardEditedClose:async()=>{}, updateDocumentMenu(){},
    restartApplication:async()=>{ restarts++; }
  });
  const change = value => elements.get('optLanguage').listeners.get('change')({target:{value}});
  const dialog = elements.get('languageRestartDialog');
  change('en');
  assert.equal(dialog.open, true);
  assert.equal(storage.get('json-atlas_language_v1'), 'en');
  assert.equal(elements.get('languageRestartNow').textContent, '立即重启');
  elements.get('languageRestartLater').click();
  assert.equal(dialog.open, false);
  assert.equal(restarts, 0);

  const doc = api.buildDoc('{"test":1}', 'edited.json', 10);
  api.add(doc);
  doc.dirty = true;
  const askSave = elements.get('optAskSaveOnClose');
  askSave.checked = true;
  askSave.listeners.get('change')();
  change('zh-CN');
  assert.equal(dialog.open, false);
  change('en');
  const restart = elements.get('languageRestartNow').listeners.get('click');
  const cancelled = restart();
  assert.equal(elements.get('discardEditDialog').open, true);
  elements.get('discardEditCancel').click();
  await cancelled;
  assert.equal(restarts, 0);

  change('en');
  const confirmed = restart();
  elements.get('discardEditConfirm').click();
  await confirmed;
  assert.equal(restarts, 1);
});

test('closing the desktop app caches and restores unsaved ordinary and invalid IDE drafts by default', async () => {
  const storage = new Map();
  let prepareClose;
  const writes = [];
  const native = {
    desktop:true, updateDocumentMenu(){},
    guardEditedClose:async (_hasChanges, prepare) => { prepareClose = prepare; },
    saveNativeDocument:async (...args) => writes.push(args)
  };
  const old = '{"value":1}';
  const first = reader(storage, native);
  first.api.configure({viewMode:'ide'});
  const valid = first.api.buildDoc(old, 'valid.json', old.length);
  const invalid = first.api.buildDoc(old, 'invalid.json', old.length);
  for(const doc of [valid, invalid]){
    doc.path = `D:/${doc.name}`;
    first.api.add(doc);
    first.api.activateDoc(doc.id);
    first.api.applyIdeChange(doc === valid ? '{"value":2}' : '{"value":');
  }
  assert.equal(await prepareClose(), true);
  assert.notEqual(first.elements.get('discardEditDialog').open, true);
  assert.equal(writes.length, 0);

  const reopened = reader(storage, native);
  const [restored, broken] = reopened.api.allDocs();
  assert.equal(restored.dirty, true);
  assert.equal(restored.path, valid.path);
  assert.equal(restored.text, '{"value":2}');
  assert.equal(broken.ideDraft, '{"value":');
  assert.ok(broken.ideError);
  reopened.api.activateDoc(restored.id);
  await reopened.api.saveCurrentDocument();
  assert.deepEqual(writes, [[valid.path, '{"value":2}', old]]);
  assert.equal(restored.dirty, false);
});

test('the desktop close prompt can save before exiting', async () => {
  let prepareClose;
  const writes = [];
  const {api, elements} = reader(new Map(), {
    desktop:true, updateDocumentMenu(){},
    guardEditedClose:async (_hasChanges, prepare) => { prepareClose = prepare; },
    saveNativeDocument:async (...args) => writes.push(args)
  });
  const doc = api.buildDoc('{}', 'edited.json', 2);
  doc.path = 'D:/edited.json';
  api.configure({viewMode:'ide', askSaveOnClose:true});
  api.add(doc);
  api.activateDoc(doc.id);
  api.applyIdeChange('{"edited":true}');
  const closing = prepareClose();
  assert.equal(elements.get('discardEditDialog').open, true);
  assert.equal(elements.get('saveEditsOnClose').hidden, false);
  elements.get('saveEditsOnClose').click();
  assert.equal(await closing, true);
  assert.deepEqual(writes, [[doc.path, '{"edited":true}', '{}']]);
  assert.equal(doc.dirty, false);
});

test('desktop edits get a draft checkpoint even if the close handler never runs', async () => {
  const storage = new Map();
  let checkpoint;
  const native = {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    setTimeout: (callback, delay) => {
      if(delay === 500) checkpoint = callback;
      return delay === 0 ? setTimeout(callback, delay) : delay;
    }
  };
  const {api} = reader(storage, native);
  api.configure({viewMode:'ide'});
  const doc = api.buildDoc('{"value":1}', 'crash-draft.json', 11);
  doc.path = 'D:/crash-draft.json';
  api.add(doc);
  api.activateDoc(doc.id);
  api.applyIdeChange('{"value":2}');
  api.applyIdeChange('{"value":');
  assert.equal(typeof checkpoint, 'function');
  checkpoint();
  const restarted = reader(storage, native);
  assert.equal(restarted.api.state().doc.text, '{"value":');
  assert.equal(restarted.api.state().doc.dirty, true);
});

test('failed draft caching leaves the desktop app and the unsaved document open', async () => {
  class FullDraftStorage extends Map {
    set(key, value){
      if(key.startsWith('json-atlas_design-draft_v1:')) throw new Error('Quota exceeded');
      return super.set(key, value);
    }
  }
  let prepareClose;
  const {api, elements} = reader(new FullDraftStorage(), {
    desktop:true, updateDocumentMenu(){},
    guardEditedClose:async (_hasChanges, prepare) => { prepareClose = prepare; }
  });
  const doc = api.buildDoc('{"edited":true}', 'edited.json', 15);
  doc.dirty = true;
  api.add(doc);
  api.activateDoc(doc.id);
  assert.equal(await prepareClose(), false);
  assert.equal(api.state().doc, doc);
  assert.equal(doc.dirty, true);
  assert.match(elements.get('toast').textContent, /无法缓存所有未保存的修改/);
});

test('the model export menu saves code using the active designable JSON document', async () => {
  const exports = [];
  const {api, elements} = reader(new Map(), {
    desktop:true, guardEditedClose:async()=>{}, updateDocumentMenu(){},
    saveDocumentCopy:async (...args) => { exports.push(args); return 'D:/Account.java'; }
  });
  const doc = api.buildDoc('{"is_enabled":true}', 'account.json', 19);
  doc.path = 'D:/account.json';
  api.add(doc);
  api.activateDoc(doc.id);
  const language = elements.get('modelExportLanguage');
  language.value = 'java';
  const button = elements.get('modelExportBtn');
  assert.equal(button.hidden, false);
  button.click();
  assert.equal(elements.get('modelExportDialog').open, true);
  const changeLanguage = language.listeners.get('change');
  language.value = 'typescript';
  changeLanguage();
  assert.equal(elements.get('modelExportTypeScript').hidden, false);
  assert.equal(elements.get('modelExportJava').hidden, true);
  language.value = 'java';
  changeLanguage();
  assert.equal(elements.get('modelExportAdvanced').open, false);
  assert.ok(elements.get('modelExportCommonOptions').children.some(row => row.children[1].children.some(option => option.value === 'record')));
  assert.ok(elements.get('modelExportLanguageOptions').children.some(row => row.children[1].children.some(option => option.value === 'instant')));
  elements.get('modelExportBoolean').value = 'strip';
  await elements.get('modelExportForm').listeners.get('submit')({preventDefault(){}});
  assert.equal(exports.length, 1);
  const [name, source, original, protectedPaths, extension] = exports[0];
  assert.equal(name, 'Account.java');
  assert.match(source, /private boolean enabled/);
  const preview = elements.get('modelExportPreview').textContent; // The DOM harness stores innerHTML as text.
  assert.match(preview, /<span class="hljs-keyword">private<\/span>/);
  assert.equal(source, preview.replace(/<\/?span(?: class="[^"]+")?>/g, '').replaceAll('&quot;', '"'));
  assert.match(elements.get('modelExportFilename').textContent, /Account\.java$/);
  assert.equal(original, doc.path);
  assert.deepEqual(Array.from(protectedPaths), [doc.path]);
  assert.equal(extension, 'java');
  assert.equal(elements.get('modelExportDialog').open, false);
});

test('IDE previews generate and copy data classes while keeping the original file bound', async () => {
  for(const host of ['intellij', 'vscode']){
    const windowListeners = new Map(), messages = [];
    const bridge = {theme:'dark', postMessage:message => messages.push(message)};
    let generate;
    const {api, elements} = reader(new Map(), {
      ArrayBuffer, URL, MutationObserver:class { observe(){} },
      Worker:class {
        terminate(){}
        postMessage(payload){
          if(payload.modelExport){
            this.onmessage({data:{model:generateModel(JSON.parse(payload.text), payload.modelExport)}});
          }else{
            const text = new TextDecoder().decode(payload.bytes);
            this.onmessage({data:{result:parseDocument(text, payload.name), text}});
          }
        }
      },
      window:{innerWidth:800, innerHeight:600, addEventListener:(type, listener) => windowListeners.set(type, listener),
        ...(host === 'intellij' ? {jsonAtlasPreviewHost:bridge} : {acquireVsCodeApi:() => bridge})},
      setTimeout(callback, delay){ if(delay === 120) generate = callback; return 1; }
    });
    const receive = data => windowListeners.get('message')({data});
    await receive({type:'file', name:'account.json', bytes:new TextEncoder().encode('{"id":1}').buffer});
    assert.equal(api.state().doc.name, 'account.json');
    const fileInput = elements.get('fileInput');
    let filePickerOpened = false;
    fileInput.click = () => { filePickerOpened = true; };
    elements.get('chooseBtn').listeners.get('click')({stopPropagation(){}});
    elements.get('newDocBtn').click();
    fileInput.files = [new File(['{}'], 'other.json')];
    fileInput.listeners.get('change')();
    assert.equal(filePickerOpened, false);
    assert.deepEqual(Array.from(api.allDocs(), doc => doc.name), ['account.json']);

    const openCanvasMenu = () => elements.get('viewport').listeners.get('contextmenu')({
      target:{closest:() => null}, clientX:10, clientY:10, preventDefault(){}, stopPropagation(){}
    });
    openCanvasMenu();
    const button = elements.get('ctxCanvasModelExport');
    assert.equal(button.hidden, false);
    assert.equal(elements.get('designModeBtn').disabled, true);
    elements.get('modelExportLanguage').value = 'java';
    button.click();
    assert.equal(elements.get('modelExportDialog').open, true);
    assert.equal(elements.get('modelExportSave').hidden, true);
    generate();
    await Promise.resolve();
    const copy = elements.get('modelExportCopy').listeners.get('click')();
    const message = messages.at(-1);
    assert.equal(message.type, 'copy');
    assert.match(message.text, /class Account/);
    assert.match(message.text, /private long id;/);
    await receive({type:'copied', id:message.id, ok:true});
    await copy;
    assert.equal(elements.get('modelExportFilename').textContent, t('代码已复制'));
    assert.equal(api.state().doc.name, 'account.json');

    api.state().doc.size = 8 * 1024 ** 2;
    openCanvasMenu();
    assert.equal(button.hidden, true);
    const jsonl = api.buildDoc('{"id":1}\n{"id":2}\n', 'accounts.jsonl', 18);
    api.add(jsonl);
    api.activateDoc(jsonl.id);
    openCanvasMenu();
    assert.equal(button.hidden, true);
  }
});

test('language changes in the browser offer to refresh the page', async () => {
  let reloads = 0;
  const {elements, window} = reader();
  window.location = {reload(){ reloads++; }};
  elements.get('optLanguage').listeners.get('change')({target:{value:'en'}});
  assert.equal(elements.get('languageRestartDialog').open, true);
  assert.equal(elements.get('languageRestartNow').textContent, '立即刷新');
  assert.equal(reloads, 0);
  await elements.get('languageRestartNow').listeners.get('click')();
  assert.equal(reloads, 1);
});

test('settings category navigation switches panels and supports arrow keys without changing options', () => {
  const {elements,keyListeners}=reader();
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  assert.equal(elements.get('settingsPage0').hidden,false);
  elements.get('settingsNav2').click();
  elements.get('settingsNav2').listeners.get('keydown')({key:'ArrowDown',preventDefault(){}});
  assert.equal(elements.get('settingsPage6').hidden,false);
  assert.equal(elements.get('settingsFooter').hidden,true);
  elements.get('settingsNav6').listeners.get('keydown')({key:'ArrowDown',preventDefault(){}});
  assert.equal(elements.get('settingsPage0').hidden,true);
  assert.equal(elements.get('settingsPage3').hidden,false);
  assert.equal(elements.get('recordTemplateBtn2').hidden,false);
  let prevented=false;
  elements.get('settingsNav3').listeners.get('keydown')({key:'ArrowDown',preventDefault(){prevented=true;}});
  assert(prevented);assert.equal(elements.get('settingsPage4').hidden,false);
  assert.equal(elements.get('recordTemplateBtn2').hidden,true);
});

test('custom shortcuts switch views, toggle tree editing and reset IDE zoom without changing content', () => {
  const {api,elements,keyListeners}=reader();
  const doc=api.buildDoc('{"a":1}','keys.json',7); api.add(doc); api.activateDoc(doc.id);
  const press=key=>keyListeners.get('keydown')({key,ctrlKey:true,altKey:true,target:elements.get('viewport'),preventDefault(){}});
  press('e'); assert.equal(elements.get('editModeBtn').textContent,'退出编辑');
  press('e'); assert.equal(elements.get('editModeBtn').textContent,'编辑模式');
  press('v'); assert.equal(elements.get('ideView').hidden,false);
  doc.ideZoom=150; press('0'); assert.equal(doc.ideZoom,100);
  assert.match(elements.get('switchViewBtn').title,/Ctrl\+Alt\+V/);
  elements.get('settingsBtn').click(); press('v'); assert.equal(elements.get('ideView').hidden,false);
  elements.get('settingsClose').click(); press('v'); assert.equal(elements.get('ideView').hidden,true);
  assert.equal(doc.text,'{"a":1}');
});

test('native menu updates retain shortcuts when view labels and enabled states change', () => {
  let menu;
  const {api,elements}=reader(new Map(),{desktop:true,guardEditedClose:async()=>{},updateDocumentMenu:items=>{menu=items;}});
  assert.equal(menu.find(item=>item.id==='close').enabled,false);
  const doc=api.buildDoc('{}','keys.json',2); api.add(doc); api.activateDoc(doc.id);
  assert.equal(menu.find(item=>item.id==='close').shortcut,'Ctrl+F4');
  assert.equal(menu.find(item=>item.id==='format-json').shortcut,'Ctrl+Alt+L');
  assert.equal(menu.find(item=>item.id==='settings').shortcut,'Ctrl+Alt+S');
  assert.equal(menu.find(item=>item.id==='switch-view').text,'IDE 视图');
  elements.get('switchViewBtn').click();
  assert.equal(menu.find(item=>item.id==='switch-view').text,'树形视图');
  assert.equal(menu.find(item=>item.id==='switch-view').shortcut,'Ctrl+Alt+V');
  assert.equal(menu.find(item=>item.id==='edit-mode').enabled,false);
  elements.get('switchViewBtn').click();
  api.openEditor();
  const item = id => menu.find(entry => entry.id === id);
  for(const id of ['open','close','save-copy','switch-view','edit-mode','undo-edit','format-json','settings','about','check-update']){
    assert.equal(item(id).enabled, false, id);
  }
  assert.equal(item('save').text,'应用模板');
  assert.equal(item('save').enabled,true);
  assert.equal(item('find').enabled,true);
  assert.equal(item('reset').enabled,true);
  elements.get('editorClose').click();
  assert.equal(item('open').enabled,true);
  assert.equal(item('settings').enabled,true);
  assert.equal(item('save').enabled,false);
});

test('find shortcut opens a modeless window; dragging, pinning and remembered placement cooperate', () => {
  const { api, elements, storage, keyListeners, window, setToolbarBottom } = reader();
  const doc = api.buildDoc('{"a":1}', 'find.json', 7); api.add(doc); api.activateDoc(doc.id);
  const panel = elements.get('findPanel'), handle = elements.get('findDragHandle');
  assert.equal(panel.hidden, true);
  keyListeners.get('keydown')({ key:'f', ctrlKey:true, preventDefault(){} });
  assert.equal(panel.hidden, false);
  assert.equal(panel.style.left, '814px');
  handle.listeners.get('pointerdown')({button:0,pointerId:1,clientX:820,clientY:70,target:{closest:()=>null},preventDefault(){}});
  handle.listeners.get('pointermove')({pointerId:1,clientX:520,clientY:170});
  handle.listeners.get('pointerup')();
  assert.equal(panel.style.left, '514px'); assert.equal(panel.style.top, '166px');
  elements.get('pinFindBtn').listeners.get('click')();
  handle.listeners.get('pointerdown')({button:0,pointerId:2,clientX:520,clientY:170,target:{closest:()=>null},preventDefault(){}});
  handle.listeners.get('pointermove')({pointerId:2,clientX:0,clientY:0});
  assert.equal(panel.style.left, '514px');
  window.innerWidth = 1920;
  api.positionFindPanel();
  assert.equal(panel.style.left, '994px'); assert.equal(panel.style.top, '166px');
  window.innerWidth = 640;
  setToolbarBottom(92);
  api.positionFindPanel();
  assert.equal(panel.style.left, '12px'); assert.equal(panel.style.top, '204px');
  window.innerWidth = 1920;
  setToolbarBottom(54);
  api.positionFindPanel();
  assert.equal(panel.style.left, '994px'); assert.equal(panel.style.top, '166px');
  window.innerWidth = 640;
  api.positionFindPanel();
  elements.get('closeFindBtn').listeners.get('click')(); assert.equal(panel.hidden, true);
  const reopened = reader(storage), next = reopened.api.buildDoc('{}', 'other.json', 2);
  reopened.api.add(next); reopened.api.activateDoc(next.id);
  assert.equal(reopened.elements.get('findPanel').hidden, true);
  reopened.elements.get('findBtn').listeners.get('click')();
  assert.equal(reopened.elements.get('findPanel').style.left, '514px');
  assert.equal(reopened.elements.get('findPanel').dataset.pinned, 'true');
});

test('find window stays below the toolbar for dragging, keyboard moves and pinned saved positions', () => {
  const storage=new Map([['json-atlas_find-window_v1',JSON.stringify({x:300,y:12,pinned:true})]]);
  const {api,elements,window,setToolbarBottom}=reader(storage);
  const doc=api.buildDoc('{}','find.json',2); api.add(doc); api.activateDoc(doc.id);
  elements.get('findBtn').click();
  const panel=elements.get('findPanel'),handle=elements.get('findDragHandle');
  assert.equal(panel.style.top,'66px');
  assert.equal(panel.style.left,'814px');
  assert.deepEqual(JSON.parse(storage.get('json-atlas_find-window_v2')), {edge:'right',inset:16,top:0,pinned:true});
  window.innerWidth = 1920;
  api.positionFindPanel(); assert.equal(panel.style.left,'1294px');
  window.innerWidth = 1440;
  api.positionFindPanel(); assert.equal(panel.style.left,'814px');
  assert.equal(panel.dataset.pinned,'true');
  elements.get('pinFindBtn').click();
  handle.listeners.get('pointerdown')({button:0,pointerId:1,clientX:320,clientY:76,target:{closest:()=>null},preventDefault(){}});
  handle.listeners.get('pointermove')({pointerId:1,clientX:320,clientY:-200});
  handle.listeners.get('pointerup')(); assert.equal(panel.style.top,'66px');
  handle.listeners.get('keydown')({key:'ArrowUp',target:handle,preventDefault(){}}); assert.equal(panel.style.top,'66px');
  setToolbarBottom(140); api.positionFindPanel(); assert.equal(panel.style.top,'152px');
  assert.equal(panel.style.maxHeight,'736px');
  api.positionFindPanel(99999,99999); assert.equal(panel.style.left,'818px'); assert.equal(panel.style.top,'786px');
  api.positionFindPanel(120, 152);
  window.innerWidth = 1920;
  api.positionFindPanel(); assert.equal(panel.style.left,'120px');
});

test('cancelling a queued native batch skips its remaining files but permits a later batch', async () => {
  const calls = []; let release;
  const first = 'D:\\test files\\前两个.json';
  const nextFile = '/test files/third.json';
  const {api, elements} = reader(new Map(), {statNativeFile: path => {
    calls.push(path);
    return new Promise(resolve => { release = resolve; });
  }});
  const pending = api.openPaths([first, 'second.json']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('loadingLabel').textContent, '正在读取 前两个.json…');
  elements.get('cancelLoadBtn').click();
  release({path:first, name:'前两个.json', size:2});
  await pending;
  assert.deepEqual(calls, [first]);
  const next = api.openPaths([nextFile]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('loadingLabel').textContent, '正在读取 third.json…');
  elements.get('cancelLoadBtn').click();
  release({path:nextFile, name:'third.json', size:2});
  await next;
  assert.deepEqual(calls, [first, nextFile]);
});

test('idle memory release retains reading state and skips files with edits', async () => {
  const {api,flush} = reader();
  api.configure({idleReleaseMinutes:1});
  const first = api.buildDoc('{"nested":{"value":42}}','first.json',23);
  const current = api.buildDoc('{}','current.json',2);
  const edited = api.buildDoc('{}','edited.json',2);
  const undoable = api.buildDoc('{}','undoable.json',2);
  edited.dirty = true;
  undoable.editHistory = [{}];
  for(const doc of [first,current,edited,undoable]) api.add(doc);
  api.activateDoc(first.id);
  await flush();
  await api.expandByPaths(['$', '$.nested'], {exact:true});
  const source = first.source;
  api.activateDoc(current.id);
  for(const doc of [first,current,edited,undoable]) doc.inactiveSince = 0;
  api.releaseIdleDocuments();
  assert.equal(first.unloaded,'idle');
  assert.equal(first.parsed,undefined);
  assert.throws(() => source.getRoot(), /文档已关闭/);
  assert.deepEqual(Array.from(first.openPaths), ['$', '$.nested']);
  assert.equal(current.unloaded,undefined);
  assert.equal(edited.unloaded,undefined);
  assert.equal(undoable.unloaded,undefined);
  api.activateDoc(first.id);
  await flush();
  assert.equal(first.parsed.nested.value,42);
  assert.deepEqual(Array.from(first.openPaths), ['$', '$.nested']);
});

test('manual background release updates the visible counts and preserves protected tabs', () => {
  const {api,elements,keyListeners} = reader();
  const current = api.buildDoc('{}','current.json',2);
  const background = api.buildDoc('{"clean":1}','background.json',11);
  const dirty = api.buildDoc('{}','dirty.json',2);
  dirty.dirty = true;
  const deferred = api.buildDoc('{}','deferred.json',2);
  deferred.unloaded = 'restore';
  for(const doc of [current,background,dirty,deferred]) api.add(doc);
  api.activateDoc(current.id);
  const owner = 'performance-test';
  sharedPageCache.put(owner,'root',{start:0,items:[]});
  try{
    keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
    elements.get('settingsNav6').click();
    const status = elements.get('residentFileStatus');
    assert.equal(status.textContent,'已载入 3 个 · 待载入 1 个 · 已释放 0 个');
    assert.match(elements.get('indexCacheStatus').textContent,/已缓存 1 页（约 .*） · 预算 32\.00 MB/);
    elements.get('releaseBackgroundFiles').click();
    assert.equal(status.textContent,'已载入 2 个 · 待载入 1 个 · 已释放 1 个');
    assert.equal(background.unloaded,'idle');
    assert.equal(dirty.unloaded,undefined);
    const released = () => elements.get('fileRail').querySelectorAll('.file-slot.released').map(slot => slot.dataset.id);
    assert.deepEqual(released(),[background.id]);
    assert.equal(elements.get('releaseBackgroundFiles').disabled,true);
    assert.equal(api.state().doc,current);
    api.activateDoc(background.id);
    assert.deepEqual(released(),[]);
  }finally{
    sharedPageCache.deleteOwner(owner);
  }
});

test('index cache status distinguishes open indexed files from cached pages', async () => {
  const {api,elements,keyListeners} = reader();
  const doc = api.buildDoc('[]','indexed.json',2);
  const source = new IndexedDataSource(async op => op === 'page'
    ? {start:0,end:1,total:1,items:[{key:0,path:[0],type:'number',value:42,arrayItem:true}]}
    : true, 'cache-status', {kind:'json',root:{type:'array',path:[],childCount:1}});
  doc.source = source;
  api.add(doc);
  api.activateDoc(doc.id);
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  elements.get('settingsNav6').click();
  const status = elements.get('indexCacheStatus');
  try{
    assert.match(status.textContent,/索引文件 1 个 · 暂无缓存页/);
    await source.getChildren([]);
    elements.get('settingsNav6').click();
    assert.match(status.textContent,/索引文件 1 个 · 已缓存 1 页（约 [1-9]/);
  }finally{
    source.dispose();
  }
});

test('desktop resource status separates the source, index cache and process memory sizes', async () => {
  const mib = 1024 ** 2;
  let requests = 0;
  const {api,elements,keyListeners} = reader(new Map(), {
    desktop:true,
    updateDocumentMenu(){},
    guardEditedClose:async()=>{},
    readResourceUsage:async()=>{
      requests++;
      return {nativeResidentBytes:80 * mib, indexCacheBytes:900 * mib};
    }
  });
  const doc = api.buildDoc('[]','large.json',10240 * mib);
  doc.source = new IndexedDataSource(async () => true, 'resource-test', {
    kind:'json', root:{type:'array',path:[],childCount:0}, indexBytes:700 * mib
  });
  api.add(doc);
  api.activateDoc(doc.id);
  assert.equal(requests, 0);
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  elements.get('settingsNav6').click();
  elements.get('settingsNav6').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 1);
  assert.equal(elements.get('activeFileResourceStatus').textContent, 'large.json · 原文件 10.00 GB · 磁盘索引 700.00 MB');
  assert.equal(elements.get('indexDiskResourceStatus').textContent, '索引磁盘缓存 900.00 MB');
  assert.match(elements.get('nativeMemoryResourceStatus').textContent, /桌面进程驻留内存 80\.00 MB/);
});

test('index cache maintenance protects listed paths and publishes the new location only after migration', async () => {
  const calls = [];
  let completeMove;
  const moving = new Promise(resolve => { completeMove = resolve; });
  const {api,elements,keyListeners} = reader(new Map(), {
    desktop:true,
    updateDocumentMenu(){},
    guardEditedClose:async()=>{},
    selectIndexCacheParent:async()=> 'E:/cache',
    maintainIndexCache:async(action, paths, destination)=>{
      calls.push([action, Array.from(paths), destination]);
      return action === 'move' ? moving : {removed:3};
    },
    readResourceUsage:async()=>({indexDirectory:calls.some(call => call[0] === 'move')
      ? 'E:/cache/JSON Atlas Indexes' : 'D:/indexes'})
  });
  const current = api.buildDoc('{}','open.json',2);
  const deferred = api.buildDoc('{}','deferred.json',2);
  current.path = 'D:/open.json';
  deferred.path = 'D:/deferred.json';
  deferred.unloaded = 'restore';
  api.add(current);
  api.add(deferred);
  api.activateDoc(current.id);
  const turn = () => new Promise(resolve => setImmediate(resolve));
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  elements.get('settingsNav6').click();
  await turn();
  const dialog = elements.get('cacheMaintenanceDialog');
  elements.get('cleanIndexCache').click();
  assert.equal(dialog.open, true);
  assert.equal(calls.length, 0);
  elements.get('cacheMaintenanceConfirm').click();
  await turn();
  assert.deepEqual(calls[0], ['clean', ['D:/open.json','D:/deferred.json'], undefined]);
  assert.equal(dialog.open, false);

  elements.get('moveIndexCache').click();
  await turn();
  elements.get('cacheMaintenanceConfirm').click();
  await turn();
  assert.deepEqual(calls[1], ['move', ['D:/open.json','D:/deferred.json'], 'E:/cache']);
  assert.equal(dialog.open, true);
  assert.match(elements.get('cacheMaintenanceMessage').textContent, /应用暂不可用/);
  assert.equal(elements.get('cacheMaintenanceCancel').hidden, true);
  assert.match(elements.get('indexCacheDirectory').textContent, /D:\/indexes/);
  completeMove({path:'E:/cache/JSON Atlas Indexes', remaining:0});
  await turn();
  assert.equal(dialog.open, false);
  assert.match(elements.get('indexCacheDirectory').textContent, /E:\/cache\/JSON Atlas Indexes/);
  assert.equal(api.state().doc, current);
});

test('desktop index cleanup applies saved limits after settings close and protects unloaded tabs', async () => {
  const calls = [];
  const timers = new Map();
  const {api, elements, storage} = reader(new Map(), {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    readResourceUsage:async()=>({}),
    setTimeout(callback, delay){
      timers.set(callback, delay);
      return callback;
    },
    clearTimeout(callback){ timers.delete(callback); },
    async maintainIndexCache(action, paths, destination, policy){
      calls.push({action, paths:Array.from(paths), ...policy});
      return {removed:0};
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  const doc = api.buildDoc('{}', 'saved.json', 2);
  doc.path = 'D:/saved.json';
  doc.unloaded = 'idle';
  api.add(doc);
  elements.get('settingsBtn').click();
  elements.get('settingsNav6').click();
  for(const [id, value] of [['optIndexIdleDays', 7], ['optIndexBudgetMiB', 512]]){
    const input = elements.get(id);
    assert.equal(input.value, '0');
    input.valueAsNumber = value;
    input.listeners.get('change')();
  }
  assert.equal(calls.length, 0);
  elements.get('settingsClose').click();
  const cleanup = [...timers].find(([, delay]) => delay === 2000);
  await cleanup[0]();
  assert.deepEqual(calls, [{action:'prune', paths:['D:/saved.json'], idleDays:7, budgetMib:512}]);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).indexBudgetMiB, 512);
  assert([...timers.values()].includes(3600000));
});

test('resident limit releases least recently read tabs and allows protected files over the limit', () => {
  const {api,elements,keyListeners,storage} = reader();
  const [old,recent,dirty,current] = ['old','recent','dirty','current']
    .map(name=>api.buildDoc('{}',name+'.json',2));
  dirty.dirty = true;
  for(const doc of [old,recent,current]) api.add(doc);
  old.inactiveSince = 1;
  recent.inactiveSince = 2;
  api.activateDoc(current.id);
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  elements.get('settingsNav6').click();
  const limit = elements.get('optResidentFileLimit');
  limit.value = '2';
  limit.listeners.get('change')();
  assert.equal(old.unloaded,undefined);
  elements.get('settingsClose').click();
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).residentFileLimit,2);
  assert.equal(old.unloaded,'idle');
  assert.equal(recent.unloaded,undefined);

  api.add(dirty);
  api.configure({residentFileLimit:1});
  current.editHistory = [{}];
  api.activateDoc(recent.id);
  assert.equal(recent.unloaded,undefined);
  assert.equal(current.unloaded,undefined);
  assert.equal(dirty.unloaded,undefined);
  assert.equal(old.unloaded,'idle');
  assert.equal(api.state().doc,recent);
});

test('deleted native files preserve resident content and reopen as missing on restart', async () => {
  const memoryPath = 'D:/memory.json';
  const indexPath = 'D:/indexed.jsonl';
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({reopenLast:true})]]);
  const disposed = [];
  const saved = [];
  const native = {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    statNativeFile:async () => { throw new Error('File missing', {cause:{code:'file_not_found'}}); },
    saveDocumentCopy:async (name, text, path) => { saved.push({name,text,path}); return 'D:/recovered.json'; }
  };
  const {api,elements} = reader(storage, native);
  const memory = api.buildDoc('{"resident":1}', 'memory.json', 14);
  memory.path = memoryPath;
  const indexed = api.buildDoc('{"ignored":0}', 'indexed.jsonl', 70 * 1024 ** 2);
  indexed.path = indexPath; indexed.text = '';
  indexed.source = new IndexedDataSource(async op => { disposed.push(op); }, 'deleted-index', {
    kind:'jsonl', root:{type:'array',path:[],childCount:1}
  });
  api.add(memory); api.add(indexed); api.activateDoc(memory.id);
  const source = memory.source;
  await api.checkOpenFilePaths();
  assert.equal(memory.source, source);
  assert.equal(memory.dirty, true);
  assert.match(elements.get('fileName').textContent, /未保存/);
  assert.equal(indexed.source, undefined);
  assert.equal(indexed.dirty, undefined);
  assert.ok(disposed.includes('close'));
  api.activateDoc(indexed.id);
  assert.match(elements.get('fileSub').textContent, /文件缺失/);

  const restarted = reader(new Map(storage), native);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(Array.from(restarted.api.allDocs(), doc => doc.path), [memoryPath,indexPath]);
  assert.ok(restarted.api.allDocs().every(doc => doc.error && doc.missingFile && !doc.dirty));
  assert.equal(restarted.api.state().doc.path, indexPath);
  assert.match(restarted.elements.get('fileSub').textContent, /文件缺失/);

  api.activateDoc(memory.id);
  await api.saveCurrentDocument();
  assert.deepEqual(saved, [{name:'memory.json',text:'{"resident":1}',path:memoryPath}]);
  assert.equal(memory.path, 'D:/recovered.json');
  assert.equal(memory.dirty, false);
  assert.equal(memory.missingFile, undefined);
});

test('low memory startup only opens the selected native file and restores other tabs on demand', async () => {
  const paths = ['D:/first.json', 'D:/active.json', 'D:/last.json'];
  const opened = [];
  const storage = new Map([
    ['json-atlas_settings_v1', JSON.stringify({reopenLast:true,lowMemoryMode:true})],
    ['json-atlas_lastfile_v1', JSON.stringify({docs:paths.map(path => ({path})), activeKey:paths[1]})],
    ['json-atlas_session_v1', JSON.stringify({docs:{['d:/last.json']:{paths:['$'],view:{x:16,y:20,scale:.8}}}})]
  ]);
  const {api,flush} = reader(storage, {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    statNativeFile:async path => { opened.push(path); return {path,name:path.split('/').at(-1),size:70 * 1024 ** 2}; },
    openIndexedFile:async ({path}) => new IndexedDataSource(async () => true, path, {
      kind:'json', root:{type:'number',value:42,path:[],childCount:0}
    })
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(opened,[paths[1]]);
  assert.equal(api.state().doc.path,paths[1]);
  assert.deepEqual(Array.from(api.allDocs(),doc=>doc.path),paths);
  assert.equal(api.allDocs()[2].unloaded,'restore');
  await api.activateDoc(api.allDocs()[2].id);
  await flush();
  assert.deepEqual(opened,[paths[1],paths[2]]);
  assert.equal(api.state().doc.path,paths[2]);
  assert.deepEqual(Array.from(api.state().doc.openPaths),['$']);
  assert.equal(api.state().view.scale,.8);
  assert.equal(api.allDocs()[0].unloaded,'restore');
  const previous = api.allDocs()[1];
  const source = previous.source;
  api.configure({idleReleaseMinutes:1});
  previous.inactiveSince = 0;
  api.releaseIdleDocuments();
  assert.equal(previous.unloaded,'idle');
  assert.throws(() => source.getRoot());
  assert.equal(previous.text,undefined);
  await api.activateDoc(previous.id);
  assert.equal(api.state().doc,previous);
  assert.deepEqual(opened,[paths[1],paths[2],paths[1]]);
});

test('the startup page keeps an interrupted file paused across restarts until explicitly retried', async () => {
  const path = 'D:/interrupted.json';
  const opened = [];
  const storage = new Map([
    ['json-atlas_settings_v1', JSON.stringify({reopenLast:true})],
    ['json-atlas_lastfile_v1', JSON.stringify({docs:[{path}], activeKey:path})],
    ['json-atlas_file-activity_v1', JSON.stringify([path.toLowerCase()])]
  ]);
  const native = {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    statNativeFile:async path => {
      opened.push(path);
      assert.deepEqual(JSON.parse(storage.get('json-atlas_file-activity_v1')), [path.toLowerCase()]);
      return {path,name:'interrupted.json',size:70 * 1024 ** 2};
    },
    openIndexedFile:async ({path}) => new IndexedDataSource(async () => true, path, {
      kind:'json', root:{type:'number',value:42,path:[],childCount:0}
    })
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const first = reader(storage, native);
  await settle();
  assert.equal(first.api.allDocs()[0].unloaded, 'interrupted');
  assert.equal(storage.has('json-atlas_file-activity_v1'), false);

  const reopened = reader(storage, native);
  await settle();
  assert.equal(opened.length, 0);
  const retry = reopened.elements.get('interruptedLoadActions').firstElementChild;
  assert.equal(retry.textContent, '重试载入 interrupted.json');
  await retry.listeners.get('click')();
  await reopened.flush();
  assert.deepEqual(opened, [path]);
  assert.equal(reopened.api.state().doc.path, path);
  assert.equal(storage.has('json-atlas_file-activity_v1'), false);
});

test('new and selected files preempt restoration without losing pending files or stealing focus on completion', async () => {
  const paths = ['D:/first.json', 'D:/previous.json', 'D:/last.json'];
  const opened = [];
  const pending = new Map();
  let idle;
  const storage = new Map([
    ['json-atlas_settings_v1', JSON.stringify({reopenLast:true})],
    ['json-atlas_lastfile_v1', JSON.stringify({docs:paths.map(path => ({path})), activeKey:paths[1]})]
  ]);
  const {api, elements, flush} = reader(storage, {
    desktop:true, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    window:{
      innerWidth:1440, innerHeight:900, addEventListener(){},
      requestIdleCallback(callback){ idle = callback; return 1; },
      cancelIdleCallback(){ idle = null; }
    },
    statNativeFile:async path => ({path, name:path.split('/').at(-1), size:70 * 1024 ** 2}),
    openIndexedFile:({path}, {signal}) => new Promise((resolve, reject) => {
      opened.push(path);
      signal.addEventListener('abort', () => reject(signal.reason), {once:true});
      pending.set(path, () => resolve(new IndexedDataSource(async () => true, path, {
        kind:'json', root:{type:'number', value:42, path:[], childCount:0}
      })));
    })
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const runIdle = async () => {
    assert.ok(idle);
    const callback = idle;
    idle = null;
    callback();
    await tick();
  };
  const rail = elements.get('fileRail');
  const loading = () => rail.querySelectorAll('.file-slot.loading');
  await tick();
  assert.deepEqual(opened, [paths[1]]);
  assert.equal(loading().length, 3);
  const scrollport = rail.querySelectorAll('.rail-list')[0];
  scrollport.scrollTop = 40;
  const firstRow = loading()[0];
  assert.equal(elements.get('viewer').classList.contains('pending-files'), true);
  const latest = 'D:/new.json';
  const next = api.openPaths([latest]);
  await tick();
  assert.deepEqual(opened, [paths[1], latest]);
  assert.equal(loading().length, 4);
  assert.equal(JSON.parse(storage.get('json-atlas_lastfile_v1')).docs.length, 4);
  pending.get(latest)();
  await next;
  await tick();
  await flush();
  assert.equal(api.state().doc.path, latest);
  assert.equal(loading().length, 3);
  assert.equal(elements.get('loadingStatus').hidden, true);
  assert.deepEqual(opened, [paths[1], latest]);
  await runIdle();
  assert.equal(opened.at(-1), paths[0]);

  const select = loading().find(slot => slot.querySelectorAll('.file-tab-name')[0].textContent === 'last.json');
  select.click();
  await tick();
  assert.equal(opened.at(-1), paths[2]);
  pending.get(paths[2])();
  await tick();
  assert.equal(api.state().doc.path, paths[2]);
  for(const path of paths.slice(0,2)){
    await runIdle();
    assert.equal(opened.at(-1), path);
    pending.get(path)();
    await tick();
  }
  assert.equal(loading().length, 0);
  assert.equal(rail.querySelectorAll('.rail-list')[0], scrollport);
  assert.equal(scrollport.scrollTop, 40);
  assert.equal(scrollport.firstElementChild, firstRow);
  assert.equal(api.state().doc.path, paths[2]);
  assert.deepEqual(Array.from(api.allDocs(), doc => doc.path), [...paths, latest]);
});

test('stored settings cannot set the prototype or overwrite settings with the wrong type', () => {
  const storage = new Map([['json-atlas_settings_v1', '{"__proto__":{"polluted":true},"strictJsonl":"false","largeFileThresholdMiB":128}']]);
  const {elements} = reader(storage);
  elements.get('settingsBtn').click();
  assert.equal(elements.get('optStrictJsonl').checked, false);
  assert.equal(elements.get('optLargeFileThreshold').value, '128');
});

test('new toolbar queries restore plain matching and synchronize both search fields and counts', async () => {
  const { api, elements } = reader();
  const doc = api.buildDoc('{"a":"Cat","b":"cat","c":"catalog"}', 'search.json', 35);
  api.add(doc); api.activateDoc(doc.id);
  const input = elements.get('searchInput'), quick = elements.get('quickSearchInput');
  input.value = 'cat'; await api.searchTree('cat');
  assert.equal(quick.value, 'cat'); assert.equal(elements.get('quickSearchCount').textContent, '1 / 3');
  elements.get('searchCaseBtn').listeners.get('click')();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('quickSearchCount').textContent, '1 / 2');
  quick.value = 'CAT'; quick.listeners.get('input')({});
  assert.equal(elements.get('quickSearchCount').textContent, '搜索中…');
  assert.equal(elements.get('quickNextMatchBtn').disabled, true);
  await quick.listeners.get('keydown')({key:'Enter',preventDefault(){},stopPropagation(){}});
  assert.equal(input.value, 'CAT'); assert.equal(elements.get('quickSearchCount').textContent, '1 / 3');
  elements.get('clearSearchBtn').listeners.get('click')();
  assert.equal(quick.value, ''); assert.equal(elements.get('quickNextMatchBtn').disabled, true);
});

test('switching files persists the selected document even with session restoration disabled', () => {
  const { api, storage } = reader();
  api.configure({ reopenLast: true, restoreSession: false });
  const first = api.buildDoc('{"a":1}', 'first.json', 7);
  const second = api.buildDoc('{"b":2}', 'second.json', 7);
  api.add(first); api.add(second);
  api.activateDoc(second.id);
  api.activateDoc(first.id);
  assert.equal(JSON.parse(storage.get('json-atlas_lastfile_v1')).activeKey, 'first.json::7');
});

test('wide files do not prompt automatically; blocked expansion cleanup releases content and clears the notice', async () => {
  const { api, document, elements } = reader();
  const doc = api.buildDoc(JSON.stringify(Array.from({length:2}, () => Array.from({length:3000}, (_, i) => i))), 'wide.json', 1);
  api.add(doc); api.activateDoc(doc.id);
  const root = elements.get('tree').firstElementChild;
  await api.expandOne(root);
  assert.equal(elements.get('nodeBudgetNotice').hidden, true);
  for(const branch of elements.get('tree').querySelectorAll('.tree-node').filter(node => node._path.length === 1)) await api.expandOne(branch);
  api.showNodeLimit();
  assert.equal(elements.get('nodeBudgetNotice').hidden, false);
  assert.equal(elements.get('toast').classList.contains('show'), false);
  const reclaim = elements.get('reclaimNodesBtn');
  const viewport = elements.get('viewport');
  document.activeElement = reclaim;
  viewport.focus = () => { document.activeElement = viewport; };
  elements.get('expandAllBtn').focus = () => { document.activeElement = elements.get('expandAllBtn'); };
  const cleanup = reclaim.listeners.get('click');
  const trimming = cleanup();
  assert.equal(document.activeElement, viewport);
  assert.equal(elements.get('reclaimNodesBtn').disabled, true);
  assert.equal(elements.get('reclaimNodesBtn').hidden, true);
  assert.match(elements.get('nodeBudgetStatus').textContent, /正在精简/);
  await new Promise(resolve => setTimeout(resolve, 0));
  viewport.listeners.get('pointerdown')({target:{closest:()=>null},pointerId:1,clientX:0,clientY:0});
  viewport.listeners.get('pointermove')({clientX:0,clientY:250});
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(elements.get('reclaimNodesBtn').hidden, true);
  assert.match(elements.get('nodeBudgetStatus').textContent, /正在精简/);
  viewport.listeners.get('pointerup')();
  await trimming;
  assert.equal(document.activeElement, viewport);
  assert.equal(elements.get('reclaimNodesBtn').disabled, false);
  const remaining = elements.get('tree').querySelectorAll('.tree-node').length;
  assert(remaining <= 4000 && remaining > 1);
  assert(root.classList.contains('open'));
  assert.equal(elements.get('nodeBudgetNotice').hidden, true);
  await api.expandOne(root);
  api.collapseAll();
  assert.equal(elements.get('nodeBudgetNotice').hidden, true);
  await api.expandOne(root);
  const other = api.buildDoc('{"ok":1}', 'small.json', 1); api.add(other); api.activateDoc(other.id);
  assert.equal(elements.get('nodeBudgetNotice').hidden, true);
});

test('collapsing all from the middle of the tree brings the root back at the current zoom', async () => {
  const {api,elements,flush} = reader();
  const doc = api.buildDoc('{"branch":{"a":1}}', 'collapse.json', 1);
  api.add(doc);
  api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree');
  const root = tree.firstElementChild;
  const viewport = elements.get('viewport');
  tree.querySelector = selector => tree.querySelectorAll(selector)[0] ?? null;
  viewport.getBoundingClientRect = () => ({left:0,top:0,right:800,bottom:600,width:800,height:600});
  root.getBoundingClientRect = root.firstElementChild.getBoundingClientRect = () => {
    const {x,y} = api.state().view;
    return {left:x+30,right:x+130,top:y+30,bottom:y+70,width:100,height:40};
  };
  await api.expandAll();
  elements.get('zoomInBtn').click();
  const scale = api.state().view.scale;
  viewport.listeners.get('wheel')({preventDefault(){},deltaX:500,deltaY:1600});
  assert(root.getBoundingClientRect().bottom < 0);
  elements.get('collapseAllBtn').click();
  await flush();
  assert.equal(tree.querySelectorAll('.tree-node').length, 1);
  assert.equal(root.classList.contains('open'), false);
  assert.equal(api.state().view.scale, scale);
  assert.equal(elements.get('resetViewBtn').textContent, '重置视图');
  assert.equal(elements.get('canvasDirectionHints').hidden, true);
  const restored = api.state().view;
  elements.get('collapseAllBtn').click();
  assert.deepEqual(api.state().view, restored);
});

test('bulk expansion starts by the viewport and respects the mounted node budget', async () => {
  const {api,elements} = reader();
  const records = Array.from({length:100}, () => Array.from({length:65}, () => 0));
  const doc = api.buildDoc(JSON.stringify(records), 'array.json', 1);
  api.add(doc);
  api.activateDoc(doc.id);
  const tree = elements.get('tree');
  assert.equal(tree.classList.contains('memory-tree'), true);
  await api.expandOne(tree.firstElementChild);
  elements.get('viewport').getBoundingClientRect = () => ({top:1990, bottom:2090, left:0, right:800});
  const opened = [];
  for(const node of tree.querySelectorAll('.tree-node').slice(1)){
    const index = node._path[0];
    const top = index * 40;
    node.getBoundingClientRect = () => ({top, bottom:top + 32, left:30, right:120});
    const load = node._ensureChildren;
    node._ensureChildren = (...args) => { opened.push(index); return load(...args); };
  }
  await api.expandAll();
  assert.equal(opened[0], 49);
  assert(opened.indexOf(50) < opened.indexOf(25));
  assert(tree.querySelectorAll('.tree-node').length <= 5000);
  assert.equal(elements.get('nodeBudgetNotice').hidden, false);
});

test('background drags clear a selection once and leave idle design controls untouched', async () => {
  const {api,elements,flush} = reader();
  const doc = api.buildDoc('{}', 'drag.json', 2);
  api.add(doc);
  api.activateDoc(doc.id);
  elements.get('designModeBtn').click();
  await flush();
  const root = elements.get('tree').firstElementChild;
  const view = elements.get('viewport');
  const drag = () => {
    view.listeners.get('pointerdown')({target:{closest:()=>null},pointerId:1,clientX:0,clientY:0});
    view.listeners.get('pointerup')();
  };
  assert.ok(root.classList.contains('selected-node'));
  assert.equal(elements.get('designChild').disabled, false);
  drag();
  assert.equal(root.classList.contains('selected-node'), false);
  assert.equal(elements.get('designChild').disabled, true);
  const mode = elements.get('designModeBtn');
  const label = mode.textContent;
  let writes = 0;
  Object.defineProperty(mode, 'textContent', {get:()=>label, set(){ writes++; }});
  drag();
  assert.equal(writes, 0);
});

test('bulk expansion of an in-memory tree pauses during a drag and resumes on release', async () => {
  const {api,elements} = reader();
  const doc = api.buildDoc('[[1,2],[3,4]]', 'drag-expansion.json', 13);
  api.add(doc);
  api.activateDoc(doc.id);
  const tree = elements.get('tree');
  tree.querySelector = selector => tree.querySelectorAll(selector)[0] ?? null;
  await api.expandOne(tree.firstElementChild);
  const view = elements.get('viewport');
  view.listeners.get('pointerdown')({target:{closest:()=>null},pointerId:1,clientX:0,clientY:0});
  const expanding = api.expandAll();
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(tree.querySelectorAll('.tree-node').length, 3);
  view.listeners.get('pointerup')();
  await expanding;
  assert.equal(tree.querySelectorAll('.tree-node').length, 7);
});

test('bulk expansion keeps an already-open reading node fixed when earlier branches grow', async () => {
  const observers = [];
  const {api,elements,flush} = reader(new Map(), {IntersectionObserver:class {
    constructor(callback){ this.callback = callback; observers.push(this); }
    observe(target){ this.target = target; }
    unobserve(){}
    disconnect(){ this.disconnected = true; }
  }});
  const records = Array.from({length:200}, () => Array.from({length:65}, () => 0));
  const doc = api.buildDoc(JSON.stringify(records), 'reading-position.json', 1);
  api.add(doc);
  api.activateDoc(doc.id);
  const tree = elements.get('tree');
  await api.expandOne(tree.firstElementChild);
  const siblings = tree.querySelectorAll('.tree-node').slice(1);
  const reading = siblings[100];
  await api.expandOne(reading);
  elements.get('viewport').getBoundingClientRect = () => ({top:4000, bottom:4230, left:0, right:800});
  const initialY = api.state().view.y;
  let lateShift = 0;
  const expanded = new Set();
  for(const [index, node] of siblings.entries()){
    node.getBoundingClientRect = () => {
      const addedHeight = [...expanded].filter(previous => previous < index).length * 80;
      const top = index * 40 + addedHeight + api.state().view.y - initialY + lateShift;
      return {top, bottom:top + 32, left:30, right:120, width:90, height:32};
    };
    node.firstElementChild.getBoundingClientRect = node.getBoundingClientRect;
    const load = node._ensureChildren;
    node._ensureChildren = (...args) => { expanded.add(index); return load(...args); };
  }
  const top = reading.getBoundingClientRect().top;
  await api.expandAll();
  assert([...expanded].some(index => index < 100));
  assert.equal(reading.getBoundingClientRect().top, top);
  lateShift = 5000;
  await flush();
  assert.equal(reading.getBoundingClientRect().top, top);
  assert.equal(elements.get('canvasDirectionHints').hidden, true);

  const hold = observers.find(observer => observer.target === reading.firstElementChild);
  assert(hold);
  assert(elements.get('world').classList.contains('layout-anchored'));
  assert.equal(elements.get('world').style.top, `${api.state().view.y}px`);
  assert.equal(elements.get('world').style.transform, 'scale(1)');
  lateShift += 3000;
  hold.callback();
  assert.equal(reading.getBoundingClientRect().top, top);

  elements.get('zoomInBtn').click();
  assert(hold.disconnected);
  assert.equal(elements.get('world').classList.contains('layout-anchored'), false);
  assert.equal(elements.get('world').style.top, '');
  const afterZoom = api.state().view.y;
  lateShift += 3000;
  hold.callback();
  assert.equal(api.state().view.y, afterZoom);
});

test('offscreen fog follows separated node projections and marks diagonal content only at a corner', async () => {
  const {api,elements} = reader();
  const doc = api.buildDoc('{"near":1,"far":2,"leftLower":3,"diagonal":4}', 'offscreen.json', 45);
  api.add(doc);
  api.activateDoc(doc.id);
  const tree = elements.get('tree');
  await api.expandOne(tree.firstElementChild);
  const [root, near, far, leftLower, diagonal] = tree.querySelectorAll('.tree-node');
  const view = elements.get('viewport');
  view.getBoundingClientRect = () => ({top:0,bottom:600,left:0,right:800,width:800,height:600});
  elements.get('zoomInBtn').click();
  const initial = api.state().view;
  for(const [node, startX, startY] of [[root,-500,100], [near,-100,110], [far,1200,190],
    [leftLower,-500,300], [diagonal,-120,750]]){
    const bounds = () => {
      const left = startX + api.state().view.x - initial.x;
      const top = startY + api.state().view.y - initial.y;
      return {left,right:left + 50,top,bottom:top + 30,width:50,height:30};
    };
    node.getBoundingClientRect = node.firstElementChild.getBoundingClientRect = bounds;
  }
  const hints = elements.get('canvasDirectionHints');
  api.syncCanvasLocation();
  assert.equal(hints.hidden, false);
  const fog = elements.get('canvasDirectionFog');
  assert.deepEqual(fog.children.map(segment => [segment.dataset.side, segment.style['--fog-start'], segment.style['--fog-length']]), [
    ['left','100px','40px'],
    ['left','300px','30px'],
    ['left','576px','24px'],
    ['right','190px','30px']
  ]);
  const reset = elements.get('resetViewBtn');
  assert.equal(reset.textContent, '移回视图');
  reset.click();
  assert.equal(api.state().view.scale, initial.scale);
  assert.equal(near.getBoundingClientRect().left, 375);
  api.syncCanvasLocation();
  assert.equal(hints.hidden, true);
  assert.equal(reset.textContent, '重置视图');
});

test('a card barely visible at any edge still shows where to bring it back', () => {
  const {api,elements} = reader();
  const doc = api.buildDoc('42', 'clipped.json', 2);
  api.add(doc);
  api.activateDoc(doc.id);
  elements.get('viewport').getBoundingClientRect = () =>
    ({left:0,top:0,right:800,bottom:600,width:800,height:600});
  const root = elements.get('tree').firstElementChild;
  const reset = elements.get('resetViewBtn');
  const hints = elements.get('canvasDirectionHints');
  const fog = elements.get('canvasDirectionFog');
  elements.get('zoomOutBtn').click();
  const {scale} = api.state().view;
  for(const [side, x, y, start, length] of [
    ['left', -98, 210, '210px', '30px'],
    ['right', 798, 210, '210px', '30px'],
    ['top', 350, -28, '350px', '100px'],
    ['bottom', 350, 598, '350px', '100px']
  ]){
    const initial = api.state().view;
    let position = {x:350, y:285};
    const bounds = () => {
      const view = api.state().view;
      const left = position.x + view.x - initial.x;
      const top = position.y + view.y - initial.y;
      return {left,top,right:left + 100,bottom:top + 30,width:100,height:30};
    };
    root.getBoundingClientRect = root.firstElementChild.getBoundingClientRect = bounds;
    api.syncCanvasLocation();
    assert.equal(hints.hidden, true);

    position = {x,y};
    api.syncCanvasLocation();
    assert.equal(reset.textContent, '移回视图');
    assert.equal(hints.hidden, false);
    assert.deepEqual(fog.children.map(segment =>
      [segment.dataset.side, segment.style['--fog-start'], segment.style['--fog-length']]), [[side,start,length]]);
    reset.click();
    assert.equal(api.state().view.scale, scale);
    assert.equal(bounds().left, 350);
    assert.equal(bounds().top, 285);
    api.syncCanvasLocation();
    assert.equal(hints.hidden, true);
    assert.equal(reset.textContent, '重置视图');
  }
  const smallCard = () => ({left:10,top:590,right:30,bottom:600,width:20,height:10});
  root.getBoundingClientRect = root.firstElementChild.getBoundingClientRect = smallCard;
  api.syncCanvasLocation();
  assert.equal(hints.hidden, true);
});

test('return to view falls back to the root when the nearest placeholder has no visible card', async () => {
  const {api,elements,flush} = reader();
  const doc = api.buildDoc('{"near":1}', 'skipped.json', 1);
  api.add(doc);
  api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree');
  await api.expandOne(tree.firstElementChild);
  const [root, near] = tree.querySelectorAll('.tree-node');
  const viewport = elements.get('viewport');
  viewport.getBoundingClientRect = () => ({left:0,top:0,right:800,bottom:600,width:800,height:600});
  elements.get('zoomInBtn').click();
  const initial = api.state().view;
  const bounds = start => () => {
    const {x,y} = api.state().view;
    const left = start + x - initial.x;
    const top = 120 + y - initial.y;
    return {left, top, right:left + 80, bottom:top + 40, width:80, height:40};
  };
  root.getBoundingClientRect = root.firstElementChild.getBoundingClientRect = bounds(-900);
  near.getBoundingClientRect = bounds(-100);
  near.firstElementChild.checkVisibility = () => false;
  const reset = elements.get('resetViewBtn');
  api.syncCanvasLocation();
  assert.equal(reset.textContent, '移回视图');
  reset.click();
  await flush();
  assert(Math.abs(root.getBoundingClientRect().left - 360) < .5);
  assert(Math.abs(root.getBoundingClientRect().top - 280) < .5);
  assert.equal(api.state().view.scale, initial.scale);
  assert.equal(reset.textContent, '重置视图');
  assert.equal(elements.get('canvasDirectionHints').hidden, true);
});

test('error panel orders compact secondary and primary actions without the full-width primary class', () => {
  const { api, elements } = reader(); api.configure({ strictJsonl: true });
  const doc = api.buildDoc('{"ok":1}\nbad\n', 'bad.jsonl', 1); api.add(doc); api.activateDoc(doc.id);
  const actions = elements.get('docError').querySelectorAll('.doc-error-actions')[0];
  assert.equal(actions.children[0].textContent, '关闭这份文件');
  assert.equal(actions.children[1].textContent, '关闭严格模式并重试');
  assert.equal(actions.children[1].className, 'doc-error-primary');
});

test('find options rerun matching, both navigation buttons work, and clear removes results', async () => {
  const { api, elements } = reader();
  const doc = api.buildDoc('{"a":"Cat","b":"cat","c":"catalog"}', 'find.json', 30); api.add(doc); api.activateDoc(doc.id);
  await api.searchTree('cat'); assert.equal(elements.get('searchCount').textContent, '1 / 3');
  elements.get('nextMatchBtn').listeners.get('click')(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('searchCount').textContent, '2 / 3');
  elements.get('prevMatchBtn').listeners.get('click')(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('searchCount').textContent, '1 / 3');
  elements.get('searchInput').value = 'cat';
  elements.get('searchCaseBtn').listeners.get('click')(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('searchCount').textContent, '1 / 2');
  elements.get('searchWordBtn').listeners.get('click')(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('searchCount').textContent, '1 / 1');
  elements.get('searchRegexBtn').listeners.get('click')(); await new Promise(resolve => setImmediate(resolve));
  elements.get('searchInput').value = '['; await api.searchTree('[');
  assert.equal(elements.get('searchError').hidden, false); assert.equal(elements.get('prevMatchBtn').disabled, true);
  elements.get('clearSearchBtn').listeners.get('click')();
  assert.equal(elements.get('searchInput').value, ''); assert.equal(elements.get('searchError').hidden, true);
  assert.equal(elements.get('nextMatchBtn').disabled, true);
});

test('inactive errors and skipped JSONL rows remain marked, including empty files', () => {
  const { api, elements } = reader(); api.configure({ strictJsonl: false });
  const empty = api.buildDoc('', 'empty.jsonl', 0), partial = api.buildDoc('{"ok":1}\nbad\n', 'partial.jsonl', 10), good = api.buildDoc('{}', 'good.json', 2);
  for (const doc of [empty, partial, good]) api.add(doc);
  api.activateDoc(good.id);
  const slots = elements.get('fileRail').querySelectorAll('.file-slot');
  assert(slots[0].classList.contains('error')); assert(!slots[0].classList.contains('active'));
  assert(slots[1].classList.contains('warning'));
  assert.match(slots[1].children[0].title, /已跳过 1 行/);
  api.configure({ strictJsonl: true }); api.activateDoc(good.id);
  assert(elements.get('fileRail').querySelectorAll('.file-slot')[1].classList.contains('error'));
  api.activateDoc(empty.id);
  assert.equal(elements.get('docError').querySelectorAll('.doc-error-actions')[0].children.length, 1);
  const invalid = api.buildDoc('', 'empty.json', 0);
  api.add(invalid);
  api.activateDoc(invalid.id);
  const invalidTab = elements.get('fileRail').querySelectorAll('.file-slot.active')[0].firstElementChild;
  assert.match(invalidTab.title, /\nJSON 解析失败： Unexpected end of JSON input$/);
  assert.match(elements.get('docError').querySelectorAll('.doc-error-body')[0].textContent, /JSON 解析失败：\n/);
});

test('panning leaves the zoom label DOM untouched on both canvases', () => {
  const {elements} = reader();
  for(const [viewport, label] of [['viewport','zoomLabel'], ['editorViewport','editorZoomLabel']]){
    let writes = 0, value = '100%';
    Object.defineProperty(elements.get(label), 'textContent', {
      get(){ return value; },
      set(next){ value = next; writes++; }
    });
    const wheel = elements.get(viewport).listeners.get('wheel');
    wheel({deltaX:0, deltaY:50, preventDefault(){}});
    assert.equal(writes, 0);
    wheel({ctrlKey:true, deltaY:1, clientX:50, clientY:50, preventDefault(){}});
    wheel({deltaX:20, deltaY:0, preventDefault(){}});
    assert.equal(writes, 1);
    assert.equal(value, '90%');
  }
});

test('both canvas zoom controls stop at 100% and the percentage restores zoom around the center', () => {
  const { elements } = reader();
  for(const prefix of ['', 'editor']){
    const element = name => elements.get(prefix ? prefix + name[0].toUpperCase() + name.slice(1) : name);
    const viewport = element('viewport');
    const label = element('zoomLabel');
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400 });
    viewport.listeners.get('wheel')({ ctrlKey: true, deltaY: 1, clientX: 50, clientY: 50, preventDefault() {} });
    assert.equal(label.textContent, '90%');
    element('zoomInBtn').click();
    assert.equal(label.textContent, '100%');
    element('zoomInBtn').click();
    assert.equal(label.textContent, '112%');
    element('zoomOutBtn').click();
    assert.equal(label.textContent, '100%');

    const worldAtCenter = () => {
      const [, x, y, scale] = element('world').style.transform.match(/translate\((.+)px, (.+)px\) scale\((.+)\)/).map(Number);
      return [(300 - x) / scale, (200 - y) / scale];
    };
    element('zoomOutBtn').click();
    const before = worldAtCenter();
    label.click();
    assert.equal(label.textContent, '100%');
    assert.ok(worldAtCenter().every((value, index) => Math.abs(value - before[index]) < 1e-9));
  }
});

test('a collapsed root preserves its saved pan and zoom instead of applying default expansion', async () => {
  const { api, elements, flush } = reader();
  api.configure({ defaultLevels: 3 });
  const doc = api.buildDoc('{"a":{}}', 'data.json', 8);
  doc.openPaths = [];
  doc.view = { x: 123, y: -45, scale: 1.5 };
  api.add(doc); api.activateDoc(doc.id); await flush();
  assert.equal(elements.get('tree').firstElementChild.classList.contains('open'), false);
  const { view } = api.state();
  assert.equal(view.x, 123);
  assert.equal(view.y, -45);
  assert.equal(view.scale, 1.5);
});

test('switching files restores the second array object and its nested arrays exactly', async () => {
  for(const indexBase of [0, 1]) {
    const { api, elements, flush } = reader();
    api.configure({ indexBase });
    const text = JSON.stringify({ records: [
      { nested: [{ detail: {} }, { detail: {} }] },
      { nested: [{ detail: {} }, { detail: {} }] },
      { nested: [{ detail: {} }, { detail: {} }] }
    ] });
    const first = api.buildDoc(text, 'first.json', text.length);
    const second = api.buildDoc('{}', 'second.json', 2);
    api.add(first); api.add(second); api.activateDoc(first.id); await flush();
    const tree = elements.get('tree');
    const find = path => tree.querySelectorAll('.tree-node').find(n => n.dataset.path === path);
    const wanted = ['$', '$.records', '$.records[1]', '$.records[1].nested', '$.records[1].nested[1]'];
    for(const path of wanted) await api.expandOne(find(path));
    for(let round = 0; round < 2; round++) {
      api.activateDoc(second.id); await flush();
      assert.equal(JSON.stringify(first.openPaths), JSON.stringify(wanted));
      api.activateDoc(first.id); await flush();
      assert.equal(JSON.stringify(tree.querySelectorAll('.tree-node.open').map(n => n.dataset.path)), JSON.stringify(wanted));
      assert.equal(find('$.records[0]').classList.contains('open'), false);
      assert.equal(find('$.records[2]').classList.contains('open'), false);
      assert.equal(find('$.records[1].nested[0]').classList.contains('open'), false);
    }
  }
});

test('switching files restores an expanded object on a later page', async () => {
  const { api, elements, flush } = reader();
  const value = Array.from({ length: 202 }, (_, i) => ({ detail: { id: i } }));
  const text = JSON.stringify(value);
  const first = api.buildDoc(text, 'paged.json', text.length);
  first.source = Object.assign(new MemoryDataSource(first.parsed), { paged: true });
  const second = api.buildDoc('{}', 'second.json', 2);
  api.add(first); api.add(second); api.activateDoc(first.id); await flush();
  const tree = elements.get('tree');
  const find = path => tree.querySelectorAll('.tree-node').find(n => n.dataset.path === path);
  await api.expandOne(find('$'), 101);
  await api.expandOne(find('$[101]'));
  await api.expandOne(find('$[101].detail'));
  api.activateDoc(second.id); await flush();
  api.activateDoc(first.id); await flush();
  assert.equal(!!find('$[0]'), false);
  assert.equal(find('$[101]').classList.contains('open'), true);
  assert.equal(find('$[101].detail').classList.contains('open'), true);
  assert.equal(find('$[100]').classList.contains('open'), false);
});

test('saved sessions retain exact indices and literal object keys across restart', async () => {
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({ reopenLast: true, restoreSession: true })]]);
  const { api, elements, flush } = reader(storage);
  api.configure({ reopenLast: true, restoreSession: true });
  const text = JSON.stringify({ 'a[12]."': [{ '0': {} }, { '0': {} }] });
  const doc = api.buildDoc(text, 'keys.json', text.length);
  api.add(doc); api.activateDoc(doc.id); await flush();
  const wanted = [[], ['a[12]."'], ['a[12]."', 1], ['a[12]."', 1, '0']].map(encodeDataPath);
  for(const path of wanted) {
    await api.expandOne(elements.get('tree').querySelectorAll('.tree-node').find(n => n.dataset.path === path));
  }
  const session = api.collectSession();
  assert.equal(session.version, 3);
  assert.equal(JSON.stringify(session.docs[`keys.json::${text.length}`].paths), JSON.stringify(wanted));
  storage.set('json-atlas_session_v1', JSON.stringify(session));
  const restarted = reader(storage); await restarted.flush();
  assert.equal(JSON.stringify(restarted.elements.get('tree').querySelectorAll('.tree-node.open').map(n => n.dataset.path)), JSON.stringify(wanted));
});

test('session restoration keeps per-file IDE and design modes and restores the IDE reading position', async () => {
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({reopenLast:true})]]);
  const {api,elements,keyListeners,flush} = reader(storage);
  const text = '{\n  "inner": {\n    "name": "value"\n  },\n  "sibling": true\n}';
  const first = api.buildDoc(text, 'ide.json', text.length);
  const second = api.buildDoc('{}', 'design.json', 2);
  api.add(first); api.add(second); api.activateDoc(first.id);
  await flush();
  elements.get('switchViewBtn').click();
  const input = elements.get('ideInput');
  api.toggleIdeFold(1);
  input.listeners.get('wheel')({ctrlKey:true,deltaY:-1,preventDefault(){}});
  input.setSelectionRange(2,5,'backward');
  input.scrollTop = 45;
  input.scrollLeft = 16;
  api.activateDoc(second.id);
  const viewport = elements.get('viewport');
  let handled = false;
  keyListeners.get('keydown')({key:'d',code:'KeyD',target:viewport,ctrlKey:true,altKey:true,preventDefault(){handled=true;}});
  assert.equal(handled,true);
  assert.equal(second.design,true);
  await flush();
  const restarted = reader(storage);
  assert.equal(restarted.api.state().doc.design,true);
  restarted.api.activateDoc(restarted.api.allDocs().find(doc=>doc.name==='ide.json').id);
  assert.equal(restarted.elements.get('ideView').hidden,false);
  const restored = restarted.elements.get('ideInput');
  assert.equal(restored.selectionStart,2);
  assert.equal(restored.selectionEnd,5);
  assert.equal(restored.selectionDirection,'backward');
  assert.equal(restored.scrollTop,45);
  assert.equal(restored.scrollLeft,16);
  assert.equal(restarted.api.state().doc.ideZoom,110);
  assert.equal(restarted.api.state().doc.ideFolds.has(1),true);
});

test('page size changes keep the current record in view and persist valid sizes', async () => {
  const {api,elements,flush,storage} = reader();
  const text = JSON.stringify(Array.from({length:3010}, (_, i) => i));
  const doc = api.buildDoc(text,'paged.json',text.length);
  api.add(doc); api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree');
  await api.expandOne(tree.firstElementChild,undefined,3000);
  elements.get('settingsBtn').click();
  elements.get('settingsNav6').click();
  const input = elements.get('optItemsPerPage');
  for(const size of [37, 0, 1001, 1.5]){
    input.valueAsNumber = size;
    input.listeners.get('change')();
    assert.equal(input.value,'37');
  }
  elements.get('settingsClose').click();
  await flush();
  assert.equal(tree.firstElementChild._pageStart,2997);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).itemsPerPage,37);
});

test('tree sessions restore the visible page even when no child branch is expanded', async () => {
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({reopenLast:true})]]);
  const {api,elements,flush} = reader(storage);
  const text=JSON.stringify(Array.from({length:3010},(_,i)=>i));
  const doc=api.buildDoc(text,'paged.json',text.length);
  api.add(doc); api.activateDoc(doc.id);
  await flush();
  const root = elements.get('tree').firstElementChild;
  await api.expandOne(root);
  assert.equal(root.querySelectorAll('.tree-node').length, PAGE_SIZE);
  await api.expandOne(root,undefined,3000);
  api.saveSession();
  const restarted=reader(storage);
  await restarted.flush();
  const tree=restarted.elements.get('tree');
  assert.equal(tree.firstElementChild._pageStart,3000);
  assert.equal(tree.querySelectorAll('.tree-node')[1].dataset.path,'$[3000]');
});

test('tree session restores the reading card ahead of other branches when layout and node budget change', async () => {
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({reopenLast:true})]]);
  const {api,elements,flush} = reader(storage);
  const text = JSON.stringify([Array(2700).fill(0), Array(2400).fill(0), [42]]);
  const doc = api.buildDoc(text, 'reading.json', text.length);
  api.add(doc); api.activateDoc(doc.id);
  await flush();
  const viewportRect = {left:0,top:0,right:800,bottom:600,width:800,height:600};
  elements.get('viewport').getBoundingClientRect = () => viewportRect;
  const tree = elements.get('tree');
  await api.expandOne(tree.firstElementChild);
  const branches = tree.querySelectorAll('.tree-node').slice(1);
  for(const node of branches) await api.expandOne(node);
  const path = '$[2][0]';
  const card = tree.querySelectorAll('.tree-node').find(node => node.dataset.path === path);
  card.getBoundingClientRect = card.firstElementChild.getBoundingClientRect = () =>
    ({left:80,top:160,right:130,bottom:190});
  api.saveSession();
  const saved = JSON.parse(storage.get('json-atlas_session_v1')).docs[`reading.json::${text.length}`];
  assert.deepEqual(saved.anchor, {path:[2,0],x:105 / 800,y:175 / 600});

  let restarted;
  let lateShift = 0;
  const resizeObservers = [];
  const visibilityObservers = [];
  const observer = (collection) => class {
    targets = [];
    constructor(callback){ this.callback = callback; collection.push(this); }
    observe(target){ this.targets.push(target); }
    unobserve(target){ this.targets = this.targets.filter(item => item !== target); }
    disconnect(){ this.disconnected = true; }
  };
  const originalBounds = Element.prototype.getBoundingClientRect;
  const changedBounds = () => {
    const {x,y} = restarted.api.state().view;
    return {left:x + 1100,top:y + 2500 + lateShift,right:x + 1150,bottom:y + 2530 + lateShift};
  };
  try{
    Element.prototype.getBoundingClientRect = function(){
      if(restarted && (this.dataset.path === path || this.parentElement?.dataset.path === path)){
        return changedBounds();
      }
      return originalBounds.call(this);
    };
    restarted = reader(storage, {ResizeObserver:observer(resizeObservers), IntersectionObserver:observer(visibilityObservers)});
    const viewport = restarted.elements.get('viewport');
    viewport.getBoundingClientRect = () => viewportRect;
    await restarted.flush();
    const restored = restarted.elements.get('tree').querySelectorAll('.tree-node')
      .find(node => node.dataset.path === path);
    assert(restored);
    assert.equal(restored.getBoundingClientRect().top, 160);
    assert.equal(restored.getBoundingClientRect().left, 80);
    const resize = resizeObservers.find(item => item.targets.includes(viewport));
    const intersection = visibilityObservers.find(item => item.targets.includes(restored.firstElementChild));
    assert(resize && intersection);
    lateShift = 3000;
    resize.callback();
    assert.equal(restored.getBoundingClientRect().top, 160);
    lateShift = 5500;
    intersection.callback();
    assert.equal(restored.getBoundingClientRect().top, 160);
    restarted.api.saveSession();
    const savedAgain = JSON.parse(storage.get('json-atlas_session_v1')).docs[`reading.json::${text.length}`];
    assert.deepEqual(savedAgain.anchor, saved.anchor);

    viewport.listeners.get('pointerdown')({target:{closest:()=>null},pointerId:1,clientX:50,clientY:50});
    viewport.listeners.get('pointermove')({clientX:50,clientY:50});
    viewport.listeners.get('pointerup')();
    const otherBranch = restarted.elements.get('tree').querySelectorAll('.tree-node')
      .find(node => node.dataset.path === '$[0]');
    const toggle = otherBranch.firstElementChild.children.find(child => child.classList.contains('toggle'));
    toggle.listeners.get('click')({stopPropagation(){}});
    lateShift = 6200;
    intersection.callback();
    assert.equal(intersection.disconnected, undefined);
    assert.equal(restored.getBoundingClientRect().top, 160);

    viewport.listeners.get('wheel')({preventDefault(){}, deltaX:0, deltaY:60});
    const manualY = restarted.api.state().view.y;
    assert.equal(intersection.disconnected, true);
    lateShift = 7000;
    resize.callback();
    intersection.callback();
    assert.equal(restarted.api.state().view.y, manualY);
  }finally{
    Element.prototype.getBoundingClientRect = originalBounds;
  }
});

test('a skipped or unmeasurable canvas still offers to bring content into view', () => {
  const {api,elements} = reader();
  const doc = api.buildDoc('42', 'offscreen.json', 2);
  api.add(doc); api.activateDoc(doc.id);
  elements.get('viewport').getBoundingClientRect = () =>
    ({left:0,top:0,right:800,bottom:600,width:800,height:600});
  const root = elements.get('tree').firstElementChild;
  const bounds = () => ({left:80,top:160,right:130,bottom:190});
  root.getBoundingClientRect = root.firstElementChild.getBoundingClientRect = bounds;
  root.firstElementChild.checkVisibility = () => true;
  api.syncCanvasLocation();
  assert.equal(elements.get('resetViewBtn').textContent, '重置视图');
  root.firstElementChild.checkVisibility = opts => !opts.contentVisibilityAuto;
  root.getBoundingClientRect = () => ({left:0,right:0,top:0,bottom:0});
  api.syncCanvasLocation();
  assert.equal(elements.get('resetViewBtn').textContent, '移回视图');
  assert.match(elements.get('canvasDirectionStatus').textContent, /视野内未显示内容/);
});

test('lazy nested navigation opens the pending branch and searches the newly selected page', async () => {
  let count = 2;
  const memory = () => new MemoryDataSource({body:{data:['old','old','new','new','last'].slice(0,count)}});
  const info = () => ({root:memory().getRoot(),kind:'json',records:1,lazy:{bytes:count,complete:false,
    pending:{path:['body','data'],count}}});
  const indexed = new IndexedDataSource(async (op,_id,args) => {
    if(op === 'page') return memory().getChildren(args.path,args);
    if(op === 'extend'){count+=args.count;return info();}
    throw Error(op);
  },'nested-test',info());
  const storage = new Map([['json-atlas_settings_v1',JSON.stringify({lazyMode:true,itemsPerPage:2})]]);
  const {api,elements,flush} = reader(storage,{
    statNativeFile:async path => ({path,name:'nested.json',size:70 * 1024 ** 2}),
    openIndexedFile:async () => indexed
  });
  await api.loadFile({path:'D:/nested.json'});
  await flush();
  await elements.get('lazyNext').listeners.get('click')();
  await flush();
  const branch = elements.get('tree').querySelectorAll('.tree-node').find(node => node.dataset.path==='$.body.data');
  assert.equal(branch._pageStart,2);
  assert.equal(elements.get('lazyNumber').value,'2');
  assert.deepEqual((await indexed.search('old')).hits,[]);
  assert.equal((await indexed.search('new')).hits.length,2);
});

test('lazy navigation scans on demand and returns to indexed pages without extending', async () => {
  let count = 2;
  const rows = [1,2,3,4,5];
  const memory = () => new MemoryDataSource(rows.slice(0,count));
  const info = () => ({root:memory().getRoot(), kind:'json', records:count, lazy:{bytes:count,complete:count===5}});
  const indexed = new IndexedDataSource(async (op, _id, args) => {
    if(op === 'page') return memory().getChildren(args.path, args);
    if(op === 'extend'){ count = Math.min(rows.length,count + args.count); return info(); }
    throw Error(op);
  }, 'lazy-test', info());
  const storage = new Map([['json-atlas_settings_v1',JSON.stringify({lazyMode:true,itemsPerPage:2})]]);
  const {api,elements,flush} = reader(storage,{
    statNativeFile:async path => ({path,name:'paged.json',size:70 * 1024 ** 2}),
    openIndexedFile:async (_,options) => {assert.equal(options.lazyPage,2);return indexed;}
  });
  await api.loadFile({path:'D:/paged.json'});
  await flush();
  assert.equal(elements.get('lazyDock').hidden,false);
  assert.equal(count,2);
  await elements.get('lazyNext').listeners.get('click')();
  await flush();
  assert.equal(count,4);
  assert.equal(elements.get('tree').firstElementChild._pageStart,2);
  const jump = elements.get('lazyJump');
  const number = elements.get('lazyNumber');
  assert.equal(jump.hidden,true);
  number.valueAsNumber = 2;
  number.listeners.get('input')();
  assert.equal(jump.hidden,true);
  elements.get('lazyNumber').valueAsNumber = 1;
  number.listeners.get('input')();
  assert.equal(jump.hidden,false);
  await number.listeners.get('keydown')({key:'Enter',preventDefault(){}});
  assert.equal(jump.hidden,true);
  await flush();
  assert.equal(count,4);
  assert.equal(elements.get('tree').firstElementChild._pageStart,0);
  elements.get('lazyNumber').valueAsNumber = 3;
  number.listeners.get('input')();
  assert.equal(jump.hidden,false);
  elements.get('lazyJump').click();
  assert.equal(jump.hidden,true);
  assert.equal(count,4);
  assert.equal(elements.get('lazyConfirm').hidden,false);
  await elements.get('lazyConfirm').onclick();
  await flush();
  assert.equal(count,5);
  assert.equal(elements.get('tree').firstElementChild._pageStart,4);
  assert.equal(elements.get('lazyNext').disabled,true);
});

test('temporarily hiding an indexed array row keeps its page and other rows visible and searchable', async () => {
  const observed = [];
  const rows = Array.from({length:510}, (_, index) => ({value:index >= 500 ? 'needle' : index}));
  const memory = new MemoryDataSource(rows);
  const info = {root:memory.getRoot(), kind:'json', records:0, badCount:0, commentCount:0};
  const indexed = new IndexedDataSource(async (op, _id, args) => {
    if(op === 'page') return memory.getChildren(args.path, args);
    if(op === 'verify') return true;
  }, 'hidden-array-test', info);
  const {api, elements, flush} = reader(new Map(), {
    NodeBudget: class extends NodeBudget {
      observe(nodes) { observed.push(...nodes); }
    },
    statNativeFile:async path => ({path, name:'paged.json', size:70 * 1024 ** 2}),
    openIndexedFile:async () => indexed
  });
  await api.loadFile({path:'D:/paged.json'});
  await flush();
  const tree = elements.get('tree');
  assert.equal(tree.classList.contains('memory-tree'), false);
  await api.expandOne(tree.firstElementChild, undefined, 500);
  assert.deepEqual(observed, tree.querySelectorAll('.tree-node'));
  const row = index => tree.querySelectorAll('.tree-node').find(node => node.dataset.path === `$[${index}]`);
  const target = row(501);
  assert.ok(target);
  tree.listeners.get('contextmenu')({
    target:{closest:()=>({closest:()=>target})}, clientX:30, clientY:45, preventDefault(){}, stopPropagation(){}
  });
  elements.get('ctxHideNode').click();
  await flush();
  assert.equal(tree.firstElementChild._pageStart, 500);
  assert.ok(row(500));
  assert.equal(row(501), undefined);
  assert.ok(row(502));
  await api.searchTree('needle');
  assert.equal(elements.get('quickSearchCount').textContent, '1 / 9');

  elements.get('viewport').listeners.get('contextmenu')({
    target:{closest:()=>null}, clientX:30, clientY:45, preventDefault(){}, stopPropagation(){}
  });
  elements.get('ctxCanvasRules').click();
  const rule = elements.get('canvasRulesList').firstElementChild;
  assert.equal(rule.firstElementChild.textContent, '$[501]');
  rule.children[1].click();
  await flush();
  assert.ok(row(501));
});

test('structure templates still normalize array items and expand only the first object', async () => {
  const { api, elements, flush } = reader();
  api.setTemplate({ paths: ['$', '$[0]', '$[0].detail'], hidden: [], savedAt: 1 });
  const doc = api.buildDoc('[{"detail":{}},{"detail":{}}]', 'template.json', 29);
  api.add(doc); api.activateDoc(doc.id); await flush();
  const expanded = elements.get('tree').querySelectorAll('.tree-node.open').map(n => n.dataset.path);
  assert.equal(JSON.stringify(expanded), JSON.stringify(['$', '$[0]', '$[0].detail']));
});

test('Ctrl switches temporary hiding mode and both rules can be restored separately', async () => {
  const {api, elements, flush, storage} = reader();
  const text = JSON.stringify({items: [
    {detail: [{value: 'needle'}, {value: 'needle'}]},
    {detail: [{value: 'needle'}, {value: 'needle'}]}
  ], '[0]': {value: 'needle'}});
  const doc = api.buildDoc(text, 'data.json', text.length);
  api.add(doc); api.activateDoc(doc.id); await flush();
  const tree = elements.get('tree');
  const paths = ['$', '$.items', '$.items[0]', '$.items[0].detail', '$.items[0].detail[0]',
    '$.items[1]', '$.items[1].detail', '$.items[1].detail[1]', '$["[0]"]'];
  await api.expandByPaths(paths, {exact:true});
  const find = path => tree.querySelectorAll('.tree-node').find(node => node.dataset.path === path);
  const menu = (target, ctrlKey = false) => ({
    target, ctrlKey, clientX:30, clientY:45, preventDefault(){}, stopPropagation(){}
  });
  const hide = (path, ctrlKey = false) => {
    const node = find(path);
    assert.ok(node);
    tree.listeners.get('contextmenu')(menu({closest:()=>({closest:()=>node})}, ctrlKey));
    elements.get('ctxHideNode').click();
  };
  const hideMode = elements.get('optTemporaryHideMode');
  hideMode.value = 'ignore';
  hideMode.listeners.get('change')();
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).ignoreArrayIndexesOnHide, true);
  const exact = '$.items[0].detail[0].value';
  const later = '$.items[1].detail[1].value';
  hide(exact, true);
  await flush();
  assert.equal(find(exact), undefined);
  assert.ok(find(later));

  hideMode.value = 'exact';
  hideMode.listeners.get('change')();
  hide(later, true);
  await flush();
  assert.equal(find(later), undefined);
  assert.ok(find('$["[0]"].value'));
  await api.searchTree('needle');
  assert.equal(elements.get('quickSearchCount').textContent, '1 / 1');

  elements.get('viewport').listeners.get('contextmenu')(menu({closest:()=>null}));
  elements.get('ctxCanvasRules').click();
  const list = elements.get('canvasRulesList');
  assert.deepEqual(list.children.map(row => row.firstElementChild.textContent),
    [exact, `${exact}（忽略数组下标）`]);
  list.children[1].children[1].click();
  await flush();
  assert.equal(find(exact), undefined);
  assert.ok(find(later));
  list.firstElementChild.children[1].click();
  await flush();
  assert.ok(find(exact));
  assert.equal(storage.has('json-atlas_template_v1'), false);
});

test('JSONL file switching preserves the second record expansion', async () => {
  const { api, elements, flush } = reader();
  const text = '{"detail":{}}\n{"detail":{}}\n';
  const first = api.buildDoc(text, 'records.jsonl', text.length);
  const other = api.buildDoc('{}', 'other.json', 2);
  api.add(first); api.add(other); api.activateDoc(first.id); await flush();
  const tree = elements.get('tree');
  const wanted = ['$', '$[1]', '$[1].detail'];
  for(const path of wanted) await api.expandOne(tree.querySelectorAll('.tree-node').find(n => n.dataset.path === path));
  api.activateDoc(other.id); await flush();
  api.activateDoc(first.id); await flush();
  assert.equal(JSON.stringify(tree.querySelectorAll('.tree-node.open').map(n => n.dataset.path)), JSON.stringify(wanted));
});

test('JSON roots do not inherit a stale JSONL record-count label', () => {
  const { api } = reader();
  const doc = api.buildDoc('{"a":1}', 'data.json', 7);
  doc.rootLabel = '100 条记录';
  assert.equal(api.resolveDoc(doc).rootLabel, 'root');
});

test('web startup restores JSONL errors with the same parser used when opening files', () => {
  const storage = new Map([
    ['json-atlas_settings_v1', JSON.stringify({ reopenLast: true, strictJsonl: true })],
    ['json-atlas_lastfile_v1', JSON.stringify({ docs: [
      { name: 'data.jsonl', size: 20, text: '{"a":1}\ninvalid', kind: 'jsonl' }
    ] })]
  ]);
  const { elements } = reader(storage);
  assert.equal(elements.get('docError').classList.contains('show'), true);
});

test('default expansion and template restoration both bound wide trees', async () => {
  for (const mode of ['default', 'template']) {
    const { api, elements } = reader();
    const value = Object.fromEntries(Array.from({ length: 100 }, (_, i) =>
      [`branch${i}`, Object.fromEntries(Array.from({ length: 100 }, (_, j) => [`item${j}`, {}]))]));
    const text = JSON.stringify(value);
    const doc = api.buildDoc(text, 'wide.json', text.length);
    api.add(doc); api.activateDoc(doc.id);
    // Model an already large mounted tree so the guard is exercised without
    // repeatedly scanning thousands of test-double elements on each expansion.
    const tree = elements.get('tree');
    const query = tree.querySelectorAll.bind(tree);
    tree.querySelectorAll = selector => {
      const found = query(selector);
      return selector === '.tree-node' ? { length: 4800 + found.length } : found;
    };
    if (mode === 'default') await api.expandLevels(elements.get('tree').firstElementChild, 3);
    else await api.expandByPaths(['$', ...Object.keys(value).map(key => '$.' + key)]);
    const count = tree.querySelectorAll('.tree-node').length;
    assert(count >= 5000 && count <= 5100, `${mode}: ${count}`);
  }
});

const nodeKeys = scope => [...scope.querySelectorAll('.tree-node')].map(node => node._key);

test('tree and template keys show escapes while preserving their original identity', async () => {
  const {api,elements,flush} = reader();
  const cases = [
    ['', '""', ['""']],
    [' ', ' ', [], ' '],
    ['   ', '   ', [], '   '],
    [' \t', ' \\t', ['\\t']],
    [' \n', ' \\n', ['\\n']],
    ['line\nbreak', 'line\\nbreak', ['\\n']],
    ['line\\nbreak', 'line\\\\nbreak', ['\\\\']],
    ['tab\tkey', 'tab\\tkey', ['\\t']],
    ['quote"key', 'quote\\"key', ['\\"']],
    ['back\\slash', 'back\\\\slash', ['\\\\']],
    ['\r\n\u0000\u2028', '\\r\\n\\u0000\\u2028', ['\\r\\n\\u0000\\u2028']]
  ];
  const json = JSON.stringify(Object.fromEntries([...cases.map(([key]) => [key, {value:1}]), [' a b ', 1]]));
  const doc = api.buildDoc(json, 'escaped.json', json.length);
  api.add(doc); api.activateDoc(doc.id); await flush();
  api.openEditor();
  for(const id of ['tree', 'editorTree']){
    const root = elements.get(id);
    await root.firstElementChild._ensureChildren();
    const nodes = root.querySelectorAll('.tree-node');
    for(const [key, label, escapes, spaces] of cases){
      const path = encodeDataPath([key]);
      const node = nodes.find(node => node.dataset.path === path);
      assert.equal(node._path[0], key);
      assert.equal(node._keyEl.children.map(part => part.textContent).join(''), label);
      assert.deepEqual(node._keyEl.querySelectorAll('.node-key-escape').map(part => part.textContent), escapes);
      assert.deepEqual(node._keyEl.querySelectorAll('.node-key-spaces').map(part => part.textContent), spaces ? [spaces] : []);
    }
    const jsonKey = ' a b ';
    const plain = nodes.find(node => node.dataset.path === encodeDataPath([jsonKey]));
    assert.equal(plain._keyEl.textContent, jsonKey);
    assert.equal(plain._keyEl.querySelectorAll('.node-key-spaces').length, 0);
  }
});

test('both trees switch array index styles without styling numeric or bracketed object keys', async () => {
  const { api, elements, flush, storage } = reader();
  const json = '{"list":[{"a":1}],"map":{"[0]":{"a":1},"[1]":{"a":2},"1":{"a":3}}}';
  const doc = api.buildDoc(json, 'list.json', json.length);
  api.add(doc); api.activateDoc(doc.id); await flush();
  api.openEditor();

  const views = [];
  const assertArrayLabel = (item, index) => {
    assert.deepEqual(item._keyEl.children.map(child => child.textContent), ['[', index, ']']);
    assert.deepEqual(item._keyEl.querySelectorAll('.array-index-bracket').map(child => child.textContent), ['[', ']']);
  };
  for(const id of ['tree', 'editorTree']){
    const root = elements.get(id);
    const find = path => root.querySelectorAll('.tree-node').find(node => node.dataset.path === path);
    await find('$')._ensureChildren();
    await find('$.list')._ensureChildren();
    await find('$.map')._ensureChildren();
    const item = find('$.list[0]');
    const fields = [find('$.map["[0]"]'), find('$.map["[1]"]'), find('$.map["1"]')];
    assertArrayLabel(item, '0');
    assert.deepEqual(fields.map(field => field._keyEl.textContent), ['[0]', '[1]', '1']);
    assert.ok(fields.every(field => field._keyEl.querySelectorAll('.array-index-bracket').length === 0));
    views.push({ root, item, fields });
  }

  api.configure({ indexBase: 1 });
  for(const { root, item, fields } of views){
    api.relabelArrayIndexes(root);
    assertArrayLabel(item, '1');
    assert.equal(item._key, '1');
    assert.match(item.dataset.searchText, /^1 /);
    assert.equal(item.dataset.path, '$.list[0]');
    assert.deepEqual(fields.map(field => field._keyEl.textContent), ['[0]', '[1]', '1']);
  }

  const select = elements.get('optArrayIndexStyle');
  select.value = 'underline';
  select.listeners.get('change')();
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).underlineArrayIndexes, true);
  for(const {item, fields} of views){
    assert.equal(item._keyEl.children.length, 1);
    assert.equal(item._keyEl.firstElementChild.className, 'array-index-underlined');
    assert.equal(item._keyEl.firstElementChild.textContent, '1');
    assert.equal(item.dataset.path, '$.list[0]');
    assert.ok(fields.every(field => field._keyEl.querySelectorAll('.array-index-underlined').length === 0));
  }

  select.value = 'brackets';
  select.listeners.get('change')();
  for(const {item} of views) assertArrayLabel(item, '1');
});

test('a document whose root value is null can still open the template editor', () => {
  const { api, elements } = reader();
  const doc = api.buildDoc('null', 'null.json', 4);
  api.add(doc); api.activateDoc(doc.id);
  api.openEditor();
  assert.equal(elements.get('viewer').classList.contains('template-editing'), true);
});

test('clearing the template rebuilds the tree so hidden fields come back', async () => {
  const { api, elements } = reader();
  api.setTemplate({ paths: ['$'], hidden: ['$.secret'], file: 'data.json', savedAt: 1 });
  const doc = api.buildDoc('{"secret":1,"keep":2}', 'data.json', 20);
  api.add(doc); api.activateDoc(doc.id);

  const tree = elements.get('tree');
  await tree.firstElementChild._ensureChildren();
  assert.equal(nodeKeys(tree).includes('secret'), false);
  assert.equal(nodeKeys(tree).includes('keep'), true);

  elements.get('clearTemplateBtn').listeners.get('click')();
  await tree.firstElementChild._ensureChildren();
  assert.equal(nodeKeys(tree).includes('secret'), true);
});

test('right-click hiding is temporary and can be restored from the blank canvas without collapsing open branches', async () => {
  const { api, elements, flush, storage } = reader();
  const raw = '{"secret":1,"other":2,"keep":{"nested":{"value":3}}}';
  const doc = api.buildDoc(raw, 'data.json', raw.length);
  api.add(doc);
  api.activateDoc(doc.id);
  await flush();
  const paths = ['$', '$.keep', '$.keep.nested'];
  await api.expandByPaths(paths, { exact: true });
  const tree = elements.get('tree');
  const openPaths = () => tree.querySelectorAll('.tree-node.open').map(node => node.dataset.path);
  const hide = path => {
    const node = tree.querySelectorAll('.tree-node').find(child => child.dataset.path === path);
    assert.ok(node);
    elements.get('tree').listeners.get('contextmenu')({
      target: { closest: () => ({ closest: () => node }) },
      clientX: 300, clientY: 100, preventDefault() {}, stopPropagation() {}
    });
    elements.get('ctxHideNode').click();
  };
  Object.assign(elements.get('ctxMenu'), { offsetWidth: 170, offsetHeight: 220 });
  hide('$.secret');
  await flush();
  hide('$.other');
  await flush();
  assert.equal(storage.has('json-atlas_template_v1'), false);
  assert.equal(nodeKeys(tree).includes('secret'), false);
  assert.equal(nodeKeys(tree).includes('other'), false);
  assert.deepEqual(openPaths(), paths);

  api.openEditor();
  elements.get('editorSaveBtn').click();
  await flush();
  assert.deepEqual(openPaths(), paths);
  assert.deepEqual(Array.from(api.template().hidden), []);

  const second = api.buildDoc(raw, 'data.json', raw.length);
  api.add(second);
  api.activateDoc(second.id);
  await flush();
  await api.expandByPaths(['$'], {exact:true});
  assert.ok(nodeKeys(tree).includes('secret'));
  assert.ok(nodeKeys(tree).includes('other'));

  api.activateDoc(doc.id);
  await flush();
  assert.equal(nodeKeys(tree).includes('secret'), false);
  elements.get('viewport').listeners.get('contextmenu')({
    target:{closest:()=>null}, clientX:30, clientY:45, preventDefault(){}, stopPropagation(){}
  });
  assert.equal(elements.get('canvasMenu').hidden, false);
  elements.get('ctxCanvasRules').click();
  const list = elements.get('canvasRulesList');
  assert.deepEqual(list.children.map(row => row.firstElementChild.textContent), ['$.secret', '$.other']);
  assert.equal(list.firstElementChild.children[1].textContent, '还原临时隐藏');
  list.firstElementChild.children[1].click();
  await flush();
  assert.ok(nodeKeys(tree).includes('secret'));
  assert.equal(nodeKeys(tree).includes('other'), false);
  list.firstElementChild.children[1].click();
  await flush();
  assert.equal(list.children.length, 0);
  assert.equal(elements.get('canvasRulesEmpty').hidden, false);
  assert.ok(nodeKeys(tree).includes('other'));
  assert.deepEqual(openPaths(), paths);
  assert.equal(doc.text, raw);

  elements.get('canvasRulesClose').click();
  hide('$.secret');
  await flush();
  api.closeDoc(doc.id);
  const reopened = api.buildDoc(raw, doc.name, raw.length);
  api.add(reopened);
  api.activateDoc(reopened.id);
  await flush();
  await api.expandByPaths(['$'], {exact:true});
  assert.ok(nodeKeys(tree).includes('secret'));
});

test('legacy rule sources merge by filename and settings search filters paths', () => {
  const key = 'json-atlas_template_v1';
  const storage = new Map([[key, JSON.stringify({
    paths: [], hidden: ['$.first', '$.second', '$.other'],
    hiddenSources: {
      '$.first': {key:'C:/original/data.json',name:'data.json'},
      '$.second': {key:'D:/copies/data.json',name:'data.json'},
      '$.other': {key:'/old/other.json',name:'other.json'}
    }
  })]]);
  const {elements,keyListeners} = reader(storage);
  assert.deepEqual(JSON.parse(storage.get(key)).hiddenSources, {
    '$.first': {name:'data.json'}, '$.second': {name:'data.json'}, '$.other': {name:'other.json'}
  });
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  const search = elements.get('hiddenTemplateSearch'), list = elements.get('hiddenTemplateList');
  assert.equal(list.children.length,2);
  search.value = 'DATA.JSON'; search.listeners.get('input')();
  assert.equal(list.children.length,1);
  assert.equal(list.firstElementChild.firstElementChild.children[1].children.length,2);
  search.value = '$.second'; search.listeners.get('input')();
  const details = list.firstElementChild.firstElementChild;
  assert.equal(details.open,true);
  assert.equal(details.children[1].children.length,1);
  assert.equal(details.children[1].firstElementChild.firstElementChild.textContent,'$.second');
  search.value = 'missing'; search.listeners.get('input')();
  assert.equal(elements.get('hiddenTemplateEmpty').hidden,false);
  search.value = '$.second'; search.listeners.get('input')();
  list.firstElementChild.children[1].click();
  assert.deepEqual(JSON.parse(storage.get(key)).hidden,['$.other']);
});

test('the blank canvas menu masks and restores rules for the active file only', async () => {
  const {api,elements} = reader();
  api.setTemplate({paths:[],hidden:['$["合同输出删除"]','$[0].secret','$[0]["a.b"]'],savedAt:1});
  const text = '{"other":0}\n{"secret":1,"a.b":null}\n';
  const first = api.buildDoc(text,'first.jsonl',text.length);
  const second = api.buildDoc('{"secret":2}','second.json',12);
  api.add(first); api.add(second); api.activateDoc(first.id);
  const source = first.source;
  const readPage = source.getChildren.bind(source);
  source.getChildren = (path, options) => readPage(path, {...options,limit:1});
  Object.assign(elements.get('ctxMenu'),{offsetWidth:160,offsetHeight:170});
  elements.get('viewport').listeners.get('contextmenu')({
    clientX:30,clientY:45,target:{closest:()=>null},preventDefault(){},stopPropagation(){}
  });
  assert.equal(elements.get('canvasMenu').hidden,false);
  assert.equal(elements.get('ctxMenu').style.left,'30px');
  elements.get('ctxCanvasRules').click();
  assert.equal(elements.get('canvasRulesDialog').open,true);
  await new Promise(resolve => setImmediate(resolve));
  const list = elements.get('canvasRulesList');
  assert.deepEqual(list.children.map(row => row.firstElementChild.textContent), ['$[0].secret','$[0]["a.b"]']);
  const row = list.firstElementChild;
  const mask = row.children[1];
  mask.click();
  assert.equal(first.maskedHiddenRules.has('$[0].secret'),true);
  assert.equal(mask.textContent,'取消屏蔽');
  assert.equal(elements.get('canvasRulesDialog').open,true);
  mask.click();
  assert.equal(first.maskedHiddenRules.has('$[0].secret'),false);
  mask.click();
  api.activateDoc(second.id);
  assert.equal(elements.get('canvasRulesDialog').open,false);
  assert.equal(second.maskedHiddenRules,undefined);
});

test('indexed canvas rule matching stops after 64 page reads and offers the other rules', async () => {
  const total = 2_000_000;
  const info = {root:{path:[], type:'array', childCount:total}, kind:'json', records:0, badCount:0, commentCount:0};
  let reads = 0;
  const indexed = new IndexedDataSource(async (op, _id, {path, offset, limit}) => {
    if(op === 'verify') return true;
    if(op !== 'page') return;
    reads++;
    if(path.length){
      return {start:0, end:1, total:1, items:[
        {key:'known', path:[0, 'known'], type:'number', value:1, childCount:0}
      ]};
    }
    const end = Math.min(total, offset + limit);
    return {start:offset, end, total, items:Array.from({length:end - offset}, (_, i) => ({
      key:offset + i, arrayItem:true, path:[offset + i], type:'object', childCount:offset + i === 0 ? 1 : 0
    }))};
  }, 'bounded-rule-matching', info);
  const {api, elements} = reader(new Map(), {
    statNativeFile:async path => ({path, name:'large.json', size:70 * 1024 ** 2}),
    openIndexedFile:async () => indexed
  });
  api.setTemplate({paths:[], hidden:['$[0].known', '$[0].missing'], savedAt:1});
  await api.loadFile({path:'D:/large.json'});
  elements.get('ctxCanvasRules').click();
  await new Promise(resolve => setImmediate(resolve));

  const list = elements.get('canvasRulesList');
  const paths = () => list.children.map(row => row.firstElementChild.textContent);
  assert.deepEqual(paths(), ['$[0].known']);
  assert.equal(reads, 64);
  assert.match(elements.get('canvasRulesEmpty').textContent, /已停止自动匹配/);
  const showOther = elements.get('canvasRulesShowOther');
  assert.equal(showOther.hidden, false);
  showOther.onclick();
  assert.deepEqual(paths(), ['$[0].known', '$[0].missing']);
  assert.equal(showOther.hidden, true);
  assert.equal(reads, 64);
  list.children[1].children[1].click();
  assert.ok(api.state().doc.maskedHiddenRules.has('$[0].missing'));
});

test('template editing finds and hides fields in heterogeneous array items across pages', async () => {
  const {api, elements, flush} = reader();
  const records = Array.from({length: PAGE_SIZE + 1}, () => null);
  records[1] = {shared: 1};
  records[2] = {shared: 2};
  records[PAGE_SIZE] = {extra: {secret: true}};
  const text = JSON.stringify(records);
  const doc = api.buildDoc(text, 'mixed.json', text.length);
  doc.source = Object.assign(new MemoryDataSource(doc.parsed), {paged: true});
  api.add(doc); api.activateDoc(doc.id); await flush();
  api.openEditor();
  const editor = elements.get('editorTree');
  const find = (view, path) => view.querySelectorAll('.tree-node').find(node => node.dataset.path === path);
  const checkbox = node => node.querySelectorAll('.ed-check')[0];
  await api.expandOne(find(editor, '$'));
  await api.expandOne(find(editor, '$[1]'));
  await api.expandOne(find(editor, '$[2]'));
  const first = checkbox(find(editor, '$[1].shared'));
  const second = checkbox(find(editor, '$[2].shared'));
  second.checked = false;
  second.listeners.get('change')();
  assert.equal(first.checked, false);

  const search = elements.get('editorSearchInput');
  search.value = 'shared';
  await api.searchEditorKeys();
  assert.equal(elements.get('editorSearchCount').textContent, '1 项');

  const array = find(editor, '$');
  const navigation = array.querySelectorAll('.page-navigation')[0];
  await navigation.children[2].onclick({stopPropagation() {}});
  assert.ok(find(editor, `$[${PAGE_SIZE}]`));
  await api.expandOne(array, 0);
  search.value = 'secret';
  await api.searchEditorKeys();
  const target = `$[${PAGE_SIZE}].extra.secret`;
  assert.equal(find(editor, target).classList.contains('current-match'), true);
  elements.get('editorVisibilityBtn').click();
  assert.equal(checkbox(find(editor, target)).checked, false);
  elements.get('editorSaveBtn').click();
  assert.deepEqual(Array.from(api.template().hidden), ['$[0].shared', '$[0].extra.secret']);

  const tree = elements.get('tree');
  await api.expandOne(find(tree, '$'), PAGE_SIZE);
  await api.expandOne(find(tree, `$[${PAGE_SIZE}]`));
  const extra = find(tree, `$[${PAGE_SIZE}].extra`);
  assert.ok(extra);
  await api.expandOne(extra);
  assert.equal(find(tree, target), undefined);
});

test('switching files preserves unapplied template changes on the originating tab', async () => {
  const {api,elements} = reader();
  const first = api.buildDoc('{"secret":1}', 'first.json', 12);
  const second = api.buildDoc('{"secret":2}', 'second.json', 12);
  api.add(first); api.add(second); api.activateDoc(first.id);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const checkbox = () => elements.get('editorTree').querySelectorAll('.ed-check')
    .find(control=>!control.disabled);
  api.openEditor(); await tick();
  checkbox().checked = false;
  checkbox().listeners.get('change')();
  api.activateDoc(second.id);
  api.openEditor(); await tick();
  assert.equal(checkbox().checked,true);
  api.activateDoc(first.id);
  api.openEditor(); await tick();
  assert.equal(checkbox().checked,false);
  elements.get('editorSaveBtn').click();
  assert.deepEqual(Array.from(api.template().hidden),['$.secret']);
});

test('undo and redo restore the expansion state of tree edits', async () => {
  const {api,elements,flush} = reader();
  const doc = api.buildDoc('{"a":{"b":{"c":1}}}', 'tree.json', 19);
  api.add(doc); api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree');
  await api.expandByPaths(['$','$.a','$.a.b'],{exact:true});
  const open = () => tree.querySelectorAll('.tree-node.open').map(node=>node.dataset.path);
  const node = tree.querySelectorAll('.tree-node').find(node=>node.dataset.path==='$.a');
  api.beginNodeEdit(node);
  elements.get('valueEditType').value = 'number';
  elements.get('valueEditText').value = '2';
  api.applyNodeEdit(); await flush();
  assert.equal(doc.parsed.a,2);
  assert.deepEqual(open(),['$']);
  elements.get('undoEditBtn').click(); await flush();
  assert.deepEqual(open(),['$','$.a','$.a.b']);
  elements.get('redoEditBtn').click(); await flush();
  assert.equal(doc.parsed.a,2);
  assert.deepEqual(open(),['$']);
});

test('recording the current expansion keeps the hidden-field configuration', () => {
  const { api, elements } = reader();
  api.setTemplate({ paths: ['$'], hidden: ['$.secret'], file: 'data.json', savedAt: 1 });
  const doc = api.buildDoc('{"a":{"b":1}}', 'data.json', 10);
  api.add(doc); api.activateDoc(doc.id);

  elements.get('tree').firstElementChild.classList.add('open');
  elements.get('recordTemplateBtn').listeners.get('click')();

  assert.deepEqual(api.template().hidden, ['$.secret']);
  assert(api.template().paths.includes('$'));
});

test('reader renders branch metadata and reads full content through its source', async () => {
  const { api, elements } = reader();
  const doc = api.buildDoc('{"a":{"b":1}}', 'data.json', 13);
  api.add(doc); api.activateDoc(doc.id);
  const root = elements.get('tree').firstElementChild;
  assert.equal(root._value, undefined);
  assert.equal(root._childrenType, 'object');
  assert.equal(await api.nodeContentText(root), '{\n  "a": {\n    "b": 1\n  }\n}');
  await root._ensureChildren();
  const child = root.children.find(n => n.classList.contains('children')).firstElementChild;
  assert.equal(child._value, undefined);
  assert.equal(child._childrenType, 'object');
  assert.equal(await api.nodeContentText(child), '{\n  "b": 1\n}');
});

test('search waits for unloaded ancestor pages before selecting a match', async () => {
  const { api, elements } = reader();
  const text = JSON.stringify(Array.from({ length: 201 }, (_, i) => ({ content: `record-${i}` })));
  const doc = api.buildDoc(text, 'list.json', text.length);
  api.add(doc); api.activateDoc(doc.id);
  await api.searchTree('record-200');
  const selected = elements.get('tree').querySelectorAll('.current-match');
  assert.equal(selected.length, 1);
  assert.equal(JSON.stringify(selected[0]._path), '[200,"content"]');
  assert.equal(elements.get('searchCount').textContent, '1 / 1');
});

test('closing the last document cancels branch loads and disposes its source', async () => {
  const { api, elements } = reader();
  const doc = api.buildDoc('[1,2]', 'data.json', 5);
  api.add(doc); api.activateDoc(doc.id);
  const root = elements.get('tree').firstElementChild;
  const pending = root._ensureChildren();
  const source = doc.source;
  api.closeDoc(doc.id);
  assert.equal(await pending, false);
  await assert.rejects(source.getChildren([]), /关闭/);
  assert.equal(elements.get('tree').children.length, 0);
});

test('a slow expansion cannot refill the tree after switching documents', async () => {
  const { api, elements } = reader();
  const first = api.buildDoc('{"old":1}', 'old.json', 9);
  const second = api.buildDoc('{"new":2}', 'new.json', 9);
  api.add(first); api.add(second); api.activateDoc(first.id);
  const oldRoot = elements.get('tree').firstElementChild;
  let release;
  first.source.getChildren = () => new Promise(resolve => { release = resolve; });
  const expansion = api.expandLevels(oldRoot, 2);
  await new Promise(resolve => setImmediate(resolve));
  api.activateDoc(second.id);
  release({ start: 0, end: 1, total: 1, items: [
    { key: 'old', path: ['old'], type: 'number', childCount: 0, value: 1 }
  ] });
  await expansion;
  const tree = elements.get('tree');
  await tree.firstElementChild._ensureChildren();
  assert.equal(nodeKeys(tree).includes('old'), false);
  assert.equal(nodeKeys(tree).includes('new'), true);
});

test('native opening chooses disk indexing above threshold and keeps that source through rendering', async () => {
  const memory = new MemoryDataSource({ value: 42 });
  const info = { root: memory.getRoot(), kind: 'json', records: 0, badCount: 0, commentCount: 0 };
  const calls = [];
  const indexed = new IndexedDataSource(async (op, id, args) => {
    calls.push(op);
    if (op === 'page') return memory.getChildren(args.path, args);
    if (op === 'text') return memory.getText(args.path);
  }, 'native-test', info);
  const { api, elements } = reader(new Map(), {
    statNativeFile: async path => ({ path, name: 'large.json', size: 33 * 1024 ** 2 }),
    readNativeFile: () => { throw new Error('must not read the complete file'); },
    openIndexedFile: async (metadata, options) => { options.progress(metadata.size / 2); return indexed; }
  });
  api.configure({ largeFileThresholdMiB: 32, limitIdeComplexity: false });
  await api.loadFile({ path: 'D:/large.json' });
  const doc = api.state().doc;
  assert.equal(doc.source, indexed); assert.equal(doc.parsed, undefined); assert.equal(doc.text, '');
  assert(doc.sub.includes('索引模式'));
  assert.equal(elements.get('switchViewBtn').disabled, true);
  api.configure({ largeFileThresholdMiB: 64 });
  api.activateDoc(doc.id);
  assert.equal(elements.get('switchViewBtn').disabled, true);
  await elements.get('tree').firstElementChild._ensureChildren();
  assert(nodeKeys(elements.get('tree')).includes('value'));
  assert.equal(elements.get('loadingStatus').hidden, true);
  api.closeDoc(doc.id); assert.equal(calls.at(-1), 'close');
});

test('native loading shows the ETA during a slow scan and clears it while finishing', async () => {
  let now = 0;
  let options, complete;
  const opened = new Promise(resolve => { complete = resolve; });
  const size = 80 * 1024 ** 2;
  const { api, elements } = reader(new Map(), {
    IndexTimeEstimate: class extends IndexTimeEstimate {
      update(bytes) { return super.update(bytes, now); }
    },
    statNativeFile: async path => ({ path, name:'large.json', size }),
    openIndexedFile: async (_, callbacks) => { options = callbacks; return opened; }
  });
  const pending = api.loadFile({ path:'D:/large.json' });
  await new Promise(resolve => setImmediate(resolve));
  const label = elements.get('loadingLabel');
  options.verifying();
  assert.match(label.textContent, /正在核验索引缓存/);
  options.progress(0);
  for(let second = 1; second < 4; second++){
    now = second * 1000;
    options.progress(size * second / 20);
    assert.doesNotMatch(label.textContent, /预计剩余/);
  }
  now = 4000;
  options.progress(size / 5);
  assert.match(label.textContent, /预计剩余 16 秒/);
  now = 5000;
  options.progress(size / 4);
  assert.match(label.textContent, /预计剩余 15 秒/);
  options.progress(size);
  assert.match(label.textContent, /^正在完成索引/);
  const root = new MemoryDataSource(42).getRoot();
  complete(new IndexedDataSource(async () => true, 'eta-test', { root, kind:'json' }));
  await pending;
  assert.equal(elements.get('loadingStatus').hidden, true);
});

test('cached index verification keeps a browsable preview locked until the hash matches', async () => {
  const verification = Promise.withResolvers();
  const memory = new MemoryDataSource({ value:42 });
  const source = new IndexedDataSource(async (op, _id, args) => {
    if(op === 'page') return memory.getChildren(args.path, args);
    if(op === 'verify') return verification.promise;
  }, 'pending-index', {root:memory.getRoot(), kind:'json', records:0, badCount:0, commentCount:0, verificationPending:true});
  const {api, elements, flush} = reader(new Map(), {
    statNativeFile:async path => ({path, name:'large.json', size:70 * 1024 ** 2}),
    openIndexedFile:async (_metadata, options) => {
      assert.equal(options.verifyFirst, false);
      return source;
    }
  });
  await api.loadFile({path:'D:/large.json'});
  await flush();
  const tree = elements.get('tree');
  await tree.firstElementChild._ensureChildren();
  assert.ok(nodeKeys(tree).includes('value'));
  assert.equal(elements.get('indexPreviewStatus').hidden, false);
  assert.equal(elements.get('readerToolbar').inert, true);
  assert.equal(elements.get('modalCopyBtn').disabled, true);

  verification.resolve(true);
  await new Promise(setImmediate);
  assert.equal(elements.get('indexPreviewStatus').hidden, true);
  assert.equal(elements.get('readerToolbar').inert, false);
  assert.equal(elements.get('modalCopyBtn').disabled, false);
  assert.ok(nodeKeys(tree).includes('value'));
});

test('disabling cache previews keeps the new document hidden until native verification finishes', async () => {
  const opening = Promise.withResolvers();
  const memory = new MemoryDataSource({ value:42 });
  const {api, elements} = reader(new Map(), {
    statNativeFile:async path => ({path, name:'large.json', size:70 * 1024 ** 2}),
    openIndexedFile:async (_metadata, options) => {
      assert.equal(options.verifyFirst, true);
      options.verifying();
      return opening.promise;
    }
  });
  api.configure({previewIndexVerification:false});
  const load = api.loadFile({path:'D:/large.json'});
  await new Promise(setImmediate);
  assert.equal(elements.get('loadingStatus').hidden, false);
  assert.match(elements.get('loadingLabel').textContent, /正在核验索引缓存/);
  assert.equal(elements.get('tree').firstElementChild, null);

  opening.resolve(new IndexedDataSource(async () => true, 'verified-index', {
    root:memory.getRoot(), kind:'json', records:0, badCount:0, commentCount:0, verificationPending:false
  }));
  await load;
  assert.equal(elements.get('loadingStatus').hidden, true);
  assert.equal(elements.get('indexPreviewStatus').hidden, true);
  assert.ok(elements.get('tree').firstElementChild);
});

test('native opening at the threshold retains the ordinary worker parser', async () => {
  let read = 0;
  const { api } = reader(new Map(), {
    URL,
    Worker: class {
      terminate() {}
      postMessage(payload, transfer) {
        assert.equal(transfer[0], payload.bytes);
        const text = new TextDecoder().decode(payload.bytes);
        this.onmessage({data:{result:parseDocument(text, payload.name), text}});
      }
    },
    statNativeFile: async path => ({ path, name: 'normal.json', size: 32 * 1024 ** 2 }),
    readNativeFile: async (path, maxBytes) => { read++; assert.equal(maxBytes, 32 * 1024 ** 2); return new TextEncoder().encode('{"ok":true}').buffer; },
    openIndexedFile: () => { throw new Error('must not index at the threshold'); }
  });
  api.configure({ largeFileThresholdMiB: 32 });
  await api.loadFile({ path: 'D:/normal.json' });
  assert.equal(read, 1); assert.equal(api.state().doc.parsed.ok, true);
});

test('native IDE retains original source text and reopening clears the previous draft', async () => {
  const original='{ "ok": true }';
  const {api,elements}=reader(new Map(), {
    URL,
    Worker: class {
      terminate() {}
      postMessage(payload) {
        assert.equal(payload.keepText, true);
        const text = new TextDecoder().decode(payload.bytes);
        this.onmessage({data:{result:parseDocument(text,payload.name),text}});
      }
    },
    statNativeFile: async path => ({path,name:'normal.json',size:original.length}),
    readNativeFile: async () => new TextEncoder().encode(original).buffer
  });
  api.configure({viewMode:'ide'});await api.loadFile({path:'D:/normal.json'});
  assert.equal(elements.get('ideInput').value,original);
  const first=api.state().doc;
  elements.get('ideInput').value='{"ok":false}';api.applyIdeChange('{"ok":false}');
  first.dirty=false;
  await api.loadFile({path:'D:/normal.json'});
  assert.equal(api.state().doc.id,first.id);
  assert.equal(elements.get('ideInput').value,original);
  assert.equal(first.ideDraft,undefined);
});

test('reading action labels follow the active file mode and small files have no paging controls', async () => {
  const { api, elements } = reader();
  const doc = api.buildDoc(JSON.stringify(Array.from({length:201},(_,i)=>i)), 'small.json', 800);
  api.add(doc); api.activateDoc(doc.id);
  await elements.get('tree').firstElementChild._ensureChildren();
  assert.equal(elements.get('expandAllBtn').textContent, '展开全部');
  assert.equal(elements.get('ctxExpandSubtree').textContent, '展开全部下级');
  assert.equal(elements.get('tree').querySelectorAll('.page-navigation').length, 0);
  const large = api.buildDoc('[]', 'large.json', 65000000);
  large.source = new IndexedDataSource(async()=>{},'labels',{root:{path:[],type:'array',childCount:0},kind:'json'});
  api.add(large); api.activateDoc(large.id);
  assert.equal(elements.get('expandAllBtn').textContent, '展开当前页');
  api.activateDoc(doc.id); assert.equal(elements.get('expandAllBtn').textContent, '展开全部');
});

test('cancelling an index load leaves the current document active and hides the loading indicator', async () => {
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const { api, elements } = reader(new Map(), {
    statNativeFile: async path => ({ path, name: 'large.json', size: 65 * 1024 ** 2 }),
    openIndexedFile: async (metadata, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }); started();
    })
  });
  const old = api.buildDoc('[1]', 'old.json', 3); api.add(old); api.activateDoc(old.id);
  const pending = api.loadFile({ path: 'D:/large.json' }); await ready;
  assert.equal(elements.get('loadingStatus').hidden, false);
  elements.get('cancelLoadBtn').listeners.get('click')(); await pending;
  assert.equal(api.state().activeDocId, old.id); assert.equal(elements.get('loadingStatus').hidden, true);
});

test('threshold select saves the chosen size and reopens at the persisted value', () => {
  const { elements, storage } = reader();
  const select = elements.get('optLargeFileThreshold'); select.value = '128';
  select.listeners.get('change')();
  const saved = [...storage.values()].map(s => JSON.parse(s)).find(v => v.largeFileThresholdMiB);
  assert.equal(saved.largeFileThresholdMiB, 128);
  const restored = reader(storage); restored.elements.get('settingsBtn').listeners.get('click')();
  assert.equal(restored.elements.get('optLargeFileThreshold').value, '128');
});

test('the IDE complexity switch allows complex memory files but respects the size threshold', async () => {
  const {api,elements,storage} = reader();
  api.configure({largeFileThresholdMiB:32, viewMode:'ide'});
  let parsedInWorker = false;
  const oversized = {name:'browser.json',size:32 * 1024 ** 2 + 1,text(){ parsedInWorker = true; }};
  await api.loadFile(oversized);
  assert.equal(api.allDocs().length,0);
  assert.equal(parsedInWorker,false);

  const doc = api.buildDoc(JSON.stringify(Array(10001).fill(0)), 'complex.json', 32 * 1024 ** 2);
  api.add(doc); api.activateDoc(doc.id);
  assert.equal(elements.get('switchViewBtn').disabled,true);
  const toggle = elements.get('optLimitIdeComplexity');
  toggle.listeners.get('change')({target:{checked:false}});
  assert.equal(elements.get('ideView').hidden,false);
  doc.size++;
  api.activateDoc(doc.id);
  assert.equal(elements.get('ideView').hidden,true);
  assert.equal(elements.get('switchViewBtn').disabled,true);
  const restored = reader(storage);
  restored.elements.get('settingsBtn').click();
  assert.equal(restored.elements.get('optLimitIdeComplexity').checked,false);
});

test('rapid settings changes update IDE availability on close without rebuilding the current tree', () => {
  const {api,elements,storage} = reader();
  const doc = api.buildDoc(JSON.stringify(Array(10001).fill(0)), 'complex.json', 75 * 1024 ** 2);
  api.configure({largeFileThresholdMiB:128});
  api.add(doc); api.activateDoc(doc.id);
  const root = elements.get('tree').firstElementChild;
  const toggle = elements.get('optLimitIdeComplexity');
  const switchView = elements.get('switchViewBtn');
  elements.get('settingsBtn').click();
  for(const checked of [false, true, false]) toggle.listeners.get('change')({target:{checked}});
  assert.equal(switchView.disabled,true);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).limitIdeComplexity,false);
  elements.get('settingsClose').click();
  assert.equal(switchView.disabled,false);
  assert.equal(elements.get('tree').firstElementChild,root);
  assert.equal(elements.get('ideView').hidden,true);

  elements.get('settingsBtn').click();
  const select = elements.get('optLargeFileThreshold');
  for(const value of ['256', '64']){ select.value = value; select.listeners.get('change')(); }
  assert.equal(switchView.disabled,false);
  elements.get('settingsClose').click();
  assert.equal(switchView.disabled,true);
  assert.equal(elements.get('tree').firstElementChild,root);
});

test('JSONL settings coalesce native reconfiguration and skip changes that are reversed', async () => {
  const calls = [];
  let finish;
  const {api,elements} = reader();
  const doc = api.buildDoc('{"a":1}\n{"b":2}', 'logs.jsonl', 96 * 1024 ** 2);
  const info = wrap => ({kind:'jsonl',records:2,badCount:0,commentCount:0,
    root:{type:wrap ? 'array' : 'object',childCount:wrap ? 2 : 1,path:[]}});
  doc.source = new IndexedDataSource((op, id, {wrap}) => {
    assert.equal(op,'info');
    calls.push(wrap);
    return new Promise(resolve => { finish = () => resolve(info(wrap)); });
  }, 'indexed-logs', info(true));
  api.add(doc); api.activateDoc(doc.id);
  const set = (id,checked) => {
    const toggle = elements.get(id);
    toggle.checked = checked;
    toggle.listeners.get('change')({target:toggle});
  };
  const open = () => elements.get('settingsBtn').click();
  const close = () => elements.get('settingsClose').click();
  const wrap = checked => set('optSettingsJsonlArray',checked);
  const strict = checked => set('optStrictJsonl',checked);
  open(); wrap(false); wrap(true); close();
  assert.deepEqual(calls,[]);
  open(); wrap(false); strict(true); strict(false); strict(true);
  assert.deepEqual(calls,[]);
  close();
  assert.deepEqual(calls,[false]);
  open(); wrap(true); close();
  assert.deepEqual(calls,[false]);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls,[false,true]);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(doc.source.wrap,true);
});


test('editing updates search source, undo restores the original and shortcuts stay opt-in', async () => {
  const {api,elements,keyListeners}=reader();
  const doc=api.buildDoc('{"old":1}', 'edit.json',9); api.add(doc); api.activateDoc(doc.id);
  const root=elements.get('tree').firstElementChild;
  api.beginNodeEdit(root);
  elements.get('valueEditType').value='object'; elements.get('valueEditText').value='{"new":2}';
  api.applyNodeEdit(); assert.equal(doc.parsed.new,2); assert.equal(doc.dirty,true);
  await api.searchTree('new'); assert.equal(elements.get('searchCount').textContent,'1 / 1');
  elements.get('undoEditBtn').listeners.get('click')(); assert.equal(doc.parsed.old,1); assert.equal(doc.dirty,false);
  const viewport=elements.get('viewport');
  const press=key=>keyListeners.get('keydown')({key,target:viewport,preventDefault(){}});
  press('i'); assert.equal(elements.get('viewer').classList.contains('editing'),false);
  api.configure({vimEditing:true}); press('i'); assert.equal(elements.get('viewer').classList.contains('editing'),true);
  assert.equal(elements.get('editModeStatus').hidden,false);
  assert.equal(elements.get('toast').textContent,'已进入编辑模式');
  press('Escape'); assert.equal(elements.get('viewer').classList.contains('editing'),false);
  assert.equal(elements.get('editModeStatus').hidden,true);
  assert.equal(elements.get('toast').textContent,'已返回阅读模式');
});


test('IDE scope guide ends at the opening bracket and skips zero-width caps', () => {
  const {api,elements} = reader();
  api.configure({viewMode:'ide'});
  const text = '{\n  "engines": {\n    "node": ">=26"\n  }\n}';
  const doc = api.buildDoc(text,'package.json',text.length);
  api.add(doc); api.activateDoc(doc.id);
  const input = elements.get('ideInput');
  const lines = elements.get('ideLines');
  input.setSelectionRange(text.indexOf('"node"'),text.indexOf('"node"'));
  input.listeners.get('select')();
  const cap = lines.querySelectorAll('.ide-scope-cap')[0];
  assert.equal(cap.parentElement,lines.children[1].children[1]);
  assert.equal(cap.style['--scope-indent'],'2');
  assert.equal(cap.style['--scope-width'],'11');
  input.setSelectionRange(0,0);
  input.listeners.get('select')();
  assert.equal(lines.querySelectorAll('.ide-scope-cap').length,0);
});

test('IDE settings, search, manual switching and edits share the active revision', async () => {
  const {api,elements,keyListeners}=reader();
  api.configure({viewMode:'auto'});
  const doc=api.buildDoc('{"count":1,"message":"hello"}','simple.json',30);
  api.add(doc);api.activateDoc(doc.id);
  assert.equal(elements.get('ideView').hidden,false);
  assert.equal(elements.get('viewport').hidden,true);
  await api.searchTree('hello');
  assert.equal(elements.get('searchCount').textContent,'1 / 1');
  assert.equal(elements.get('ideLines').querySelectorAll('.current-match').length,1);
  elements.get('switchViewBtn').listeners.get('click')();
  assert.equal(elements.get('ideView').hidden,true);
  api.beginNodeEdit(elements.get('tree').firstElementChild);
  elements.get('valueEditType').value='object'; elements.get('valueEditText').value='{"count":2}';api.applyNodeEdit();
  elements.get('switchViewBtn').listeners.get('click')();
  assert.equal(elements.get('ideView').hidden,false);
  assert.equal(doc.parsed.count,2);
  elements.get('undoEditBtn').listeners.get('click')();
  await api.searchTree('hello');
  assert.equal(elements.get('searchCount').textContent,'1 / 1');
  doc.size=65*1024*1024;api.activateDoc(doc.id);
  assert.equal(elements.get('ideView').hidden,true);
  assert.equal(elements.get('switchViewBtn').disabled,true);
  keyListeners.get('keydown')({key:'F6',ctrlKey:true,shiftKey:true,target:elements.get('viewport'),preventDefault(){}});
  assert.equal(elements.get('toast').textContent,'大文件仅支持树形视图');
  assert.equal(elements.get('ideView').hidden,true);
});

test('ordinary documents retain more than 50 undo and redo steps until a large revision is recorded', () => {
  const {api, elements} = reader();
  api.configure({viewMode:'ide', largeFileThresholdMiB:32});
  const doc = api.buildDoc('0', 'history.json', 1);
  api.add(doc);
  api.activateDoc(doc.id);
  for(let n = 1; n <= 60; n++) api.handleIdeInput(String(n));
  for(let n = 59; n >= 0; n--){
    elements.get('undoEditBtn').click();
    assert.equal(doc.text, String(n));
  }
  for(let n = 1; n <= 60; n++){
    elements.get('redoEditBtn').click();
    assert.equal(doc.text, String(n));
  }
  doc.editedSize = 32 * 1024 * 1024;
  api.handleIdeInput('61');
  assert.equal(doc.editHistory.length, 61);
  doc.editedSize = 32 * 1024 * 1024 + 1;
  api.handleIdeInput('62');
  assert.equal(doc.editHistory.length, 50);
});

test('IDE typing groups keep the starting revision and allow redo', () => {
  const {api,elements,keyListeners} = reader();
  api.configure({viewMode:'ide'});
  const original = '{"text":""}';
  const doc = api.buildDoc(original,'typing.json',original.length);
  api.add(doc); api.activateDoc(doc.id);
  const input = elements.get('ideInput');
  for(let count = 1; count <= 15; count++){
    input.value = JSON.stringify({text:'a'.repeat(count)});
    input.listeners.get('input')({target:input,inputType:'insertText'});
  }
  assert.equal(doc.editHistory.length,1);
  input.value = '{"text":"中文🧪"}';
  input.listeners.get('input')({target:input,inputType:'insertText'});
  const finished = doc.text;
  const bytes = Buffer.byteLength(finished);
  const railMeta = () => elements.get('fileRail').querySelectorAll('.file-tab-meta')[0].textContent;
  assert.ok(elements.get('fileSub').textContent.startsWith(`${bytes} B ·`));
  assert.ok(railMeta().endsWith(`${bytes} B`));
  const keydown = (key, extra = {}) => keyListeners.get('keydown')({
    key, target:input, ctrlKey:true, preventDefault(){}, ...extra
  });
  keydown('z');
  assert.equal(doc.text,original);
  assert.ok(railMeta().endsWith(`${Buffer.byteLength(original)} B`));
  keydown('y');
  assert.equal(doc.text,finished);
  assert.ok(railMeta().endsWith(`${bytes} B`));
  keydown('z');
  input.value = '{"text":"b"}';
  input.listeners.get('input')({target:input,inputType:'insertText'});
  keydown('z',{shiftKey:true});
  assert.equal(doc.text,'{"text":"b"}');
});

test('IDE drafts survive invalid syntax and file switches, formatting and zoom remain undoable and scoped', async () => {
  const {api,elements,keyListeners}=reader();api.configure({viewMode:'ide'});
  const doc=api.buildDoc('{"count":1}','edit.json',11);api.add(doc);api.activateDoc(doc.id);
  const input=elements.get('ideInput');input.value='{"count":';
  input.listeners.get('input')({target:input});
  assert.equal(doc.dirty,true);assert.ok(doc.ideError);assert.equal(doc.parsed.count,1);
  elements.get('switchViewBtn').click();assert.equal(elements.get('ideView').hidden,false);
  const other=api.buildDoc('{}','other.json',2);api.add(other);api.activateDoc(other.id);api.activateDoc(doc.id);
  assert.equal(input.value,'{"count":');
  input.value='{"count":2}';input.listeners.get('input')({target:input});assert.equal(doc.parsed.count,2);assert.equal(doc.ideError,'');
  api.formatIde();assert.equal(input.value,'{\n  "count": 2\n}\n');
  elements.get('undoEditBtn').click();assert.equal(input.value,'{"count":2}');
  const key=keyListeners.get('keydown');key({key:'=',ctrlKey:true,target:input,preventDefault(){}});assert.equal(doc.ideZoom,110);
  key({key:'0',ctrlKey:true,target:input,preventDefault(){}});assert.equal(doc.ideZoom,100);
  await api.searchTree('count');assert.equal(elements.get('searchCount').textContent,'1 / 1');
  elements.get('switchViewBtn').click();assert.equal(elements.get('ideView').hidden,true);assert.equal(doc.parsed.count,2);
});

test('JSONL first-record editing preserves later records and undo restores original text', () => {
  const {api,elements}=reader(); api.configure({jsonlWrapArray:false});
  const text='{"x":1}\n{"x":2}\n'; const doc=api.buildDoc(text,'rows.jsonl',20); api.add(doc); api.activateDoc(doc.id);
  api.beginNodeEdit(elements.get('tree').firstElementChild);
  elements.get('valueEditType').value='object';elements.get('valueEditText').value='{"x":9}';api.applyNodeEdit();
  assert.equal(doc.records[0].x,9);assert.equal(doc.records[1].x,2);
  assert.deepEqual(JSON.parse(doc.text.split('\n')[1]),{x:2});
  elements.get('undoEditBtn').listeners.get('click')();assert.equal(doc.text,text);
});

test('save shortcut writes the active revision and undo remains dirty relative to saved content', async () => {
  const writes = [];
  const {api, elements, keyListeners} = reader(new Map(), {
    desktop:true, guardEditedClose:async()=>{}, updateDocumentMenu(){},
    saveNativeDocument:async(...args)=>{ writes.push(args); }
  });
  api.configure({viewMode:'ide'});
  const doc = api.buildDoc('{"n":1}', 'save.json', 7); doc.path='C:\\save.json';
  api.add(doc); api.activateDoc(doc.id);
  api.applyIdeChange('{"n":2}');
  let prevented = false;
  keyListeners.get('keydown')({key:'s',ctrlKey:true,target:elements.get('ideInput'),preventDefault(){prevented=true;}});
  await new Promise(resolve=>setImmediate(resolve));
  assert(prevented); assert.deepEqual(writes[0], [doc.path, '{"n":2}', '{"n":1}']);
  assert.equal(doc.dirty,false); assert.equal(elements.get('saveBtn').disabled,true);
  elements.get('undoEditBtn').click(); assert.equal(doc.text,'{"n":1}'); assert.equal(doc.dirty,true);
  elements.get('redoEditBtn').click(); assert.equal(doc.text,'{"n":2}'); assert.equal(doc.dirty,false);
  elements.get('undoEditBtn').click();
  await api.saveCurrentDocument(); assert.equal(writes[1][2],'{"n":2}'); assert.equal(doc.dirty,false);
});

test('saving keeps later edits dirty, prevents overlapping writes, and preserves dirty state on errors', async () => {
  let release, fail = false, calls = 0;
  const {api} = reader(new Map(), {
    desktop:true, guardEditedClose:async()=>{}, updateDocumentMenu(){},
    saveNativeDocument:async()=>{ calls++; if(fail) throw new Error('disk error'); await new Promise(resolve=>{release=resolve;}); }
  });
  api.configure({viewMode:'ide'});
  const doc=api.buildDoc('{"n":1}','save.json',7);doc.path='C:\\save.json';api.add(doc);api.activateDoc(doc.id);
  api.applyIdeChange('{"n":2}');
  const pending=api.saveCurrentDocument(); await api.saveCurrentDocument(); assert.equal(calls,1);
  api.applyIdeChange('{"n":3}'); release(); await pending;
  assert.equal(doc.dirty,true); assert.equal(doc.diskText,'{"n":2}');
  fail=true; await api.saveCurrentDocument(); assert.equal(doc.dirty,true); assert.equal(doc.saving,false);
  api.applyIdeChange('{'); await api.saveCurrentDocument(); assert.equal(calls,2);
});

test('IDEA shortcuts format, switch documents and open settings while respecting modal and text input focus', async () => {
  const {api,elements,keyListeners} = reader();
  api.configure({viewMode:'ide'});
  const first=api.buildDoc('{"n":1}','first.json',7), second=api.buildDoc('{}','second.json',2);
  api.add(first);api.add(second);api.activateDoc(first.id);
  const press = (key, extra={}) => keyListeners.get('keydown')({key,target:elements.get('ideInput'),preventDefault(){},...extra});
  press('l',{ctrlKey:true,altKey:true}); assert.equal(elements.get('ideInput').value,'{\n  "n": 1\n}\n');
  press('ArrowRight',{altKey:true}); assert.equal(api.state().activeDocId,second.id);
  press('ArrowLeft',{altKey:true}); assert.equal(api.state().activeDocId,first.id);
  const textField={closest:selector=>selector.includes('input,textarea') ? {} : null};
  press('ArrowRight',{altKey:true,target:textField}); assert.equal(api.state().activeDocId,first.id);
  press('s',{ctrlKey:true,altKey:true}); assert(elements.get('settingsMask').classList.contains('open'));
  press('ArrowRight',{altKey:true}); assert.equal(api.state().activeDocId,first.id);
  elements.get('settingsClose').click();
  press('ArrowRight',{altKey:true,isComposing:true}); assert.equal(api.state().activeDocId,first.id);
  api.activateDoc(second.id);
  press('F4',{ctrlKey:true}); assert.equal(api.state().activeDocId,first.id);
});

test('opt-in Vim keys navigate visible nodes, fold branches, and resume on the canvas after search', async () => {
  const {api,elements,keyListeners,flush} = reader();
  const raw = '{"branch":{"hitOne":1},"hitTwo":2}';
  const doc = api.buildDoc(raw,'vim.json',raw.length);
  api.configure({defaultLevels:1}); api.add(doc); api.activateDoc(doc.id);
  await flush();
  const tree = elements.get('tree'), viewport = elements.get('viewport');
  const selected = () => tree.querySelectorAll('.selected-node')[0]?.dataset.path;
  const press = (key, extra = {}) => {
    let handled = false;
    keyListeners.get('keydown')({key,target:viewport,preventDefault(){ handled = true; },...extra});
    return handled;
  };
  assert.equal(press('j'),false);
  elements.get('optVimEditing').checked = true;
  elements.get('optVimEditing').listeners.get('change')({target:elements.get('optVimEditing')});
  assert.equal(press('j'),true); assert.equal(selected(),'$.branch');
  assert(!tree.classList.contains('show-node-selection'));
  const outline = elements.get('optNodeSelectionStyle');
  outline.listeners.get('change')({target:{checked:true}});
  assert(tree.classList.contains('show-node-selection'));
  outline.listeners.get('change')({target:{checked:false}});
  assert(!tree.classList.contains('show-node-selection'));
  assert.equal(selected(),'$.branch');
  press('l'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(selected(),'$.branch.hitOne');
  press('h'); assert.equal(selected(),'$.branch');
  press('z'); press('c'); press('j'); assert.equal(selected(),'$.hitTwo');
  press('k'); assert.equal(selected(),'$.branch');
  press('g'); press('g'); assert.equal(selected(),'$');
  press('G'); assert.equal(selected(),'$.hitTwo');
  press('z'); press('Shift',{shiftKey:true}); press('M',{shiftKey:true});
  assert.equal(selected(),'$');
  assert.equal(tree.firstElementChild.classList.contains('open'),false);

  let canvasFocused = false;
  viewport.focus = () => { canvasFocused = true; };
  press('/'); assert.equal(elements.get('findPanel').hidden,false);
  await api.searchTree('hit'); assert.equal(selected(),'$.branch.hitOne');
  elements.get('closeFindBtn').click(); assert.equal(canvasFocused,true);
  press('n'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(selected(),'$.hitTwo');
  press('N'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(selected(),'$.branch.hitOne');
  assert.equal(press('j',{isComposing:true}),false);
  assert.equal(press('r',{target:elements.get('quickSearchInput')}),false);
  press('r'); assert.equal(elements.get('valueEditDialog').open,true);
});

test('new topics stay untyped through draft restore and can gain an explicit or structural type', async () => {
  const storage = new Map();
  const {api, elements, flush} = reader(storage);
  const tree = elements.get('tree');
  const badge = node => node._card.querySelectorAll('.badge')[0].textContent;
  const add = node => node._card.children.find(child => child.className === 'topic-add').click();
  const selected = () => tree.querySelectorAll('.selected-node')[0];
  elements.get('newDocBtn').click();
  await flush();
  add(tree.firstElementChild);
  await flush();
  assert.equal(badge(selected()), '未指定类型');
  const reopened = reader(storage);
  await reopened.flush();
  const restoredChild = reopened.elements.get('tree').querySelectorAll('.tree-node')[1];
  assert.equal(badge(restoredChild), '未指定类型');

  api.beginNodeEdit(selected());
  const type = elements.get('valueEditType');
  assert.equal(type.value, '');
  assert.equal(elements.get('valueEditText').value, '');
  assert.throws(() => api.applyNodeEdit(), /请选择值类型/);
  type.value = 'object';
  type.listeners.get('change')({target:type});
  api.applyNodeEdit();
  await flush();
  assert.equal(badge(selected()), 'Object · 0');
  elements.get('undoEditBtn').click();
  await flush();
  assert.equal(badge(selected()), '未指定类型');

  add(selected());
  await flush();
  assert.equal(badge(tree.querySelectorAll('.tree-node')[1]), 'Object · 1');
  assert.equal(badge(selected()), '未指定类型');
});

test('existing JSON files can enter design mode while the larger files remain editable normally', async () => {
  const {api,elements,storage,flush} = reader();
  const tree = elements.get('tree'), mode = elements.get('designModeBtn'), limit = elements.get('optDesignLimit');
  const existing = api.buildDoc('{"old":1}', 'existing.json', 9);
  const boundary = api.buildDoc('{}', 'boundary.json', 8 * 1024 ** 2);
  const large = api.buildDoc('{}', 'large.json', 32 * 1024 ** 2);
  for(const doc of [existing,boundary,large]) api.add(doc);
  api.activateDoc(existing.id);
  mode.click();
  await flush();
  assert.equal(existing.design,true);
  assert.equal(elements.get('viewer').classList.contains('designing'),true);
  assert.equal(elements.get('editModeBtn').hidden,true);
  tree.firstElementChild._card.children.find(child => child.className === 'topic-add').click();
  await flush();
  assert.deepEqual(JSON.parse(existing.text),{old:1,子主题:{}});
  mode.click();
  await flush();
  assert.equal(existing.design,false);
  assert.equal(elements.get('editModeBtn').disabled,false);
  assert.ok([...storage.keys()].some(key => key.startsWith('json-atlas_design-draft_v1:')));

  api.activateDoc(boundary.id);
  assert.equal(mode.disabled,true);
  assert.equal(elements.get('editModeBtn').disabled,false);
  limit.value = '16';
  limit.listeners.get('change')();
  assert.equal(mode.disabled,false);
  mode.click();
  assert.equal(boundary.design,true);
  limit.value = '8';
  limit.listeners.get('change')();
  assert.equal(boundary.design,false);
  assert.equal(mode.disabled,true);
  limit.value = '64';
  limit.listeners.get('change')();
  assert.equal(limit.value,'32');
  api.activateDoc(large.id);
  assert.equal(mode.disabled,true);
  assert.equal(elements.get('editModeBtn').disabled,false);
});

test('blank documents edit typed values and manipulate array elements on the canvas', async () => {
  const {api,elements,keyListeners,flush} = reader();
  elements.get('newDocBtn').click();
  await flush();
  const tree = elements.get('tree');
  const selected = () => tree.querySelectorAll('.selected-node')[0];
  const onCard = node => ({closest: selector => ({'.node-card':{closest:() => node}, '.tree-node':node})[selector]});
  const input = elements.get('valueEditText'), type = elements.get('valueEditType');
  const edit = (nextType, value) => {
    type.value = nextType;
    type.listeners.get('change')({target:type});
    if(value !== undefined) input.value = value;
    elements.get('valueEditForm').listeners.get('submit')({preventDefault(){}});
    assert.equal(elements.get('valueEditError').textContent,'');
  };
  const press = key => keyListeners.get('keydown')({key,target:elements.get('viewport'),preventDefault(){}});
  const openMenu = node => tree.listeners.get('contextmenu')({
    target:onCard(node), preventDefault(){}, stopPropagation(){}, clientX:100, clientY:100
  });
  const parsed = () => JSON.parse(api.state().doc.text);

  selected()._card.children.find(child => child.className === 'topic-add').click();
  await flush();
  tree.listeners.get('dblclick')({target:onCard(selected())});
  assert.equal(elements.get('designTopicDialog').open,true);
  elements.get('designTopicCancel').click();
  elements.get('undoEditBtn').click();
  await flush();
  const doubleClick = elements.get('optTopicDoubleClick');
  doubleClick.listeners.get('change')({target:{value:'value'}});

  openMenu(selected());
  elements.get('ctxTopicValue').click();
  assert.equal(elements.get('valueEditDialog').open,true);
  edit('array');
  await flush();
  assert.deepEqual(parsed(),[]);

  selected()._card.children.find(child => child.className === 'topic-add').click();
  await flush();
  assert.deepEqual(parsed(),[null]);
  assert.equal(selected().dataset.path,'$[0]');
  tree.listeners.get('dblclick')({target:onCard(selected())});
  assert.equal(elements.get('valueEditDialog').open,true);
  edit('number','42');
  await flush();
  assert.deepEqual(parsed(),[42]);
  assert.equal(selected().dataset.path,'$[0]');

  press('Enter');
  await flush();
  assert.equal(selected().dataset.path,'$[1]');
  openMenu(selected());
  assert.equal(elements.get('ctxTopicRename').disabled,true);
  elements.get('ctxTopicValue').click();
  edit('object','{"nested":{"deep":true}}');
  await flush();
  await api.expandOne(selected());
  assert.equal(selected().classList.contains('open'),true);
  api.selectCopyNode(tree.querySelectorAll('.tree-node').find(node => node.dataset.path === '$[0]'));
  press('Delete');
  await flush();
  assert.deepEqual(parsed(),[{nested:{deep:true}}]);
  assert.equal(tree.querySelectorAll('.tree-node.open').some(node => node.dataset.path === '$[0]'),true);
  elements.get('undoEditBtn').click();
  await flush();
  assert.deepEqual(parsed(),[42,{nested:{deep:true}}]);
  assert.equal(tree.querySelectorAll('.tree-node.open').some(node => node.dataset.path === '$[1]'),true);
});

test('Vim commands in blank documents add, rename, delete and undo topics', async () => {
  const {api,elements,keyListeners,flush} = reader();
  api.configure({vimEditing:true});
  elements.get('newDocBtn').click(); await flush();
  const press = key => keyListeners.get('keydown')({key,target:elements.get('viewport'),preventDefault(){}});
  const submit = async name => {
    elements.get('designTopicName').value = name;
    elements.get('designTopicForm').listeners.get('submit')({preventDefault(){}});
    await flush();
  };
  press('a'); await submit('first');
  press('o'); await submit('second');
  press('i'); await submit('renamed');
  press('d'); press('Escape'); press('d');
  assert.equal(Object.hasOwn(api.state().doc.parsed,'renamed'),true);
  press('d'); await flush();
  assert.equal(Object.hasOwn(api.state().doc.parsed,'renamed'),false);
  press('u'); await flush();
  assert.equal(Object.hasOwn(api.state().doc.parsed,'renamed'),true);
});

test('tree folding and undo shortcuts preserve ordinary text editing', async () => {
  const {api,elements,keyListeners}=reader();
  const doc=api.buildDoc('{"a":1}','tree.json',7);api.add(doc);api.activateDoc(doc.id);
  elements.get('tree').firstElementChild.isConnected=true;
  elements.get('tree').querySelector=()=>null;
  const press=(key,extra={})=>keyListeners.get('keydown')({key,target:elements.get('viewport'),preventDefault(){},...extra});
  press('+',{code:'NumpadAdd',ctrlKey:true,shiftKey:true});await new Promise(resolve=>setImmediate(resolve));
  assert(elements.get('tree').firstElementChild.classList.contains('open'));
  press('-',{code:'NumpadSubtract',ctrlKey:true,shiftKey:true});assert(!elements.get('tree').firstElementChild.classList.contains('open'));
  api.beginNodeEdit(elements.get('tree').firstElementChild);
  elements.get('valueEditType').value='object';elements.get('valueEditText').value='{"b":2}';api.applyNodeEdit();
  press('z',{ctrlKey:true,target:{closest:()=>({})}});assert.equal(doc.parsed.b,2);
  press('z',{ctrlKey:true});assert.equal(doc.parsed.a,1);
});

test('macOS hints and shortcuts use Command and platform specific settings and tab keys', () => {
  const {api,elements,keyListeners}=reader(new Map(),{navigator:{platform:'MacIntel'}});
  assert.equal(elements.get('openShortcutModifier').textContent,'⌘');
  assert.equal(elements.get('findShortcutLabel').textContent,'⌘+F');
  assert.equal(elements.get('saveBtn').title,'保存修改（⌘+S）');
  assert(!elements.get('shortcutHelp').children.some(el=>el.children[0]?.textContent.includes('Ctrl')));
  const first=api.buildDoc('{}','first.json',2),second=api.buildDoc('{}','second.json',2);
  api.add(first);api.add(second);api.activateDoc(first.id);
  const press=(key,extra={})=>keyListeners.get('keydown')({key,target:elements.get('viewport'),preventDefault(){},...extra});
  press('}',{code:'BracketRight',metaKey:true,shiftKey:true});assert.equal(api.state().activeDocId,second.id);
  press(',',{metaKey:true});assert(elements.get('settingsMask').classList.contains('open'));
});

function pastedReader(extra = {}) {
  return reader(new Map(), {
    desktop:true, URL, updateDocumentMenu(){}, guardEditedClose:async()=>{},
    Worker:class {
      terminate() {}
      postMessage(payload, transfer) {
        assert.equal(payload.file, undefined);
        assert.deepEqual([...transfer], [payload.bytes]);
        const text = new TextDecoder().decode(payload.bytes);
        this.onmessage({data:{result:parseDocument(text,payload.name),text:payload.keepText ? text : null}});
      }
    }, ...extra
  });
}

test('pasting JSON and JSONL creates distinct unsaved documents and retains original text on desktop', async () => {
  const {api,elements} = pastedReader();
  const text = '{ "a": 1 }';
  await api.openPastedText(text);
  const first = api.state().doc;
  assert.equal(first.text,text); assert.equal(first.temporary,true); assert.equal(first.dirty,true);
  assert.equal(first.path,null); assert.equal(elements.get('saveBtn').disabled,false);
  await api.openPastedText(text);
  assert.equal(api.allDocs().length,2); assert.notEqual(api.state().doc.name,first.name);
  await api.openPastedText('{"a":1}\n{"a":2}\n');
  assert.equal(api.state().doc.kind,'jsonl'); assert.match(api.state().doc.name,/\.jsonl$/);
  assert.equal(api.state().doc.records.length,2);
  await api.openPastedText('  '); await api.openPastedText('not JSON');
  assert.equal(api.allDocs().length,3);
  api.configure({viewMode:'ide'}); api.activateDoc(first.id);
  api.handleIdeInput('{"a":2}'); elements.get('undoEditBtn').click();
  assert.equal(first.text,text); assert.equal(first.dirty,true,'undo must not mark an unsaved temporary file as saved');
});

test('temporary first save cancellation/failure retains state, successful save binds path and later saves write there', async () => {
  let outcome = null; const copies=[], writes=[];
  const {api,elements,storage} = pastedReader({
    saveDocumentCopy:async(...args)=>{ copies.push(args); if(outcome instanceof Error) throw outcome; return outcome; },
    saveNativeDocument:async(...args)=>writes.push(args)
  });
  api.configure({reopenLast:true,viewMode:'ide'});
  await api.openPastedText('{"a":1}'); const doc=api.state().doc;
  await api.saveCurrentDocument(); assert.equal(doc.temporary,true); assert.equal(doc.path,null); assert.equal(doc.dirty,true);
  outcome = new Error('write failed'); await api.saveCurrentDocument();
  assert.equal(doc.path,null); assert.equal(doc.dirty,true); assert.equal(doc.saving,false);
  outcome = 'C:\\saved\\clipboard.json'; await api.saveCurrentDocument();
  assert.equal(doc.path,outcome); assert.equal(doc.name,'clipboard.json'); assert.equal(doc.temporary,false); assert.equal(doc.dirty,false);
  assert.equal(doc.diskText,'{"a":1}'); assert.equal(doc.identity,outcome.toLowerCase());
  assert.equal(copies[2][0],'未命名-1.json');
  assert([...storage.values()].some(value=>value.includes('clipboard.json')));
  api.handleIdeInput('{"a":2}'); await api.saveCurrentDocument();
  assert.deepEqual(writes[0],[outcome,'{"a":2}','{"a":1}']);
  assert.equal(copies.length,3); assert.equal(doc.dirty,false);
  assert.equal(elements.get('fileName').title,outcome);
});

test('paste shortcut preserves text controls and dialogs without actively reading the clipboard', async () => {
  let reads=0;
  const {api,elements,keyListeners} = pastedReader({navigator:{platform:'Win32',clipboard:{readText:async()=>{reads++;throw new Error('must not request clipboard permission')}}}});
  const paste=keyListeners.get('paste'); let prevented=false;
  const event=target=>({target,clipboardData:{getData:()=>'{"a":1}'},preventDefault(){prevented=true;}});
  paste(event({closest:()=>({})}));
  assert.equal(prevented,false); assert.equal(api.allDocs().length,0);
  elements.get('valueEditDialog').showModal();
  paste(event({closest:()=>null})); assert.equal(prevented,false);
  elements.get('valueEditDialog').close();
  paste(event({closest:()=>null}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(prevented,true); assert.equal(api.allDocs().length,1); assert.equal(reads,0);
});

test('IDE fold icon visibility is optional, immediate and retained after reopening settings and restart', () => {
  const {elements,storage,keyListeners} = reader();
  assert.equal(elements.get('ideView').classList.contains('ide-fold-always-visible'),false);
  const toggle=elements.get('optIdeFoldAlwaysVisible');
  toggle.checked=true;toggle.listeners.get('change')({target:toggle});
  assert.equal(elements.get('ideView').classList.contains('ide-fold-always-visible'),true);
  keyListeners.get('keydown')({key:'s',ctrlKey:true,altKey:true,preventDefault(){}});
  assert.equal(toggle.checked,true);
  const restarted=reader(storage);
  assert.equal(restarted.elements.get('ideView').classList.contains('ide-fold-always-visible'),true);
  const restored=restarted.elements.get('optIdeFoldAlwaysVisible');
  restored.checked=false;restored.listeners.get('change')({target:restored});
  assert.equal(restarted.elements.get('ideView').classList.contains('ide-fold-always-visible'),false);
});

test('top tabs reuse open file rows and toolbar preferences restore on restart', () => {
  const hoverTimers = new Map();
  const {api,elements,storage} = reader(new Map(), {
    setTimeout(callback, delay){
      if(delay === 0 || delay === 80) return setTimeout(callback, delay);
      const token = Symbol();
      hoverTimers.set(token, {callback, delay});
      return token;
    },
    clearTimeout(token){
      hoverTimers.delete(token);
    }
  });
  const doc = api.buildDoc('{"a":1}', 'example.json', 7);
  api.add(doc);
  api.activateDoc(doc.id);
  const rail = elements.get('fileRail');
  const row = rail.querySelectorAll('.file-slot.active')[0];
  const add = rail.querySelectorAll('.rail-add')[0];
  const list = rail.querySelectorAll('.rail-list')[0];
  const set = (id, property, value) => {
    const control = elements.get(id);
    control[property] = value;
    control.listeners.get('change')({target:control});
  };

  elements.get('settingsBtn').click();
  assert.equal(elements.get('optToolbarReveal').disabled, true);
  set('optRailStyle', 'value', 'tabs');
  assert(rail.classList.contains('rail-tabs'));
  assert.equal(rail.parentElement, elements.get('viewer'));
  assert.equal(rail.querySelectorAll('.file-slot.active')[0], row);
  assert.equal(row.querySelectorAll('.file-tab-select')[0].tabIndex, 0);
  assert.equal(add.parentElement, rail);

  set('optToolbarCollapsed', 'checked', true);
  assert.equal(elements.get('optToolbarReveal').disabled, false);
  set('optToolbarReveal', 'value', 'button');
  const isOpen = () => elements.get('toolbarDock').dataset.open === 'true';
  const reveal = elements.get('toolbarRevealBtn');
  assert.equal(elements.get('optToolbarHoverDelay').disabled, true);
  assert.equal(isOpen(), false);
  reveal.listeners.get('pointerenter')({pointerType:'mouse'});
  assert.equal(isOpen(), false);
  reveal.click();
  assert.equal(isOpen(), true);
  reveal.click();
  assert.equal(isOpen(), false);

  const restarted = reader(storage).elements;
  restarted.get('settingsBtn').click();
  assert.equal(restarted.get('optRailStyle').value, 'tabs');
  assert.equal(restarted.get('optToolbarCollapsed').checked, true);
  assert.equal(restarted.get('optToolbarReveal').value, 'button');
  assert.equal(restarted.get('toolbarDock').dataset.open, 'false');

  set('optRailStyle', 'value', 'dial');
  assert.equal(rail.parentElement, elements.get('viewerBody'));
  assert(rail.classList.contains('rail-dial'));
  assert.equal(rail.querySelectorAll('.file-slot.active')[0], row);
  assert.equal(add.parentElement, list);
  set('optToolbarReveal', 'value', 'hover');
  assert.equal(elements.get('optToolbarHoverDelay').value, '2');
  assert.equal(elements.get('optToolbarHoverDelay').disabled, false);
  const dock = elements.get('toolbarDock');
  const move = elements.get('viewer').listeners.get('pointermove');
  move({pointerType:'mouse',clientY:76});
  assert(dock.classList.contains('toolbar-hover-near'));
  move({pointerType:'mouse',clientY:102});
  assert.equal(dock.classList.contains('toolbar-hover-near'), false);
  reveal.listeners.get('pointerenter')({pointerType:'mouse'});
  assert.equal(isOpen(), false);
  assert([...hoverTimers.values()].some(timer => timer.delay === 2000));
  reveal.listeners.get('pointerleave')();
  assert(![...hoverTimers.values()].some(timer => timer.delay === 2000));
  set('optToolbarHoverDelay', 'valueAsNumber', 1.4);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).toolbarHoverDelay, 1.4);
  reveal.listeners.get('pointerenter')({pointerType:'mouse'});
  const hover = [...hoverTimers.values()].find(timer => timer.delay === 1400);
  assert(hover);
  hover.callback();
  assert.equal(isOpen(), true);
  assert.equal(elements.get('optToolbarCollapseDelay').value, '0.5');
  dock.listeners.get('pointerleave')();
  assert.equal(isOpen(), true);
  const collapse = [...hoverTimers.values()].find(timer => timer.delay === 500);
  assert(collapse);
  dock.listeners.get('pointerenter')();
  assert(![...hoverTimers.values()].includes(collapse));
  set('optToolbarCollapseDelay', 'valueAsNumber', 0.8);
  assert.equal(JSON.parse(storage.get('json-atlas_settings_v1')).toolbarCollapseDelay, 0.8);
  dock.listeners.get('pointerleave')();
  assert.equal(isOpen(), true);
  [...hoverTimers.values()].find(timer => timer.delay === 800).callback();
  assert.equal(isOpen(), false);
  set('optToolbarCollapsed', 'checked', false);
  assert.equal(reveal.hidden, true);
  assert.equal(isOpen(), true);
});

test('file bar context actions target the clicked file and confirm a batch before closing anything', async () => {
  const copied = [];
  const storage = new Map([['json-atlas_settings_v1', JSON.stringify({railStyle:'tabs'})]]);
  const {api,elements} = reader(storage, {
    navigator:{platform:'Win32',clipboard:{writeText:async value => copied.push(value)}}
  });
  const first = api.buildDoc('{}', 'first.json', 2);
  const edited = api.buildDoc('{}', 'edited.json', 2);
  const last = api.buildDoc('{}', 'last.json', 2);
  first.path = 'D:/data/first.json';
  edited.dirty = true;
  for(const doc of [first, edited, last]) api.add(doc);
  api.activateDoc(last.id);
  const rail = elements.get('fileRail');
  const menu = elements.get('fileTabMenu');
  const openMenu = doc => {
    const slot = rail.querySelectorAll('.file-slot').find(item => item.dataset.id === doc.id);
    slot.listeners.get('contextmenu')({clientX:70,clientY:80,preventDefault(){},stopPropagation(){}});
    assert.equal(menu.style.display, 'block');
  };
  openMenu(first);
  assert.equal(api.state().doc, last);
  assert.equal(elements.get('fileTabCloseAfter').textContent, '关闭右侧文件');
  await elements.get('fileTabCopyPath').listeners.get('click')();
  assert.deepEqual(copied, ['D:/data/first.json']);

  openMenu(last);
  assert.equal(elements.get('fileTabCloseAfter').disabled, true);
  assert.equal(elements.get('fileTabCopyPath').disabled, true);
  await elements.get('fileTabCopyName').listeners.get('click')();
  assert.deepEqual(copied, ['D:/data/first.json', 'last.json']);

  openMenu(first);
  elements.get('fileTabCloseAfter').click();
  assert.equal(elements.get('discardEditDialog').open, true);
  elements.get('discardEditCancel').click();
  await Promise.resolve();
  assert.deepEqual(Array.from(api.allDocs()), [first, edited, last]);

  openMenu(first);
  elements.get('fileTabCloseAfter').click();
  elements.get('discardEditConfirm').click();
  await Promise.resolve();
  assert.deepEqual(Array.from(api.allDocs()), [first]);
  assert.equal(api.state().doc, first);

  api.add(edited);
  api.activateDoc(edited.id);
  openMenu(edited);
  elements.get('fileTabCloseSaved').click();
  assert.deepEqual(Array.from(api.allDocs()), [edited]);
  assert.equal(elements.get('discardEditDialog').open, false);
  assert.equal(edited.dirty, true);

  const style = elements.get('optRailStyle');
  style.value = 'default';
  style.listeners.get('change')();
  openMenu(edited);
  assert(rail.classList.contains('rail-menu-open'));
  rail.listeners.get('pointerleave')({relatedTarget:menu});
  assert.equal(menu.style.display, 'block');
  menu.listeners.get('pointerleave')({relatedTarget:rail});
  assert.equal(menu.style.display, 'block');
  menu.listeners.get('pointerleave')({relatedTarget:elements.get('viewport')});
  assert.equal(menu.style.display, 'none');
  assert.equal(rail.classList.contains('rail-menu-open'), false);
});

test('copy path works on leaf nodes and copies the exact encoded JSON path', async () => {
  const copied=[];
  const {api,elements}=reader(new Map(),{
    navigator:{platform:'Win32',clipboard:{writeText:async text=>copied.push(text)}}
  });
  const json='{"a.b":1,"键名":{"constructor":"自有字段"}}';
  const doc=api.buildDoc(json,'path.json',json.length);api.add(doc);api.activateDoc(doc.id);
  Object.assign(elements.get('ctxMenu'),{offsetWidth:160,offsetHeight:220});
  const root=elements.get('tree').firstElementChild; await root._ensureChildren();
  const leaf=elements.get('tree').querySelectorAll('.tree-node').find(node=>node.dataset.path==='$["a.b"]');
  assert(leaf);
  elements.get('tree').listeners.get('contextmenu')({target:{closest:()=>({closest:()=>leaf})},clientX:20,clientY:20,preventDefault(){},stopPropagation(){}});
  assert.equal(elements.get('ctxCopyPath').disabled,false);
  assert.equal(elements.get('ctxMenu').style.left,'20px');
  await elements.get('ctxCopyPath').listeners.get('click')();
  assert.deepEqual(copied,['$["a.b"]']);
  const nodes = () => elements.get('tree').querySelectorAll('.tree-node');
  await nodes().find(node => node.dataset.path === '$["键名"]')._ensureChildren();
  const constructor = nodes().find(node => node.dataset.path === '$["键名"].constructor');
  constructor._card.listeners.get('mouseenter')();
  assert.equal(elements.get('pathText').textContent, '路径：$["键名"].constructor');
  assert.equal(valueAt(doc.parsed, constructor._path), '自有字段');
  assert.throws(() => valueAt({'键名':{}}, constructor._path), /节点已不存在/);
  elements.get('tree').listeners.get('contextmenu')({target:{closest:()=>({closest:()=>constructor})},clientX:20,clientY:20,preventDefault(){},stopPropagation(){}});
  await elements.get('ctxCopyPath').listeners.get('click')();
  assert.deepEqual(copied,['$["a.b"]','$["键名"].constructor']);
});

test('selecting a card enables Ctrl+C for its full contents, without stealing ordinary text copy', async () => {
  const copied=[];let textSelected=false;
  const {api,elements,keyListeners}=reader(new Map(),{
    navigator:{platform:'Win32',clipboard:{writeText:async text=>copied.push(text)}},
    window:{innerWidth:1440,innerHeight:900,addEventListener(){},getSelection:()=>({isCollapsed:!textSelected})}
  });
  const doc=api.buildDoc('{"text":"hello","number":42}','copy.json',28);api.add(doc);api.activateDoc(doc.id);
  const root=elements.get('tree').firstElementChild;await root._ensureChildren();
  const leaf=elements.get('tree').querySelectorAll('.tree-node').find(node=>node.dataset.path==='$.text');
  const target=new Element();
  target.closest=selector=>selector==='.tree-node'?leaf:selector==='.node-card'?target:null;
  elements.get('tree').listeners.get('pointerdown')({target});
  assert(leaf.classList.contains('selected-node'));
  const press=(extra={})=>{let prevented=false;keyListeners.get('keydown')({key:'c',ctrlKey:true,target:elements.get('viewport'),preventDefault(){prevented=true;},...extra});return prevented;};
  assert.equal(press(),true);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(copied,['hello']);
  assert.equal(press({target:{closest:()=>({})}}),false);
  textSelected=true;assert.equal(press(),false);textSelected=false;
  assert.equal(press({isComposing:true}),false);assert.equal(press({shiftKey:true}),false);
  elements.get('valueEditDialog').showModal();assert.equal(press(),false);elements.get('valueEditDialog').close();
  api.selectCopyNode(root);assert.equal(leaf.classList.contains('selected-node'),false);
  assert.equal(press(),true);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(JSON.parse(copied[1]),{text:'hello',number:42});
  api.selectCopyNode(null);assert.equal(press(),false);
  assert.equal(copied.length,2);
});

test('pending node copies cannot publish content after switching documents', async () => {
  const copied=[];let finish;
  const {api,elements,keyListeners}=reader(new Map(),{navigator:{platform:'Win32',clipboard:{writeText:async text=>copied.push(text)}}});
  const first=api.buildDoc('{}','first.json',2),second=api.buildDoc('{}','second.json',2);
  api.add(first);api.add(second);api.activateDoc(first.id);
  const node=elements.get('tree').firstElementChild;
  node._source.getText=()=>new Promise(resolve=>{finish=resolve;});api.selectCopyNode(node);
  let prevented=false;keyListeners.get('keydown')({key:'c',ctrlKey:true,target:elements.get('viewport'),preventDefault(){prevented=true;}});
  assert.equal(prevented,true);api.activateDoc(second.id);finish('{}');await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(copied,[]);assert(!node.classList.contains('selected-node'));
});
