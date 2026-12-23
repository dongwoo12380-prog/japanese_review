// App shell: navigation, rendering, actions, boot.

import { esc, now, setOffsetDays, getOffsetDays, shuffle, keyToTime } from './util.js';
import * as db from './db.js';
import { setPacks, G, gLabel, wordLocation, refFromKey } from './content.js';
import * as store from './store.js';
import * as sync from './sync.js';
import * as session from './session.js';
import { resetGlosses, getGloss } from './gloss.js';
import { SECTIONS, currentScreen, gramScreen, askSheet, askText, screenAskContext } from './views.js';
import { applyFont, setFont, loadAllFontCss } from './fonts.js';

const VERSION = '0.1.17';
const ui = { section: 'home', stack: [], sheet: null, confirmDay: null, dayEdit: null, month: null, selDay: null, gloss: null, flip: null, ghMsg: '', backupMsg: '', version: VERSION, wordView: 'all', reveal: new Set() };
const app = document.getElementById('app');
const isWide = () => window.innerWidth >= 820;

// ── Content ─────────────────────────────

let samplePack = null;
async function loadContent() {
  if (!samplePack) {
    try { samplePack = await (await fetch('data/sample.json')).json(); } catch (e) { samplePack = null; }
  }
  const remote = await sync.cachedPacks();
  setPacks([...remote, ...(samplePack ? [samplePack] : [])], store.state.settings.packs);
}

// ── Rendering ─────────────────────────────

function render() {
  if (!store.state) return;   // still booting
  resetGlosses();
  const wide = isWide();
  const { title, body } = currentScreen(ui);
  const back = ui.stack.length ? `<button class="back" data-a="back">‹ 뒤로</button>` : '';
  const main = `<main class="main"><header class="navbar">${back}<h1>${esc(title)}</h1><button class="nav-ask" data-a="askOpen" aria-label="AI에게 질문">💬 AI</button></header><div class="scroll" id="main-scroll"><div class="inner">${body}</div></div></main>`;
  const nav = SECTIONS.map(([id, label, icon]) => wide
    ? `<button class="side-item" data-a="sec" data-v="${id}" aria-current="${ui.section === id && !ui.stack.length}"><span class="ico">${icon}</span>${label}</button>`
    : `<button class="tab" data-a="sec" data-v="${id}" aria-current="${ui.section === id}"><span class="ico">${icon}</span>${label}</button>`).join('');
  let html = wide
    ? `<div class="shell wide"><nav class="sidebar" aria-label="메뉴"><div class="brand">일본어 복습</div>${nav}</nav>${main}</div>`
    : `<div class="shell">${main}<nav class="tabbar" aria-label="메뉴">${nav}</nav></div>`;
  if (session.S) html += session.view(wide);
  if (ui.sheet && G[ui.sheet]) html += `<div class="sheet-back" data-a="closeSheet"></div><div class="sheet" role="dialog" aria-label="문법 요약"><header class="navbar"><h1>문법 - ${esc(gLabel(G[ui.sheet]))}</h1><button class="back" data-a="closeSheet">닫기</button></header><div class="scroll"><div class="inner">${gramScreen(ui.sheet)}</div></div></div>`;
  if (ui.flip) html += flipView();
  if (ui.ask) html += askSheet(askContext(), ui.askDraft);
  if (ui.gloss) html += glossPopup();
  app.innerHTML = html;
  placeGlossPopup();
  setupPad();
}

function flipView() {
  const f = ui.flip, w = f.list[f.i];
  return `<div class="overlay" role="dialog" aria-label="단어장 넘겨보기">
    <div class="session-bar"><button class="link" data-a="flipClose">닫기</button><span class="count">${f.i + 1} / ${f.list.length}</span><span class="bar-right"><button class="link" data-a="askOpen">💬 질문</button></span></div>
    <div class="scroll"><div class="inner">
      <button class="card flip-card" data-a="flipTurn"><div class="big jp" style="font-size:clamp(36px,10vw,56px)">${esc(w.t)}</div>
        ${f.open ? `<div class="divider"></div><div class="jp reading">${esc(w.r)}</div><div class="meaning-big">${esc(w.m)}</div>` : '<span class="muted">눌러서 뜻 보기</span>'}</button>
      <div class="two"><button class="btn ghost" data-a="flipMove" data-v="-1" ${f.i ? '' : 'disabled'}>이전</button><button class="btn" data-a="flipMove" data-v="1" ${f.i < f.list.length - 1 ? '' : 'disabled'}>다음</button></div>
    </div></div></div>`;
}

function glossPopup() {
  const g = getGlossCache();
  if (!g) return '';
  const loc = wordLocation(g), inBook = store.inWordbook(g);
  let action;
  if (loc) action = `<span class="gp-where">${esc(loc.label)}에 있음</span>`;
  else if (inBook) action = '<span class="gp-where good-text">✓ 단어장에 있음</span>';
  else action = `<button class="gp-add" data-a="addWord" aria-label="단어장에 추가">＋</button>`;
  return `<div class="gpop" role="dialog" aria-label="단어 뜻" id="gpop"><div class="gp-main"><div class="gp-word jp">${esc(g.d || g.t)}</div>${g.r ? `<div class="gp-read jp">${esc(g.r)}</div>` : ''}<div class="gp-mean">${esc(g.m)}</div></div>${action}</div>`;
}
let glossCache = null;
const getGlossCache = () => glossCache;

function placeGlossPopup() {
  const pop = document.getElementById('gpop');
  if (!pop || !ui.gloss) return;
  const r = ui.gloss.rect, pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), window.innerWidth - pw - 8);
  let top = r.top - ph - 8;
  if (top < 8) top = r.bottom + 8;
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

// Apple Pencil / finger handwriting pad on wide screens.
let padData = null;
function setupPad() {
  const c = document.getElementById('pad');
  if (!c) return;
  const r = window.devicePixelRatio || 1;
  c.width = c.clientWidth * r; c.height = c.clientHeight * r;
  const ctx = c.getContext('2d');
  ctx.scale(r, r); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 4;
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#000';
  const cur = session.S && session.S.queue[session.S.idx];
  if (cur && padData && padData.uid === cur.uid) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, c.clientWidth, c.clientHeight); img.src = padData.data; }
  let drawing = false;
  const pos = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.addEventListener('pointerdown', e => { drawing = true; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); e.preventDefault(); });
  c.addEventListener('pointermove', e => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); });
  c.addEventListener('pointerup', () => { drawing = false; if (cur) padData = { uid: cur.uid, data: c.toDataURL() }; });
}

// ── Actions ─────────────────────────────

function afterSession() { sync.sync({ onContent: reloadContent, quiet: true }); }

const pickedDate = () => { const el = document.getElementById('start-date'); return el && /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? keyToTime(el.value) : null; };

const actions = {
  sec: v => { ui.sentUndo = null; ui.section = v; ui.stack = []; ui.confirmDay = null; ui.dayEdit = null; return 'top'; },
  push: v => { if (v === 'fonts:') loadAllFontCss(); ui.stack.push(v); ui.confirmDay = null; ui.dayEdit = null; ui.reveal.clear(); return 'top'; },
  back: () => { ui.stack.pop(); ui.confirmDay = null; ui.dayEdit = null; ui.reveal.clear(); return 'top'; },
  wordView: v => { ui.wordView = v; ui.reveal.clear(); db.local('jr-wordview', v); },
  wrongView: v => { ui.wrongView = v; ui.reveal.clear(); db.local('jr-wrongview', v); },
  reveal: v => { if (ui.reveal.has(v)) ui.reveal.delete(v); else ui.reveal.add(v); },
  month: v => { const m = new Date(ui.month); ui.month = new Date(m.getFullYear(), m.getMonth() + Number(v), 1).getTime(); ui.selDay = null; },
  selDay: v => { ui.selDay = ui.selDay === Number(v) ? null : Number(v); },
  askDay: v => { ui.confirmDay = v; },
  cancelDay: () => { ui.confirmDay = null; ui.dayEdit = null; },
  startDay: v => { const d = pickedDate(); store.startDay(v, d); ui.confirmDay = null; },
  editDay: v => { const [mode, id] = [v.slice(0, v.indexOf('|')), v.slice(v.indexOf('|') + 1)]; ui.dayEdit = { mode, id }; },
  saveStartDate: v => { const d = pickedDate(); if (d) store.setStartDate(v, d); ui.dayEdit = null; },
  prevDay: v => { const st = store.state.started[v]; if (st) store.setStartDate(v, st - 86400000); },
  restartDay: v => { store.restartDay(v); ui.dayEdit = null; },
  keepAsIs: v => { store.keepAsIs(v); },
  startSession: v => { padData = null; session.start(v || undefined); return 'session'; },
  closeSession: () => { session.close(); afterSession(); },
  flip: () => { session.S.card.step = 'back'; return 'keep'; },
  sessNav: v => { if (v === 'back') session.S.view = null; else session.nav(Number(v)); return 'session'; },
  askOpen: () => { ui.ask = true; return 'keep'; },
  askClose: () => { const t = document.getElementById('ask-q'); if (t) ui.askDraft = t.value; ui.ask = false; return 'keep'; },
  askGo: v => {
    const t = document.getElementById('ask-q'), text = askText(askContext(), t ? t.value : '');
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    const url = v === 'claude' ? 'https://claude.ai/new?q=' + encodeURIComponent(text) : 'https://gemini.google.com/app?q=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener');
    ui.ask = false; ui.askDraft = '';
    return 'keep';
  },
  speak: v => { speakJa(v); return 'none'; },
  furi: v => { ui.furi = v; db.local('jr-furi', v); },
  copySent: (v, el) => {
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(() => { el.textContent = '✓'; setTimeout(() => { el.textContent = '📋'; }, 1200); }).catch(() => {});
    return 'none';
  },
  delSent: v => { store.removeGood(v); ui.sentUndo = v; },
  sentRestore: v => { store.restoreGood(v); ui.sentUndo = null; },
  wordsTab: v => { ui.sentUndo = null; ui.wordsTab = v; ui.reveal.clear(); db.local('jr-wordstab', v); return 'top'; },
  sentView: v => { ui.sentView = v; ui.reveal.clear(); db.local('jr-sentview', v); },
  undoLast: () => { padData = null; session.undoLast(); return 'session'; },
  grade: v => {
    if (v === 'c' || v === 'k') session.finishFlash(v, []);
    else if (v === 'p') session.S.card.step = 'parts';
    else session.wrongStep('w', []);
    return v === 'p' ? 'keep' : 'session';
  },
  part: v => { session.wrongStep('p', [v]); return 'session'; },
  partsCancel: () => { session.S.card.step = 'back'; return 'keep'; },
  followPrev: () => {
    const k = session.S.card;
    k.memoDraft = document.getElementById('memo').value;
    k.sentenceDraft = document.getElementById('sentence').value;
    k.step = k.grade === 'p' ? 'parts' : 'back';
    return 'keep';
  },
  followNext: () => {
    const S = session.S, item = S.queue[S.idx];
    store.saveNote(store.noteKey(item), document.getElementById('memo').value.trim(), document.getElementById('sentence').value.trim());
    session.finishFlash(S.card.grade, S.card.wrongParts);
    return 'session';
  },
  pick: v => { const k = session.S.card; if (k.picked === null) k.picked = Number(v); return 'keep'; },
  toggleExpl: () => { session.S.card.showExpl = !session.S.card.showExpl; return 'keep'; },
  ease: v => { session.finishGrammar(true, v); return 'session'; },
  gWrong: () => { session.finishGrammar(false, 'n'); return 'session'; },
  cardPracticeAll: () => { padData = null; session.startCardPractice(shuffle(store.wrongCardList().map(x => x.key))); return 'session'; },
  cardPracticeDone: v => { session.finishCardPractice(v === 'remove'); return 'session'; },
  clearWrongCard: v => { store.clearWrongCard(v); },
  practiceAll: () => { padData = null; session.startPractice(shuffle(store.wrongList().map(x => x.qid))); return 'session'; },
  practice: v => { padData = null; session.startPractice([v]); return 'session'; },
  practiceDone: v => { session.finishPractice(v !== 'wrong', v === 'remove'); return 'session'; },
  sheet: v => { ui.sheet = v; },
  closeSheet: () => { ui.sheet = null; },
  clearPad: () => { padData = null; },
  unsusp: v => { store.unsuspend(v); },
  cap: v => { store.setSetting('cap', Math.min(100, Math.max(5, store.cap() + Number(v)))); },
  togglePack: v => { const on = !document.querySelector(`[data-a="togglePack"][data-v="${CSS.escape(v)}"]`).getAttribute('aria-checked').includes('true'); store.setPackVisible(v, on); return reloadContent(); },
  setFont: v => { setFont(v); },
  forgetToken: () => { sync.forgetToken(); ui.ghMsg = '이 기기에서 토큰을 지웠어요.'; },
  syncNow: () => { sync.sync({ onContent: reloadContent }).then(ok => { ui.ghMsg = ok ? '동기화했어요.' : ''; render(); }); },
  exportBackup: () => {
    const blob = new Blob([JSON.stringify(store.serialize())], { type: 'application/json' });
    const a = document.createElement('a');
    const d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = `japanese-review-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ui.backupMsg = '백업 파일을 저장했어요.';
  },
  offset: v => { const n = Number(v) ? getOffsetDays() + 1 : 0; setOffsetDays(n); db.local('jr-offset', String(n)); },
  gloss: (v, el) => {
    const g = getGloss(v); if (!g) return 'none';
    // Tapping the word whose popup is open closes it.
    if (ui.gloss && ui.gloss.id === v) { ui.gloss = null; glossCache = null; return 'keep'; }
    glossCache = g;
    ui.gloss = { id: v, rect: el.getBoundingClientRect() };
    return 'keep';
  },
  addWord: () => { if (glossCache) store.addWord(glossCache, glossCache.from); return 'keep'; },
  removeWord: v => { store.removeWord(v); },
  flipStart: () => { ui.flip = { list: store.wordbookList(), i: 0, open: false }; },
  flipTurn: () => { ui.flip.open = !ui.flip.open; },
  flipMove: v => { ui.flip.i = Math.max(0, Math.min(ui.flip.list.length - 1, ui.flip.i + Number(v))); ui.flip.open = false; },
  flipClose: () => { ui.flip = null; },
};

// What the AI question is about: the word being flipped, the review card, or the screen.
function askContext() {
  if (ui.flip) { const w = ui.flip.list[ui.flip.i]; return `일본어(JLPT N3) 단어를 공부하고 있어.\n단어: ${w.t} (${w.r})${ui.flip.open ? `\n뜻: ${w.m}` : ''}`; }
  if (session.S) return session.askContext() || screenAskContext(ui);
  return screenAskContext(ui);
}

// Read a Japanese sentence aloud with the phone's built-in voice.
function speakJa(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP'; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.replace('_', '-').startsWith('ja'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

async function reloadContent() { await loadContent(); render(); }

function scrollers() { return { main: document.getElementById('main-scroll'), sess: document.getElementById('session-scroll') }; }

function run(el) {
  const fn = actions[el.dataset.a];
  if (!fn) return;
  const wasGloss = !!ui.gloss;
  if (el.dataset.a !== 'gloss' && el.dataset.a !== 'addWord') { ui.gloss = null; glossCache = null; }
  const before = scrollers(), keepMain = before.main ? before.main.scrollTop : 0, keepSess = before.sess ? before.sess.scrollTop : 0;
  const res = fn(el.dataset.v, el);
  if (res === 'none' || (res && typeof res.then === 'function')) return;
  render();
  const after = scrollers();
  if (after.main) after.main.scrollTop = res === 'top' ? 0 : keepMain;
  if (after.sess) after.sess.scrollTop = res === 'session' ? 0 : keepSess;
  if (wasGloss && !ui.gloss) return;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) {
    if (ui.gloss && !e.target.closest('#gpop')) { ui.gloss = null; glossCache = null; const p = document.getElementById('gpop'); if (p) p.remove(); }
    return;
  }
  if (el.disabled) return;
  run(el);
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-a]')) { e.preventDefault(); run(e.target); }
  if (e.key === 'Escape' && ui.gloss) { ui.gloss = null; glossCache = null; render(); }
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form="github"]');
  if (!form) return;
  e.preventDefault();
  const f = new FormData(form);
  const token = String(f.get('token') || '');
  sync.saveConfig({ owner: String(f.get('owner') || ''), repo: String(f.get('repo') || ''), token: token ? token : undefined });
  ui.ghMsg = '연결 확인 중…'; render();
  try {
    ui.ghMsg = await sync.testConnection();
    render();
    const ok = await sync.sync({ onContent: reloadContent });
    ui.ghMsg += ok ? ' 동기화도 마쳤어요.' : '';
  } catch (err) { ui.ghMsg = err.message || '연결하지 못했어요.'; }
  render();
});

// Grammar memo: saved as you type (no re-render, so the keyboard stays open).
let memoTimer = null;
function saveMemo(el) {
  clearTimeout(memoTimer);
  const key = el.dataset.note, prev = store.state.notes[key] || {};
  const memo = el.value.trim() ? el.value : '';
  if (memo === (prev.memo || '')) return;
  store.saveNote(key, memo, prev.sentence || '');
  const st = document.getElementById('memo-status'); if (st) st.textContent = '저장했어요';
}
document.addEventListener('input', e => {
  const el = e.target.closest('[data-note]'); if (!el) return;
  const st = document.getElementById('memo-status'); if (st) st.textContent = '저장 중…';
  clearTimeout(memoTimer); memoTimer = setTimeout(() => saveMemo(el), 500);
});
document.addEventListener('focusout', e => { const el = e.target.closest && e.target.closest('[data-note]'); if (el) saveMemo(el); });

document.addEventListener('change', async e => {
  const input = e.target.closest('[data-file="backup"]');
  if (!input || !input.files[0]) return;
  try {
    const data = JSON.parse(await input.files[0].text());
    store.replaceState(store.merge(store.state, data));
    store.save();
    ui.backupMsg = '백업을 불러와 지금 기록과 합쳤어요.';
    await reloadContent();
  } catch (err) { ui.backupMsg = '이 파일은 읽을 수 없어요.'; render(); }
});

let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('input, textarea')) render(); }, 150); });

// Push records when the app goes to the background; pull when it comes back.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { store.flush(); if (!session.S && store.local.dirty) sync.sync({ quiet: true }); }
  else if (!session.S) sync.sync({ onContent: reloadContent, quiet: true }).then(() => render());
});
sync.onStatus(() => { if (!session.S && ui.section === 'settings' && !ui.stack.length) { const a = document.activeElement; if (!a || !a.matches('input')) render(); } });

// ── Boot ─────────────────────────────

async function boot() {
  db.requestPersist();
  setOffsetDays(Number(db.local('jr-offset') || 0));
  ui.wordView = db.local('jr-wordview') || 'all';
  ui.wrongView = db.local('jr-wrongview') || 'all';
  ui.wordsTab = db.local('jr-wordstab') || 'words';
  ui.sentView = db.local('jr-sentview') || 'all';
  ui.furi = db.local('jr-furi') || 'on';
  applyFont();
  await store.load();
  await loadContent();
  store.backfillGood();
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    try { navigator.serviceWorker.register('sw.js'); } catch (e) { /* ignore */ }
  }
  if (sync.isConfigured()) { await sync.sync({ onContent: reloadContent, quiet: true }); if (store.backfillGood()) sync.sync({ quiet: true }); render(); }
}
boot();

window.__jr = { store, sync, ui, render, loadAllFontCss, now, refFromKey };
