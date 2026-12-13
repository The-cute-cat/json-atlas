import { copyFile } from 'node:fs/promises';

const workspace = new URL('../', import.meta.url);
const extension = new URL('extensions/vscode/', workspace);
const output = new URL('dist/vscode/', workspace);

await Promise.all([
  ...['package.json', 'package.nls.json', 'package.nls.zh-cn.json', 'extension.cjs', 'README.md', 'CHANGELOG.md',
    'atlas-icon-theme.json', 'generic-file.svg', 'generic-folder.svg'].map(file =>
    copyFile(new URL(file, extension), new URL(file, output))),
  copyFile(new URL('LICENSE', workspace), new URL('LICENSE', output)),
  copyFile(new URL('assets/app-icon.png', workspace), new URL('icon.png', output)),
  ...['atlas-file-icon.svg', 'atlas-file-icon-jsonl.svg', 'atlas-file-icon-ndjson.svg', 'atlas-file-icon-jsonlines.svg'].map(file =>
    copyFile(new URL(`src/assets/${file}`, workspace), new URL(file, output)))
]);
