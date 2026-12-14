import english from './locales/en.json' with { type: 'json' };
import { normalizeLanguage, resolveInterfaceLanguage } from './interface-language.js';

export { normalizeLanguage, saveLanguage } from './interface-language.js';

let language = normalizeLanguage();

export function getLanguage() {
  return language;
}

export function setLanguage(value) {
  language = normalizeLanguage(value);
}

export function t(source, ...values) {
  const translation = language === 'en' && Object.hasOwn(english, source) ? english[source] : source;
  if (!values.length) return translation;
  let index = 0;
  return translation.replaceAll('{}', () => String(values[index++]));
}

export function nativeErrorMessage(error) {
  if (language === 'zh-CN' && typeof error?.messageZhCn === 'string') return error.messageZhCn;
  return typeof error?.message === 'string' ? error.message : String(error);
}

export function msg(parts, ...values) {
  return t(parts.join('{}'), ...values);
}

// Translate the bundled shell before the reader creates user data or saves DOM references.
export function initializeLanguage(document, storage, localeSource = globalThis.navigator) {
  let preference = document.querySelector?.('meta[name="json-atlas-host-language"]')?.getAttribute('content');
  if (preference !== 'en' && preference !== 'zh-CN') {
    preference = resolveInterfaceLanguage(storage, localeSource);
  }
  setLanguage(preference);
  document.documentElement.lang = language;
  if (language !== 'en') return;

  const translateText = value => {
    const text = value.trim();
    return text ? value.replace(text, () => t(text)) : value;
  };
  const walker = document.createTreeWalker(document.body, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement.closest('script, style')) node.nodeValue = translateText(node.nodeValue);
  }
  for (const element of document.querySelectorAll('[title], [aria-label], [placeholder], [alt], meta[name="description"]')) {
    for (const attribute of ['title', 'aria-label', 'placeholder', 'alt', 'content']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, t(element.getAttribute(attribute)));
    }
  }
}
