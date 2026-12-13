import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';

const hostSource = await readFile(new URL('../extensions/vscode/extension.cjs', import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const manifest = require('../extensions/vscode/package.json');

test('VS Code preview opens beside the source, bounds file reads, and acknowledges clipboard writes', async () => {
  const uri = {scheme:'file', path:'/sample.jsonl', fsPath:'/sample.jsonl'};
  const calls = [], replies = [];
  let statSize = 12;
  let provider, command, receive;
  let configurationChanged;
  const native = new Map([['theme', 'light']]);
  const legacy = new Map([['previewSettings', '{"theme":"dark","jsonlWrapArray":false,"indexBase":99}']]);
  const vscode = {
    FileType:{File:1},
    env:{language:'en', clipboard:{
      writeText:async text => { calls.push(['copy', text]); }
    }},
    ConfigurationTarget:{Global:1},
    workspace:{
      getConfiguration: () => ({
        get: key => native.get(key),
        inspect: key => ({globalValue:native.get(key)}),
        update: async (key, value) => native.set(key, value)
      }),
      onDidChangeConfiguration: fn => { configurationChanged = fn; return {dispose(){}}; },
      fs:{
      stat:async () => ({type:1, size:statSize}),
      readFile:async () => {
        calls.push(['read']);
        return new Uint8Array([9, 123, 125, 9]).subarray(1, 3);
      }
    }},
    window:{registerCustomEditorProvider(_name, value){ provider = value; }},
    commands:{
      registerCommand(_name, callback){ command = callback; },
      executeCommand:async (...args) => { calls.push(args); }
    },
    ViewColumn:{Beside:-2}
  };
  const module = {exports:{}};
  runInNewContext(hostSource, {module, require(name){
    if(name === 'vscode') return vscode;
    if(name === './package.json') return manifest;
    if(name === 'node:fs/promises') return {readFile:async () => '<head></head><script type="module">test</script>'};
    return require(name);
  }});
  module.exports.activate({extensionPath:'test', subscriptions:[], globalState:{
    get: key => legacy.get(key),
    update: async (key, value) => legacy.set(key, value)
  }});
  await command(uri);
  assert.deepEqual(calls.shift(), ['vscode.openWith', uri, 'jsonAtlas.preview', -2]);
  assert.equal(manifest.contributes.menus['editor/title/context'][0].command, 'jsonAtlas.openPreview');
  const tabUri = {scheme:'file', path:'/another.json', fsPath:'/another.json'};
  await command(tabUri, {groupId:1,editorIndex:2});
  assert.deepEqual(calls.shift(), ['vscode.openWith', tabUri, 'jsonAtlas.preview', -2]);
  const doc = provider.openCustomDocument(uri);
  const webview = {
    onDidReceiveMessage(fn){ receive = fn; return {dispose(){}}; },
    postMessage:async reply => { replies.push(reply); }
  };
  await provider.resolveCustomEditor(doc, {webview, onDidDispose(){}}, {});
  assert.match(webview.html, /default-src 'none'; script-src 'nonce-([^']+)'.*<script type="module" nonce="\1">/);
  assert.match(webview.html, /name="json-atlas-host-language" content="en"/);
  vscode.env.language = 'zh-cn';
  await provider.resolveCustomEditor(doc, {webview, onDidDispose(){}}, {});
  assert.match(webview.html, /name="json-atlas-host-language" content="zh-CN"/);
  vscode.env.language = 'en';

  statSize = 32 * 1024 ** 2 + 1;
  await receive({type:'ready'});
  assert.deepEqual(JSON.parse(replies.shift().value), {theme:'light',jsonlWrapArray:false});
  assert.match(replies.shift().text, /32 MiB.*desktop app.*disk indexing/i);
  assert.equal(legacy.get('previewSettings'), undefined);
  assert.deepEqual(calls, []);
  statSize = 2;
  await receive({type:'ready'});
  const saved = replies.shift();
  assert.equal(saved.type, 'settings');
  assert.deepEqual([...new Uint8Array(replies.shift().bytes)], [123, 125]);
  native.set('theme', 'dark');
  configurationChanged({affectsConfiguration: () => true});
  await Promise.resolve();
  assert.equal(JSON.parse(replies.shift().value).theme, 'dark');
  await receive({type:'copy', id:4, text:'$[0].score'});
  assert.deepEqual(calls, [['read'], ['copy', '$[0].score']]);
  assert.equal(replies[0].id, 4);
  assert.equal(replies[0].ok, true);
  await receive({type:'openSettings'});
  assert.deepEqual(calls.at(-1), ['workbench.action.openSettings', '@ext:The-cute-cat.json-atlas-local']);
});
