import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import kotlin from 'highlight.js/lib/languages/kotlin';
import typescript from 'highlight.js/lib/languages/typescript';
import csharp from 'highlight.js/lib/languages/csharp';
import python from 'highlight.js/lib/languages/python';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';

for(const [name, grammar] of Object.entries({java, kotlin, typescript, csharp, python, go, rust})){
  hljs.registerLanguage(name, grammar);
}

export function highlightModelCode(source, language){
  return hljs.highlight(source, {language}).value;
}
