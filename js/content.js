// Content packs (book data) and lookup tables.
// Packs come from data/sample.json (temporary, public) and from content/*.json in the private data repo.

export const W = {}, K = {}, G = {}, Q = {}, DAYS = {};
export let PACKS = [];          // all loaded packs
export let VISIBLE = [];        // packs shown in the app
export let COURSES = [];        // courses of visible packs
const wordWhere = new Map();    // surface or dictionary form -> first day id that has it

export const QTYPE = { blank: '문법형식 판단', star: '문장 만들기 (★)', passage: '글의 문법' };
export const gLabel = g => `${g.category}${String(g.number).padStart(2, '0')}. ${g.title}`;
export const dayLabel = d => `Day ${d.number}${d.part ? '-' + d.part : ''}`;

// Card kinds. fam groups the two directions of one item for notes.
export const KIND = {
  wj: { label: '단어 · 일본어 → 뜻', parts: ['후리가나', '뜻'], fam: 'w' },
  wk: { label: '단어 · 뜻 → 일본어', parts: ['일본어(표기)', '후리가나'], fam: 'w' },
  kj: { label: '한자 · 한자 → 읽기·뜻', parts: ['음독', '훈독', '뜻'], fam: 'k' },
  km: { label: '한자 · 뜻 → 한자', parts: ['한자(표기)', '음독', '훈독'], fam: 'k' },
  g: { label: '문법', parts: [], fam: 'g' },
};

export const ref = (kind, id) => ({ kind, id, key: kind + ':' + id });
export const refFromKey = key => { const i = key.indexOf(':'); return ref(key.slice(0, i), key.slice(i + 1)); };

export function cardsIn(day) {
  const r = [];
  (day.words || []).forEach(w => r.push(ref('wj', w.id), ref('wk', w.id)));
  (day.kanji || []).forEach(k => r.push(ref('kj', k.id), ref('km', k.id)));
  (day.grammar || []).forEach(g => r.push(ref('g', g.id)));
  return r;
}

export function setPacks(packs, packSettings) {
  PACKS = packs;
  const hasReal = packs.some(p => !p.temporary);
  VISIBLE = packs.filter(p => {
    const o = packSettings ? packSettings[p.packId] : undefined;
    return o === undefined ? !(p.temporary && hasReal) : o;
  });
  for (const t of [W, K, G, Q, DAYS]) for (const k of Object.keys(t)) delete t[k];
  wordWhere.clear();
  COURSES = [];
  for (const pack of VISIBLE) for (const c of pack.courses) {
    COURSES.push({ ...c, pack });
    for (const d of c.days) {
      DAYS[d.id] = { course: c, day: d, pack };
      (d.words || []).forEach(w => {
        if (!W[w.id]) W[w.id] = w;
        for (const f of [w.word, w.reading]) if (f && !wordWhere.has(f)) wordWhere.set(f, d.id);
      });
      (d.kanji || []).forEach(k => { K[k.id] = k; });
      (d.grammar || []).forEach(g => {
        G[g.id] = g;
        (g.questions || []).forEach(q => { Q[q.id] = { ...q, grammarId: g.id }; });
      });
    }
  }
}

export function isVisible(packId) { return VISIBLE.some(p => p.packId === packId); }

// Where a word from a question gloss sits in the word course (for "N3 단어 Day7").
export function wordLocation(gloss) {
  for (const f of [gloss.d, gloss.t]) {
    if (f && wordWhere.has(f)) {
      const id = wordWhere.get(f), e = DAYS[id];
      return { dayId: id, label: `${e.course.title} ${dayLabel(e.day)}` };
    }
  }
  return null;
}

export function itemTitle(r) {
  if (r.kind === 'g') return G[r.id] ? '문법 - ' + gLabel(G[r.id]) : r.id;
  if (r.kind === 'wj' || r.kind === 'wk') { const w = W[r.id]; return w ? `${w.word} (${w.reading}) · ${w.meaning}` : r.id; }
  const k = K[r.id]; return k ? `${k.character} · ${k.meaning}` : r.id;
}

// Earliest started day that contains a card, for links from the calendar.
export function locate(key) {
  const r = refFromKey(key);
  if (r.kind === 'g') return 'gram:' + r.id;
  for (const [id, entry] of Object.entries(DAYS)) if (cardsIn(entry.day).some(c => c.key === key)) return 'day:' + id;
  return null;
}
