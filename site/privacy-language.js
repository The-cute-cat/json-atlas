import { resolveInterfaceLanguage } from './interface-language.js';

const chinese = document.getElementById('chinese');
const english = document.getElementById('english');
const switchLink = document.getElementById('privacy-language-link');
const description = document.querySelector('meta[name="description"]');
const labels = Array.from(document.querySelectorAll('[data-english-label]'), element => ({
  element,
  chinese: element.textContent,
  english: element.dataset.englishLabel
}));
const preferredLanguage = resolveInterfaceLanguage();

function showPolicy() {
  const anchor = location.hash.slice(1);
  const englishSelected = anchor === english.id || (anchor !== chinese.id && preferredLanguage === 'en');
  const active = englishSelected ? english : chinese;
  const other = englishSelected ? chinese : english;

  active.hidden = false;
  other.hidden = true;
  document.documentElement.lang = active.lang;
  document.title = `${active.querySelector('h1').textContent} · JSON Atlas`;
  description.content = active.dataset.description;

  switchLink.href = `#${other.id}`;
  switchLink.lang = other.lang;
  switchLink.textContent = englishSelected ? '简体中文' : 'English';
  for (const label of labels) {
    label.element.textContent = englishSelected ? label.english : label.chinese;
  }
}

showPolicy();
window.addEventListener('hashchange', () => {
  if (location.hash !== '#main') showPolicy();
});
