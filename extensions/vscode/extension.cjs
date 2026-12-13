const { randomBytes } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { basename, join } = require('node:path');
const vscode = require('vscode');
const manifest = require('./package.json');
const schema = manifest.contributes.configuration.properties;

const viewType = 'jsonAtlas.preview';
const supported = /\.(json|jsonl|ndjson|jsonlines)$/i;
const maxBytes = 32 * 1024 ** 2;
const settingsKey = 'previewSettings';
const settingNames = Object.keys(schema).map(key => key.slice('jsonAtlas.'.length));
const localFile = uri => uri?.scheme === 'file' && supported.test(uri.path);
const hostLanguage = () => /^zh(?:-hans(?:-[a-z]{2})?|-(?:cn|sg))?$/i.test(vscode.env.language) ? 'zh-CN' : 'en';
const message = (english, chinese) => hostLanguage() === 'zh-CN' ? chinese : english;

function renderPreview(html) {
  const nonce = randomBytes(18).toString('base64');
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; worker-src data:; img-src data:; style-src 'unsafe-inline';`;
  return html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="json-atlas-host-language" content="${hostLanguage()}">`)
    .replace('<script type="module">', `<script type="module" nonce="${nonce}">`);
}

async function fileMessage(uri) {
  const stat = await vscode.workspace.fs.stat(uri);
  if (!(stat.type & vscode.FileType.File)) throw new Error(message('Choose a JSON file.', '请选择 JSON 文件。'));
  const tooLarge = () => new Error(message(
    'This preview supports files up to 32 MiB. Open larger files in the JSON Atlas desktop app, which supports disk indexing.',
    '此预览支持最大 32 MiB 的文件。较大的文件可用支持磁盘索引的 JSON Atlas 桌面版打开。'
  ));
  if (stat.size > maxBytes) throw tooLarge();
  const data = await vscode.workspace.fs.readFile(uri);
  if (data.byteLength > maxBytes) throw tooLarge();
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return { type:'file', name:basename(uri.fsPath), bytes };
}

async function migrateSettings(context) {
  const legacy = context.globalState.get(settingsKey);
  if (typeof legacy !== 'string') return;
  let saved;
  try { saved = JSON.parse(legacy); } catch { return; }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
  const config = vscode.workspace.getConfiguration('jsonAtlas');
  for (const name of settingNames) {
    const value = saved[name];
    const entry = schema[`jsonAtlas.${name}`];
    if (config.inspect(name)?.globalValue !== undefined) continue;
    const valid = entry.enum ? entry.enum.includes(value) : entry.type === 'array'
      ? Array.isArray(value) && value.every(item => entry.items.properties.id.enum.includes(item?.id) && typeof item.enabled === 'boolean')
      : typeof value === entry.type;
    if (valid) await config.update(name, value, vscode.ConfigurationTarget.Global);
  }
  await context.globalState.update(settingsKey, undefined);
}

function activate(context) {
  const migration = migrateSettings(context).catch(error => console.warn(`${manifest.displayName} settings migration failed`, error));
  const provider = {
    openCustomDocument(uri) {
      if (!localFile(uri)) throw new Error(message('Choose a local JSON or JSON Lines file.', '请选择本地 JSON 或 JSON Lines 文件。'));
      return { uri, dispose() {} };
    },
    async resolveCustomEditor(doc, panel, token) {
      const html = await readFile(join(context.extensionPath, 'preview.html'), 'utf8');
      if (token.isCancellationRequested) return;
      const view = panel.webview;
      view.options = { enableScripts:true, localResourceRoots:[] };
      let disposed = false;
      let ready = false;
      async function sendSettings() {
        await migration;
        if (!ready || disposed) return;
        const config = vscode.workspace.getConfiguration('jsonAtlas', doc.uri);
        const settings = Object.fromEntries(settingNames.map(name => [name, config.get(name)]));
        await view.postMessage({type:'settings', value:JSON.stringify(settings)});
      }
      const configuration = vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('jsonAtlas', doc.uri)) void sendSettings();
      });
      const listener = view.onDidReceiveMessage(async event => {
        if (event?.type === 'ready') {
          ready = true;
          let reply;
          try {
            reply = await fileMessage(doc.uri);
          } catch (error) {
            reply = { type:'error', text:error.message };
          }
          await sendSettings();
          if (!disposed) await view.postMessage(reply);
        } else if (event?.type === 'openSettings') {
          await vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${manifest.publisher}.${manifest.name}`);
        } else if (event?.type === 'copy' && typeof event.text === 'string' && Number.isSafeInteger(event.id)) {
          const ok = await vscode.env.clipboard.writeText(event.text).then(() => true, () => false);
          if (!disposed) await view.postMessage({ type:'copied', id:event.id, ok });
        }
      });
      panel.onDidDispose(() => {
        disposed = true;
        configuration.dispose();
        listener.dispose();
      });
      view.html = renderPreview(html);
    }
  };
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(viewType, provider, {
      webviewOptions:{ retainContextWhenHidden:true }
    }),
    vscode.commands.registerCommand('jsonAtlas.openPreview', async uri => {
      const file = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!localFile(file)) {
        await vscode.window.showInformationMessage(message('Choose a local JSON or JSON Lines file.', '请选择本地 JSON 或 JSON Lines 文件。'));
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', file, viewType, vscode.ViewColumn.Beside);
    })
  );
}

module.exports = { activate };
