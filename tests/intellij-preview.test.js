import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('IntelliJ bridge forwards a chunked UTF-8 file and acknowledges clipboard results', async () => {
  const source = await readFile(new URL('../extensions/intellij/src/main/resources/intellij-preview.js', import.meta.url), 'utf8');
  const messages = [];
  let ready = false, clipboard, settingsOpened = false;
  const window = {postMessage: message => messages.push(message)};
  runInNewContext(source.replace('__HOST_THEME__', 'dark')
    .replace('__READY_QUERY__', 'notifyReady()')
    .replace('__SETTINGS_QUERY__', 'openSettings()')
    .replace('__COPY_QUERY__', 'copyText(event.text, copied, failed)'), {
    window, atob, TextDecoder,
    notifyReady: () => { ready = true; },
    openSettings: () => { settingsOpened = true; },
    copyText: (value, copied, failed) => {
      clipboard = value;
      if (value) copied();
      else failed();
    }
  });
  assert.equal(window.jsonAtlasPreviewHost.theme, 'dark');
  window.jsonAtlasPreviewHost.postMessage({type:'ready'});
  assert.equal(ready, true);

  const contents = Buffer.from('{"用户":"雪"}\n');
  const receiver = window.jsonAtlasReceive;
  receiver.begin(Buffer.from('示例.jsonl').toString('base64'), contents.length);
  receiver.append(contents.subarray(0, 4).toString('base64'));
  receiver.append(contents.subarray(4).toString('base64'));
  receiver.end();
  assert.equal(messages[0].name, '示例.jsonl');
  assert.deepEqual(Buffer.from(new Uint8Array(messages[0].bytes)), contents);

  window.jsonAtlasPreviewHost.postMessage({type:'copy', id:3, text:'$.node'});
  assert.equal(clipboard, '$.node');
  assert.equal(messages[1].id, 3);
  assert.equal(messages[1].ok, true);
  window.jsonAtlasPreviewHost.postMessage({type:'copy', id:4, text:''});
  assert.equal(messages[2].ok, false);
  const value = '{"theme":"dark"}';
  window.jsonAtlasPreviewHost.postMessage({type:'openSettings'});
  assert.equal(settingsOpened, true);
  receiver.settings(Buffer.from(value).toString('base64'));
  assert.equal(messages[3].type, 'settings');
  assert.equal(messages[3].value, value);
});
