const LANGUAGE_KEY = 'json-atlas_language_v1';
const DEFAULT_LANGUAGE = 'en';

export function normalizeLanguage(value) {
  return value === 'zh-CN' ? 'zh-CN' : DEFAULT_LANGUAGE;
}

export function saveLanguage(value, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(LANGUAGE_KEY, normalizeLanguage(value));
    return true;
  } catch {
    return false;
  }
}

function detectLanguage(localeSource) {
  const preferences = localeSource?.languages?.length ? localeSource.languages : [localeSource?.language];
  for (const preference of preferences) {
    try {
      const locale = new Intl.Locale(preference);
      if (locale.language === 'en') return 'en';
      if (locale.language === 'zh' && locale.maximize().script === 'Hans') return 'zh-CN';
    } catch { /* Ignore unavailable or malformed locale tags. */ }
  }
  return DEFAULT_LANGUAGE;
}

export function resolveInterfaceLanguage(storage, localeSource = globalThis.navigator) {
  try {
    storage ??= globalThis.localStorage;
    const saved = storage.getItem(LANGUAGE_KEY);
    if (saved === 'en' || saved === 'zh-CN') return saved;
  } catch { return detectLanguage(localeSource); }

  const language = detectLanguage(localeSource);
  saveLanguage(language, storage);
  return language;
}
