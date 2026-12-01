// Tap-to-gloss: wraps known words in a sentence so tapping shows reading and meaning.
// Glosses come with each question: { t: surface form, d: dictionary form, r: reading, m: meaning }.

import { esc } from './util.js';

const registry = new Map();
let seq = 0;
export const resetGlosses = () => { registry.clear(); seq = 0; };
export const getGloss = id => registry.get(String(id));

function register(g, from) {
  const id = String(++seq);
  registry.set(id, { ...g, from });
  return id;
}

// Returns HTML. Longest matches win; each gloss may match several times.
export function glossText(text, glosses, from, enabled = true) {
  const s = String(text ?? '');
  if (!enabled || !glosses || !glosses.length) return esc(s);
  const list = glosses.filter(g => g.t).slice().sort((a, b) => b.t.length - a.t.length);
  const marks = new Array(s.length).fill(null);
  for (const g of list) {
    let i = s.indexOf(g.t);
    while (i !== -1) {
      let free = true;
      for (let j = i; j < i + g.t.length; j++) if (marks[j]) { free = false; break; }
      if (free) { marks[i] = { g, len: g.t.length }; for (let j = i + 1; j < i + g.t.length; j++) marks[j] = 'x'; }
      i = s.indexOf(g.t, i + 1);
    }
  }
  let out = '';
  for (let i = 0; i < s.length;) {
    const m = marks[i];
    if (m && m !== 'x') {
      const id = register(m.g, from);
      out += `<span class="gw" role="button" tabindex="0" data-a="gloss" data-v="${id}">${esc(s.slice(i, i + m.len))}</span>`;
      i += m.len;
    } else { out += esc(s[i]); i++; }
  }
  return out;
}

// A single word button (used in the explanation's word list).
export function glossWord(g, from, label) {
  const id = register(g, from);
  return `<span class="gw" role="button" tabindex="0" data-a="gloss" data-v="${id}">${esc(label ?? g.d ?? g.t)}</span>`;
}
