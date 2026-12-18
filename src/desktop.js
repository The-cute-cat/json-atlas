import { isTauri, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { getLanguage, nativeErrorMessage } from './i18n.js';
import { IndexedDataSource } from './large-files.js';

export const desktop = isTauri();
let themeUpdate = Promise.resolve();
export function updateWindowTheme(theme, resolved) {
  if(!desktop) return;
  themeUpdate = themeUpdate.then(async () => {
    const nativeTheme = theme === 'system' ? null : theme;
    const applied = await invoke('sync_menu_theme', { dark: resolved === 'dark', theme: nativeTheme });
    if (!applied) await getCurrentWebviewWindow().setTheme(nativeTheme);
  }).catch(console.error);
}
let menuUpdate = Promise.resolve();
let menuLanguageSet = false;
export function updateDocumentMenu(items) {
  if(!desktop) return;
  menuUpdate = menuUpdate.then(async () => {
    if (!menuLanguageSet && getLanguage() === 'en') {
      try {
        await invoke('use_english_menu');
        menuLanguageSet = true;
      } catch (error) {
        console.error(error);
      }
    }
    await invoke('sync_document_menu', { items });
  }).catch(console.error);
}
function invokeDocument(command, args) {
  return invoke(command, args).catch(error => {
    throw new Error(nativeErrorMessage(error), { cause: error });
  });
}
export const readNativeFile = (path, maxBytes) => invokeDocument('read_document', { path, maxBytes });
export const readResourceUsage = () => invokeDocument('resource_usage');
export const selectIndexCacheParent = () => invokeDocument('select_index_cache_parent');
export const maintainIndexCache = (action, paths = [], destination = null, policy = null) =>
  invokeDocument('maintain_index_cache', { action, paths, destination, policy });
export const selectNativeFiles = () => invokeDocument('select_documents');
export const restartApplication = () => invoke('restart_application');
export const linuxUpdateAssets = version => invoke('linux_update_assets', { version });
export const openReleasePage = (download = null) => invoke('open_release_page', {
  version: download?.version ?? null,
  asset: download?.asset ?? null
});
export const saveDocumentCopy = (name, text, originalPath, protectedPaths = [], codeExtension) =>
  invokeDocument('save_document_copy', { name, text, originalPath, protectedPaths, codeExtension });
export const saveNativeDocument = (path, text, expectedText) => invokeDocument('save_document', { path, text, expectedText });
export async function guardEditedClose(hasChanges, prepareClose, saveSession, closeBlocked = () => false, finishClose = () => {}) {
  const window = getCurrentWebviewWindow();
  await window.onCloseRequested(async event => {
    if(closeBlocked()){ event.preventDefault(); return; }
    saveSession();
    if (!hasChanges()) { finishClose(); return; }
    event.preventDefault();
    if (await prepareClose()) {
      saveSession();
      finishClose();
      await window.destroy();
    }
  });
}
const indexRequest = (op, id, args = {}, path = null) => invokeDocument('indexed_document', { op, id, args, path });
// Unlike randomUUID, getRandomValues is available even on a custom WebView scheme.
const indexId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2, '0')).join('');
export const statNativeFile = path => indexRequest('stat', indexId(), {}, path);
export async function openIndexedFile(file, { signal, progress = () => {}, verifying = () => {}, wrap, strict, reuse = true, verifyFirst = false, lazyPage }) {
  const id = indexId();
  signal.throwIfAborted();
  const unlisten = await listen('index-progress', event => {
    if (event.payload.id !== id) return;
    // Retry after the first checkpoint if cancellation raced job registration.
    if (signal.aborted) indexRequest('cancel', id).catch(console.error);
    else if(event.payload.phase === 'verify') verifying();
    else progress(event.payload.bytes);
  });
  const cancel = () => indexRequest('cancel', id).catch(console.error);
  // Invoke open first: the native command registers cancellation before working.
  let opening;
  try {
    signal.throwIfAborted();
    opening = indexRequest('open', id, { wrap, strict, reuse, verifyFirst, ...(lazyPage ? {lazyPage} : {}) }, file.path);
    signal.addEventListener('abort', cancel, { once: true });
    const info = await opening;
    if (signal.aborted) { await indexRequest('close', id); signal.throwIfAborted(); }
    return new IndexedDataSource(indexRequest, id, info, wrap);
  } catch (error) {
    if (signal.aborted) signal.throwIfAborted();
    throw error;
  } finally { unlisten(); signal.removeEventListener('abort', cancel); }
}
export function updateWindowTitle(name) {
  if (desktop) invoke('set_document_title', { name: name || null }).catch(console.error);
}

export async function connectDesktop(openPaths, reportError, onAction) {
  if (!desktop) return;
  // Listen before draining: requests arriving during frontend startup remain queued.
  let queue = Promise.resolve();
  const drain = () => {
    queue = queue.then(async () => {
      const paths = await invoke('take_open_requests');
      if (paths.length) openPaths(paths).catch(reportError);
    }).catch(reportError);
    return queue;
  };
  await listen('open-files-pending', drain);
  await listen('desktop-action', event => onAction?.(event.payload));
  await getCurrentWebviewWindow().onDragDropEvent(event => {
    if (event.payload.type === 'drop') openPaths(event.payload.paths).catch(reportError);
  });
  await drain();
}
