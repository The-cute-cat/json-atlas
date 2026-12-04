import { setLanguage, t } from './i18n.js';
import { parseDocument, MAX_FILE_BYTES } from './data.js';
import { generateModel } from './model-export.js';

function checkFilePrefix(bytes){
  const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 4096));
  const startsWith = (...signature) => signature.every((byte, i) => prefix[i] === byte);
  if(startsWith(0xff, 0xfe) || startsWith(0xfe, 0xff)){
    throw new Error(t('文件使用 UTF-16 编码，请转换为 UTF-8 后打开'));
  }
  if(prefix.includes(0) || startsWith(0xff, 0xd8, 0xff) || startsWith(0x89, 0x50, 0x4e, 0x47)
    || startsWith(0x50, 0x4b, 3, 4) || startsWith(0x50, 0x4b, 5, 6)
    || startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)){
    throw new Error(t('文件内容疑似二进制数据，无法作为 JSON 或 JSONL 打开'));
  }
}

self.onmessage = async ({ data }) => {
  if(data === 'continue') return;
  setLanguage(data.language);
  try {
    if(data.modelExport){
      self.postMessage({model:generateModel(JSON.parse(data.text.replace(/^\uFEFF/, '')), data.modelExport)});
      return;
    }
    if (data.size > MAX_FILE_BYTES) throw new Error(t('当前版本支持最大 256 MiB 的文件'));
    checkFilePrefix(data.bytes);
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: data.nativeFile }).decode(data.bytes);
    } catch {
      throw new Error(t('文件不是有效 UTF-8'));
    }
    const result = parseDocument(text, data.name);
    // A single structured clone of a large array can stall the reader even
    // though parsing ran off-thread. Each message gives input a chance to run.
    for(const field of ['parsed', 'records', 'bad']){
      const values = result[field];
      if(!Array.isArray(values) || values.length <= 2048) continue;
      result[field] = [];
      for(let offset = 0; offset < values.length; offset += 2048){
        const received = new Promise(resolve => self.addEventListener('message', resolve, { once:true }));
        self.postMessage({ field, chunk: values.slice(offset, offset + 2048) });
        await received;
      }
    }
    self.postMessage({ result, text: data.keepText ? text : null });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
