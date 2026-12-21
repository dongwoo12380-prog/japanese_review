// Review session: queue, grading and the card / question screens.

import { esc, pill, now, fmtDate, daysUntil, shuffle, dayKey } from './util.js';
import { W, K, G, Q, KIND, QTYPE, gLabel, itemTitle, refFromKey } from './content.js';
import * as store from './store.js';
import { MAINT } from './schedule.js';
import { glossText, glossWord } from './gloss.js';

export let S = null;   // current session or null

function newCardState(item) {
  const q = item.qid ? Q[item.qid] : null;
  return { step: 'front', parts: [], hint: Math.floor(Math.random() * 100), order: q ? shuffle(q.choices.map((_, i) => i)) : null, picked: null, showExpl: false };
}

// dayId: review only that Day; omitted: everything due today.
export function start(dayId) {
  const queue = store.buildSession(dayId);
  // A Day-only session counts just its own cards; the all-in-one session continues today's count.
  S = { queue, idx: 0, correct: 0, wrong: 0, susp: [], reps: {}, info: '', bal: store.balancer(), dayId: dayId || null, toList: 0, hist: [], view: null,
    done0: dayId ? 0 : store.doneToday(), first0: dayId ? 0 : store.doneFirstToday() };
  if (queue.length) S.card = newCardState(queue[0]);
  savePending();
}

// 오답노트 다시 풀기: grammar questions only, no effect on the review schedule.
export function startPractice(qids) {
  const queue = qids.filter(id => Q[id]).map(qid => ({ uid: store.nextUid(), kind: 'g', id: Q[qid].grammarId, key: 'g:' + Q[qid].grammarId, rep: false, qid, practice: true }));
  S = { queue, idx: 0, correct: 0, wrong: 0, susp: [], reps: {}, info: '', practice: true, removed: 0, hist: [], view: null };
  if (queue.length) S.card = newCardState(queue[0]);
}

// 틀린 카드 넘겨보기: word/kanji cards from the wrong-card list, no effect on the review schedule.
export function startCardPractice(keys) {
  const queue = keys.filter(k => store.state.cards[k]).map(key => { const r = refFromKey(key); return { uid: store.nextUid(), kind: r.kind, id: r.id, key, rep: false, qid: null, practice: true }; });
  S = { queue, idx: 0, correct: 0, wrong: 0, susp: [], reps: {}, info: '', practice: true, cards: true, removed: 0, hist: [], view: null };
  if (queue.length) S.card = newCardState(queue[0]);
}
export function finishCardPractice(remove) {
  const item = S.queue[S.idx];
  if (remove) { store.clearWrongCard(item.key); S.correct++; S.removed++; } else S.wrong++;
  S.info = remove ? '틀린 카드 목록에서 뺐어요.' : '틀린 카드 목록에 그대로 두었어요.';
  remember(item, null, remove ? '외웠어요' : '아직');
  advance();
}

export function finishPractice(correct, remove) {
  const item = S.queue[S.idx];
  if (correct) { S.correct++; store.recordGood(item.qid); if (remove) { store.clearWrong(item.qid); S.removed++; } }
  else { S.wrong++; store.recordWrong(item.qid); }
  S.info = !correct ? '틀린 횟수에 더했어요. 오답노트에 그대로 있어요.' : remove ? '오답노트에서 뺐어요.' : '오답노트에 그대로 두었어요.';
  remember(item, null, correct ? '맞힘' : '틀림');
  advance();
}

export function close() { S = null; }

function savePending() {
  if (!S || S.practice) return;
  store.setPending(S.queue.slice(S.idx).filter(x => x.rep), S.dayId);
}
function advance() {
  if (!S.practice) store.markDone(S.queue[S.idx].rep);
  S.idx++;
  if (S.idx < S.queue.length) S.card = newCardState(S.queue[S.idx]);
  savePending();
}
function nextInfo(p) {
  if (p.suspended) return '6번 틀려서 보류함으로 옮겼어요';
  if (p.graduated && p.interval !== MAINT) return '졸업! 더 이상 복습에 나오지 않아요';
  if (p.graduated) return `마스터 · 다음 확인 ${fmtDate(p.due)} (${daysUntil(p.due)}일 뒤)`;
  return `다음 복습 ${fmtDate(p.due)} (${daysUntil(p.due)}일 뒤)`;
}

// ── Going back: every answered card is kept so it can be looked at again;
// the most recent one can be graded again (its records are put back first).

const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const put = (obj, k, v) => { if (v === undefined) delete obj[k]; else obj[k] = v; };
function snapshot(item) {
  const day = dayKey(now()), st = store.state;
  return { day, card: clone(st.cards[item.key]), wrongCard: clone(st.wrongCards[item.key]),
    wrongNote: item.qid ? clone(st.wrongNote[item.qid]) : undefined, goodQ: item.qid ? clone(st.goodQ[item.qid]) : undefined, log: clone(st.log[day]),
    done: clone(store.local.done), gCount: clone(store.local.gCount),
    S: { correct: S.correct, wrong: S.wrong, toList: S.toList || 0, susp: S.susp.length } };
}
function remember(item, snap, label) {
  S.hist.push({ idx: S.idx, card: { ...S.card }, snap, label, info: S.info });
  S.view = null;
}
export function nav(d) {
  if (!S || !S.hist.length) return;
  if (d < 0) S.view = S.view === null ? S.hist.length - 1 : Math.max(0, S.view - 1);
  else if (S.view !== null) S.view = S.view + 1 >= S.hist.length ? null : S.view + 1;
}
export function undoLast() {
  const h = S.hist[S.hist.length - 1];
  if (!h || !h.snap) return;
  const s = h.snap, item = S.queue[h.idx], st = store.state;
  put(st.cards, item.key, s.card);
  put(st.wrongCards, item.key, s.wrongCard);
  if (item.qid) { put(st.wrongNote, item.qid, s.wrongNote); put(st.goodQ, item.qid, s.goodQ); }
  put(st.log, s.day, s.log);
  store.local.done = s.done;
  store.local.gCount = s.gCount || {};
  Object.assign(S, { correct: s.S.correct, wrong: s.S.wrong, toList: s.S.toList, info: '' });
  S.susp.length = s.S.susp;
  S.hist.pop(); S.idx = h.idx; S.view = null;
  // Flash cards come back with the answer showing; grammar comes back with the picked choice.
  S.card = { ...h.card, showExpl: false, step: item.kind === 'g' ? h.card.step : 'back' };
  store.save(); store.saveLocal(); savePending();
}

const GRADE = { c: '○ 맞음', p: '△ 일부 틀림', w: '✕ 모름', k: '이미 앎' };

export function finishFlash(grade, parts) {
  const item = S.queue[S.idx], p = store.state.cards[item.key];
  if (!p) { advance(); return; }
  const snap = snapshot(item);
  parts.forEach(x => { p.wrongParts[x] = (p.wrongParts[x] || 0) + 1; });
  if (parts.length) p.lastWrong = parts; else if (grade === 'c' && !item.rep) p.lastWrong = [];
  let res = { p, nowSuspended: false };
  if (!item.rep) { res = store.gradeFlash(item.key, grade, S.bal); grade === 'w' || grade === 'p' ? S.wrong++ : S.correct++; }
  else store.save();
  if (res.nowSuspended) S.susp.push(item.key);
  // Each card appears once a day. Cards answered △ or ✕ go to the wrong-card list (약점 탭);
  // answering ○ later in review takes a card off that list.
  if (!item.rep) { if (grade === 'w' || grade === 'p') { store.recordWrongCard(item.key); S.toList++; } else store.clearWrongCard(item.key); }
  S.info = item.rep ? '다시 보기는 연습이라 일정이 바뀌지 않아요' : `${itemTitle(item).split(' · ')[0]} → ${nextInfo(p)}`;
  remember(item, snap, GRADE[grade] + (parts.length ? ` (${parts.join(', ')})` : ''));
  advance();
}

export function finishGrammar(correct, ease) {
  const item = S.queue[S.idx], p = store.state.cards[item.key];
  if (!p) { advance(); return; }
  const snap = snapshot(item);
  if (!item.rep) { store.gradeGrammar(item.key, correct, ease, item.qid, S.bal); correct ? S.correct++ : S.wrong++; }
  else { p.lastQ = item.qid; store.save(); }
  if (!correct) store.recordWrong(item.qid); else store.recordGood(item.qid);
  S.info = item.rep ? '다시 풀기는 연습이라 일정이 바뀌지 않아요' : `문법 ${gLabel(G[item.id])} → ${nextInfo(p)}`;
  remember(item, snap, correct ? `맞힘 · ${{ h: '어려움', n: '보통', e: '쉬움' }[ease] || ''}` : '틀림');
  advance();
}

export function wrongStep(grade, parts) {
  const item = S.queue[S.idx];
  if (item.rep) finishFlash(grade, parts);
  else Object.assign(S.card, { step: 'follow', grade, wrongParts: parts });
}

// ── Flash cards ─────────────────────────────

function flashFront(item, k) {
  if (item.kind === 'wj') return `<div class="big jp" style="font-size:clamp(40px,11vw,60px)">${esc(W[item.id].word)}</div>`;
  if (item.kind === 'wk') return `<div class="big ko">${esc(W[item.id].meaning)}</div>`;
  if (item.kind === 'kj') return `<div class="big jp" style="font-size:96px">${esc(K[item.id].character)}</div>`;
  const kj = K[item.id];
  let h = `<div class="big ko">${esc(kj.meaning)}</div>`;
  if ((kj.words || []).length) {
    const w = kj.words[k.hint % kj.words.length];
    h += `<div><div class="big jp" style="font-size:30px">${esc(w.word.split(kj.character).join('＿'))}</div>${w.maskedReading ? `<div class="muted jp">${esc(w.maskedReading)}</div>` : ''}</div>`;
  }
  return h;
}

function flashBack(item) {
  let h = '<div class="divider"></div>';
  if (item.kind === 'wj' || item.kind === 'wk') {
    const w = W[item.id];
    if (item.kind === 'wk') h += `<div class="big jp" style="font-size:46px">${esc(w.word)}</div>`;
    h += `<div class="jp reading">${esc(w.reading)}</div>`;
    if (item.kind === 'wj') h += `<div class="meaning-big">${esc(w.meaning)}</div>`;
    if (w.syn) h += `<div class="syn"><span class="syn-mark">≒</span> <span class="jp">${esc(w.syn.word)}</span> <span class="jp muted">${esc(w.syn.reading)}</span> <span>${esc(w.syn.meaning)}</span></div>`;
    if (w.example) h += `<div class="ex"><div class="jp">${esc(w.example.jp)}</div><div class="muted">${esc(w.example.ko)}</div></div>`;
  } else {
    const k = K[item.id];
    if (item.kind === 'km') h += `<div class="big jp" style="font-size:80px">${esc(k.character)}</div>`;
    h += `<dl class="kv"><dt>음독</dt><dd class="jp">${esc((k.onyomi || []).join('・') || '-')}</dd><dt>훈독</dt><dd class="jp">${esc((k.kunyomi || []).join('・') || '-')}</dd><dt>뜻</dt><dd>${esc([k.koreanReading, k.meaning].filter(Boolean).join(' · '))}</dd></dl>`;
    if ((k.words || []).length) h += `<div class="ex">${k.words.map(w => `<div class="jp">${esc(w.word)}　${esc(w.reading)}　<span class="muted">${esc(w.meaning)}</span></div>`).join('')}</div>`;
  }
  const n = store.state.notes[store.noteKey(item)];
  if (n && (n.memo || n.sentence)) h += `<div class="notes">${n.memo ? `<div>💡 ${esc(n.memo)}</div>` : ''}${n.sentence ? `<div>✏️ ${esc(n.sentence)}</div>` : ''}</div>`;
  return h;
}

function flashView(item, wide) {
  const k = S.card, p = store.state.cards[item.key];
  const badges = [pill(KIND[item.kind].label, 'indigo')];
  if (item.practice) badges.push(pill('틀린 카드', 'orange'));
  else if (p.isNew && !item.rep) badges.push(pill('새 카드', 'blue'));
  if (p.check && !item.rep) badges.push(pill('다른 Day에서 다시 나온 단어', 'purple'));
  if (item.rep) badges.push(pill('다시 보기', 'orange'));
  let h = `<div class="badges">${badges.join('')}</div>`;
  if (p.lastWrong && p.lastWrong.length) h += `<div class="warn-text small">지난번에 틀린 곳: ${esc(p.lastWrong.join(', '))}</div>`;
  h += `<div class="card">${flashFront(item, k)}${k.step === 'front' ? '' : flashBack(item)}</div>`;
  if (wide && k.step !== 'follow') h += `<div class="pad-wrap"><canvas class="pad" id="pad" aria-label="필기 칸"></canvas><button class="link" data-a="clearPad">지우기</button></div>`;
  if (k.step === 'front') h += `<button class="btn" data-a="flip">정답 보기</button>`;
  else if (item.practice) h += `<div class="two"><button class="btn ghost" data-a="cardPracticeDone" data-v="keep">아직 · 그대로 두기</button><button class="btn" data-a="cardPracticeDone" data-v="remove">외웠어요 · 목록에서 빼기</button></div>`;
  else if (k.step === 'back') {
    h += `<div class="grades"><button class="grade c" data-a="grade" data-v="c"><b>○</b>맞음</button><button class="grade p" data-a="grade" data-v="p"><b>△</b>일부 틀림</button><button class="grade w" data-a="grade" data-v="w"><b>✕</b>모름</button></div>`;
    if (p.isNew && !item.rep) h += `<button class="btn ghost" data-a="grade" data-v="k">이미 앎 · 첫 복습을 7일 뒤로</button>`;
  } else if (k.step === 'parts') {
    h += `<div class="center b">어디를 틀렸나요?</div><div class="parts">${KIND[item.kind].parts.map(x => `<button class="part" data-a="part" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div><div class="center"><button class="link" data-a="partsCancel">취소</button></div>`;
  } else {
    const saved = store.state.notes[store.noteKey(item)] || {};
    const n = { memo: k.memoDraft ?? saved.memo, sentence: k.sentenceDraft ?? saved.sentence };
    h += `<div class="b">기억의 고리를 붙여 보세요</div><p class="muted">건너뛰어도 돼요. 써 둔 내용은 다음부터 카드 뒷면에 같이 나와요.</p>
      <textarea id="memo" placeholder="연상 메모 (어원, 말장난, 떠오르는 장면)">${esc(n.memo)}</textarea>
      <textarea id="sentence" placeholder="이 단어로 문장 1개 만들기" lang="ja">${esc(n.sentence)}</textarea>
      <div class="two"><button class="btn ghost" data-a="followPrev">이전</button><button class="btn" data-a="followNext">다음</button></div>`;
  }
  return h;
}

// ── Grammar questions (해설은 유하다요 해설집 구성) ─────────────────────────────

function passageHtml(q, glossOn) {
  const text = q.passage.text;
  const parts = text.split(/(［\d+］)/);
  const body = parts.map(part => {
    const m = part.match(/^［(\d+)］$/);
    if (m) return `<span class="blank-no ${Number(m[1]) === q.number ? 'cur' : ''}">${m[1]}</span>`;
    return glossText(part, q.glosses, q.id, glossOn);
  }).join('').split('\n').map(line => `<p>${line}</p>`).join('');
  return `<div class="passage jp">${q.passage.title ? `<div class="passage-title">${esc(q.passage.title)}</div>` : ''}${body}</div>`;
}

// Choices are shuffled on screen, so explanations write choice numbers as {c0}…{c3}
// (index in the data) and get the number shown on screen.
const withNumbers = (text, order) => esc(text).replace(/\{c(\d)\}/g, (_, i) => String(order.indexOf(Number(i)) + 1));

function explanation(item, q, order = S.card.order) {
  const ids = q.grammarIds || [item.id];
  let h = `<div class="expl">${ids.filter(id => G[id]).map(id => `<button class="gram-link" data-a="sheet" data-v="${esc(id)}">문법 - ${esc(gLabel(G[id]))} ›</button>`).join('')}`;
  if (q.translation) h += `<div class="expl-box"><div class="ko-tr">${esc(q.translation)}</div>${(q.choicesKo || []).length ? `<ol class="ko-choices">${order.map(i => `<li class="${i === q.answer ? 'ans' : ''}">${esc(q.choicesKo[i])}</li>`).join('')}</ol>` : ''}</div>`;
  h += `<div class="expl-row"><span class="tag">해설</span><div>${withNumbers(q.explanation, order)}</div></div>`;
  if ((q.expressions || []).length) h += `<div class="expl-row"><span class="tag">표현</span><div>${q.expressions.map(x => `<span class="jp">${esc(x.jp)}</span> ${esc(x.ko)}`).join(' | ')}</div></div>`;
  const words = (q.glosses || []).filter(g => !g.hideInList);
  if (words.length) h += `<div class="expl-row"><span class="tag">단어</span><div class="word-list">${words.map(g => `${glossWord(g, q.id, g.d || g.t)}<span class="jp">${g.r ? `(${esc(g.r)})` : ''}</span> ${esc(g.m)}`).join(' | ')}</div></div>`;
  if (q.source) {
    const s = q.source;
    h += `<details class="source"><summary>출처</summary><div>${esc([s.name, s.date].filter(Boolean).join(' · '))}${s.url ? `<br><span class="url">${esc(s.url)}</span>` : ''}${s.note ? `<br>${esc(s.note)}` : ''}</div></details>`;
  }
  return h + '</div>';
}

function grammarView(item, k = S.card, past = false) {
  const q = Q[item.qid];
  const answered = k.picked !== null;
  let h = `<div class="badges">${pill(QTYPE[q.type], 'purple')}${item.rep ? pill('다시 풀기', 'orange') : ''}${item.practice ? pill('오답노트', 'orange') : ''}</div>`;
  if (q.type === 'passage' && q.passage) h += passageHtml(q, true) + `<div class="q-no">${q.number}번 빈칸에 들어갈 말</div>`;
  else h += `<div class="prompt jp">${glossText(q.prompt, q.glosses, q.id, true)}</div>`;
  h += '<div class="choices">' + k.order.map((ci, pos) => {
    let cls = 'choice';
    if (answered) cls += ci === q.answer ? ' right' : ci === k.picked ? ' wrong' : ' dim';
    const mark = !answered ? '' : ci === q.answer ? '<span class="good-text">●</span>' : ci === k.picked ? '<span class="bad-text">✕</span>' : '';
    // Before answering, the choices are not tappable for meanings: they would give the answer away.
    const label = answered ? glossText(q.choices[ci], q.glosses, q.id, true) : esc(q.choices[ci]);
    return `<div class="${cls}" ${answered ? '' : `role="button" tabindex="0" data-a="pick" data-v="${ci}"`}><span class="no">${pos + 1}</span><span class="tx jp">${label}</span>${mark}</div>`;
  }).join('') + '</div>';
  if (past) h += explanation(item, q, k.order);
  else if (answered && item.practice) {
    if (k.picked === q.answer) {
      h += `<button class="link" data-a="toggleExpl">${k.showExpl ? '해설 접기 ▴' : '해설 보기 ▾'}</button>${k.showExpl ? explanation(item, q) : ''}
        <div class="b">맞혔어요! 오답노트에서 뺄까요?</div><div class="two"><button class="btn ghost" data-a="practiceDone" data-v="keep">그대로 두기</button><button class="btn" data-a="practiceDone" data-v="remove">오답노트에서 빼기</button></div>`;
    } else {
      h += explanation(item, q) + `<button class="btn" data-a="practiceDone" data-v="wrong">다음</button>`;
    }
  } else if (answered) {
    if (k.picked === q.answer) {
      h += `<button class="link" data-a="toggleExpl">${k.showExpl ? '해설 접기 ▴' : '해설 보기 ▾'}</button>${k.showExpl ? explanation(item, q) : ''}
        <div class="b">얼마나 쉬웠나요?</div><div class="ease"><button class="h" data-a="ease" data-v="h">어려움</button><button class="n" data-a="ease" data-v="n">보통</button><button class="e" data-a="ease" data-v="e">쉬움</button></div>`;
    } else {
      h += explanation(item, q) + `<button class="btn" data-a="gWrong">다음</button>`;
    }
  }
  return h;
}

function pastView(h) {
  const item = S.queue[h.idx], isLast = h === S.hist[S.hist.length - 1];
  let b = `<div class="info past-info"><b>지난 카드</b> · 내 답: ${esc(h.label)}${h.info ? `<br>${esc(h.info)}` : ''}</div>`;
  if (item.kind === 'g' && Q[item.qid]) b += grammarView(item, h.card, true);
  else b += `<div class="badges">${pill(KIND[item.kind].label, 'indigo')}</div><div class="card">${flashFront(item, h.card)}${flashBack(item)}</div>`;
  b += `<button class="btn" data-a="sessNav" data-v="back">${S.queue[S.idx] ? '지금 카드로 돌아가기' : '끝 화면으로'}</button>`;
  if (isLast && h.snap) b += `<button class="btn ghost" data-a="undoLast">이 카드 다시 채점하기</button><p class="muted small center">채점을 취소하고 이 카드부터 다시 해요.</p>`;
  return b;
}

export function view(wide) {
  const item = S.queue[S.idx], total = S.queue.length;
  const past = S.view !== null ? S.hist[S.view] : null;
  let body;
  if (past) body = pastView(past);
  else if (!item) {
    const doneTitle = S.cards ? (total ? '틀린 카드 보기 끝!' : '볼 카드가 없어요') : S.practice ? (total ? '오답노트 다시 풀기 끝!' : '다시 풀 문제가 없어요') : (total ? '오늘 복습 끝!' : '지금 복습할 카드가 없어요');
    body = `<div class="done"><div class="done-mark">✓</div><h2>${doneTitle}</h2></div>
      ${S.practice && S.removed ? `<div class="info">${S.cards ? `틀린 카드 목록에서 ${S.removed}장을` : `오답노트에서 ${S.removed}문제를`} 뺐어요. 복습 일정은 그대로예요.</div>` : ''}
      ${S.toList ? `<div class="info">△·✕로 답한 ${S.toList}장은 [약점 → 틀린 카드]에 모아 뒀어요. 언제든 카드로 다시 볼 수 있어요.</div>` : ''}
      ${total ? `<div class="result"><div class="tile center"><span class="n good-text">${S.correct}</span><span class="l">맞힘</span></div><div class="tile center"><span class="n bad-text">${S.wrong}</span><span class="l">틀림</span></div></div>` : ''}
      ${S.info ? `<div class="info">${esc(S.info)}</div>` : ''}
      ${S.susp.length ? `<div class="expl"><b>보류함으로 옮긴 악성 단어</b><span class="muted">6번 틀린 카드는 잠시 빼 두었어요.</span>${S.susp.map(key => `<div>· ${esc(itemTitle(refFromKey(key)))}</div>`).join('')}</div>` : ''}
      <button class="btn" data-a="closeSession">닫기</button>`;
  } else {
    const isGram = item.kind === 'g' && Q[item.qid];
    body = (S.info ? `<div class="info">${esc(S.info)}</div>` : '') + (isGram ? grammarView(item) : flashView(item, wide));
  }
  // The number counts each card once (first time it is answered); repeats (다시 보기) are shown apart.
  // The bar covers everything left, repeats included.
  const done0 = S.practice ? 0 : S.done0, all = done0 + total;
  const pct = all ? Math.round(Math.min(done0 + S.idx, all) / all * 100) : 100;
  const firstAll = (S.first0 || 0) + S.queue.filter(x => !x.rep).length;
  const firstDone = (S.first0 || 0) + S.queue.slice(0, S.idx).filter(x => !x.rep).length;
  const repsLeft = S.practice ? 0 : S.queue.slice(S.idx).filter(x => x.rep).length;
  let count = !item ? '' : item.rep ? `다시 보기 · 남은 ${repsLeft}장` : `${firstDone + 1} / ${firstAll}${repsLeft ? ` <span class="muted small">· 다시 보기 ${repsLeft}</span>` : ''}`;
  if (past) count = `지난 카드 <span class="muted small">${S.view + 1} / ${S.hist.length}</span>`;
  const canPrev = S.hist.length && S.view !== 0, canNext = S.view !== null;
  const navBtn = (d, on, label, ch) => `<button class="nav-arrow" data-a="sessNav" data-v="${d}" aria-label="${label}"${on ? '' : ' disabled'}>${ch}</button>`;
  return `<div class="overlay" role="dialog" aria-label="복습 세션">
    <div class="session-bar"><button class="link" data-a="closeSession">닫기</button><span class="count">${navBtn(-1, canPrev, '이전 카드', '‹')}<span class="count-text">${count}</span>${navBtn(1, canNext, '다음 카드', '›')}</span><span class="bar-right">${item || past ? '<button class="link" data-a="askOpen">💬 질문</button>' : ''}</span></div>
    <div class="progress"><i style="width:${pct}%"></i></div>
    <div class="scroll" id="session-scroll"><div class="inner">${body}</div></div></div>${S.ask ? askSheet() : ''}`;
}

// ── Asking Claude / Gemini about the card on screen (opens their app or site; nothing is sent from here) ──

// The card on screen: the past card being looked at, or the current one.
function shownCard() {
  if (S.view !== null && S.hist[S.view]) { const h = S.hist[S.view]; return { item: S.queue[h.idx], k: h.card, revealed: true }; }
  const item = S.queue[S.idx];
  if (!item) return null;
  const k = S.card;
  return { item, k, revealed: item.kind === 'g' ? k.picked !== null : k.step !== 'front' };
}

export function askContext() {
  const c = shownCard();
  if (!c) return '';
  const { item, k, revealed } = c, L = [];
  if (item.kind === 'g' && Q[item.qid]) {
    const q = Q[item.qid], order = k.order || q.choices.map((_, i) => i), no = i => order.indexOf(i) + 1;
    L.push('일본어(JLPT N3) 문법 문제를 공부하고 있어.', `문제: ${q.prompt}`, `선택지: ${order.map((ci, pos) => `${pos + 1}. ${q.choices[ci]}`).join('  ')}`);
    if (revealed) {
      L.push(`정답: ${no(q.answer)}. ${q.choices[q.answer]}`);
      if (k.picked !== null && k.picked !== undefined && k.picked !== q.answer) L.push(`내가 고른 답: ${no(k.picked)}. ${q.choices[k.picked]}`);
      if (q.translation) L.push(`해석: ${q.translation}`);
    }
    if (G[item.id]) L.push(`관련 문법: ${gLabel(G[item.id])}${G[item.id].meaning ? ` (${G[item.id].meaning})` : ''}`);
  } else if (item.kind === 'wj' || item.kind === 'wk') {
    const w = W[item.id];
    L.push('일본어(JLPT N3) 단어를 공부하고 있어.');
    if (revealed || item.kind === 'wj') L.push(`단어: ${w.word}${revealed ? ` (${w.reading})` : ''}`);
    if (revealed || item.kind === 'wk') L.push(`뜻: ${w.meaning}`);
    if (revealed && w.example) L.push(`예문: ${w.example.jp} — ${w.example.ko}`);
  } else {
    const kj = K[item.id];
    L.push('일본어(JLPT N3) 한자를 공부하고 있어.');
    if (revealed || item.kind === 'kj') L.push(`한자: ${kj.character}`);
    if (revealed) L.push(`음독: ${(kj.onyomi || []).join('・') || '-'} / 훈독: ${(kj.kunyomi || []).join('・') || '-'}`);
    if (revealed || item.kind === 'km') L.push(`뜻: ${[kj.koreanReading, kj.meaning].filter(Boolean).join(' · ')}`);
  }
  return L.join('\n');
}

export function askText(question) {
  return `${askContext()}\n\n질문: ${question.trim() || '이걸 쉽게 설명해 줘. 헷갈리기 쉬운 비슷한 표현이 있으면 같이 비교해 줘.'}\n한국어로 답해 줘.`;
}

function askSheet() {
  return `<div class="sheet-back" data-a="askClose"></div><div class="sheet ask-sheet" role="dialog" aria-label="AI에게 질문">
    <header class="navbar"><h1>AI에게 질문</h1><button class="back" data-a="askClose">닫기</button></header>
    <div class="scroll"><div class="inner">
      <textarea id="ask-q" placeholder="궁금한 점을 적어요. 비워 두면 '쉽게 설명해 줘'로 물어봐요.">${esc(S.askDraft || '')}</textarea>
      <div class="two"><button class="btn" data-a="askGo" data-v="claude">Claude에게 묻기</button><button class="btn ghost" data-a="askGo" data-v="gemini">Gemini에게 묻기</button></div>
      <p class="muted small">지금 카드 내용과 질문이 함께 복사돼요. 앱이 열렸는데 입력칸이 비어 있으면 붙여넣기 하세요. 복습 진행은 그대로 남아 있어요.</p>
      <div class="group-title">같이 보내는 내용</div>
      <pre class="ask-ctx">${esc(askContext())}</pre>
    </div></div></div>`;
}
