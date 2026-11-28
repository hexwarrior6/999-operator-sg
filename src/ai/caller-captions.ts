export function createCallerCaptions(
  preview: (text: string) => void,
  commit: (text: string) => void,
  reducedMotion = () => false,
) {
  let target = '';
  let shown = '';
  let complete = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    target = '';
    shown = '';
    complete = false;
    preview('');
  }

  function finish() {
    const line = target;
    clear();
    if (line) commit(line);
  }

  function advance() {
    timer = undefined;
    const words = [...target.matchAll(/\S+(?=\s|$)/g)];
    if (!complete && !/\s$/.test(target)) words.pop();
    const next = words.find(word => word.index + word[0].length > shown.length);
    if (next) {
      shown = target.slice(0, next.index + next[0].length);
      preview(shown);
    }
    if (complete && shown.length >= target.length) {
      finish();
    } else if (next) {
      timer = setTimeout(advance, 125);
    }
  }

  return {
    update(text: string, final = false) {
      target = final ? text.trim() : text.trimStart();
      complete = final;
      if (!target.startsWith(shown)) shown = '';
      if (reducedMotion()) {
        if (final) finish();
        return;
      }
      if (!timer) advance();
    },
    next() {
      if (complete) finish();
      else clear();
    },
    clear,
  };
}
