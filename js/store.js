// Learning progress: card schedules, started days, notes, daily log, word book, settings.
// "progress" is synced to the private repo; "local" stays on this device.

import * as db from './db.js';
import { now, startOfDay, dayFrom, dayKey, keyToTime, rid, shuffle, daysBetween } from './util.js';
import { DAYS, G, Q, KIND, cardsIn, refFromKey, COURSES } from './content.js';
import { freshCard, packCard, unpackCard, makeBalancer, urgency, applyFlash, applyGrammar, projectLoad, LADDER, GLADDER } from './schedule.js';

export const DEFAULT_CAP = 30;
export let state = null;   // synced progress
export let local = null;   // device-only data
let saveTimer = null;
const listeners = new Set();
export const onChange = fn => listeners.add(fn);

export function deviceId() {
  let id = db.local('jr-device');
  if (!id) { id = 'd' + rid(); db.local('jr-device', id); }
  return id;
}

const emptyProgress = () => ({
  version: 2, cards: {}, started: {}, startedEdit: {}, notes: {}, log: {}, wordbook: {}, wrongNote: {}, wrongCards: {}, goodQ: {},
  settings: { cap: DEFAULT_CAP, packs: {}, updated: 0 }, updated: 0,
});

export function normalize(raw) {
  const s = { ...emptyProgress(), ...(raw || {}) };
  s.settings = { ...emptyProgress().settings, ...(s.settings || {}) };
  const cards = {};
  for (const [k, v] of Object.entries(s.cards || {})) cards[k] = unpackCard(v);
  s.cards = cards;
  return s;
}

export function serialize(s = state) {
  const cards = {};
  for (const [k, v] of Object.entries(s.cards)) cards[k] = packCard(v);
  return { ...s, cards };
}

export async function load() {
  state = normalize(await db.get('progress'));
  local = { gCount: {}, pending: null, dirty: false, lastSync: 0, syncError: '', ...(await db.get('local') || {}) };
}

export function save(changed = true) {
  if (changed) { state.updated = now(); local.dirty = true; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
  listeners.forEach(fn => fn());
}
export async function flush() {
  clearTimeout(saveTimer);
  await db.set('progress', serialize());
  await db.set('local', local);
}
export function saveLocal() { db.set('local', local); }
export function replaceState(next) { state = normalize(serialize(next)); }

// ── Days and cards ─────────────────────────────

export function startDay(dayId, date) {
  if (state.started[dayId]) return;
  const t = now(), tomorrow = dayFrom(1, t);
  state.started[dayId] = t;
  for (const r of cardsIn(DAYS[dayId].day)) {
    const p = state.cards[r.key];
    if (!p) {
      const c = freshCard(t);
      if (r.kind === 'g') { c.isNew = false; c.interval = 1; c.due = tomorrow; }
      state.cards[r.key] = c;
      continue;
    }
    // A word that was already studied in an earlier Day: check it once tomorrow.
    if (r.kind === 'g' || p.isNew || p.suspended || p.check) continue;
    if (!p.graduated && p.due <= tomorrow) continue;
    p.check = { interval: p.interval, due: p.due, graduated: p.graduated, relearning: p.relearning, resume: p.resume };
    p.graduated = false;
    p.due = tomorrow;
  }
  if (date && startOfDay(date) < startOfDay(t)) setStartDate(dayId, date);
  else save();
}

// Change when a Day was studied. Cards first studied on the old start day (or not studied yet)
// move with it, so their reviews come as if learned on the new date; later reviews keep their real history.
export function setStartDate(dayId, date) {
  const t = now(), today = startOfDay(t), day = Math.min(startOfDay(date), today);
  const oldDay = startOfDay(state.started[dayId] || t), delta = daysBetween(oldDay, day);
  state.started[dayId] = day;
  state.startedEdit[dayId] = t;
  for (const r of cardsIn(DAYS[dayId].day)) {
    const p = state.cards[r.key];
    if (!p || p.check || p.suspended) continue;
    if (p.isNew) {
      if (day < today) Object.assign(p, { isNew: false, interval: 1, due: dayFrom(1, day), last: day });
      else Object.assign(p, { due: today });
    } else if (r.kind === 'g' && !p.last) Object.assign(p, { interval: 1, due: dayFrom(1, day) });
    else if (p.last && startOfDay(p.last) === oldDay) Object.assign(p, { last: dayFrom(delta, p.last), due: dayFrom(delta, p.due) });
    else continue;
    p.edited = t;
  }
  save();
}

// Start a Day over: every card in it goes back to new (grammar: first review tomorrow).
// Notes and the grammar wrong-answer note are kept.
export function restartDay(dayId) {
  const t = now(), keys = new Set();
  state.started[dayId] = t;
  state.startedEdit[dayId] = t;
  for (const r of cardsIn(DAYS[dayId].day)) {
    const c = freshCard(t);
    if (r.kind === 'g') { c.isNew = false; c.interval = 1; c.due = dayFrom(1, t); }
    c.edited = t;
    state.cards[r.key] = c;
    keys.add(r.key);
  }
  if (local.pending) { local.pending.items = local.pending.items.filter(it => !keys.has(it.key)); saveLocal(); }
  save();
}

// Started Days whose reviews have mostly been left for a week or more (offer to start them over).
export const STALE_DAYS = 7;
export function staleDays() {
  const t = now(), today = startOfDay(t), out = [];
  const kept = local.keepAsIs && local.keepAsIs.day === dayKey(t) ? local.keepAsIs.ids : [];
  for (const c of COURSES) for (const d of c.days) {
    if (!state.started[d.id] || kept.includes(d.id)) continue;
    let active = 0, late = 0, maxLate = 0;
    const refs = cardsIn(d);
    for (const r of refs) {
      const p = state.cards[r.key];
      if (!p || p.suspended || (p.graduated && r.kind !== 'g')) continue;
      active++;
      const l = daysBetween(p.due, today);
      if (!p.isNew && l >= STALE_DAYS) { late++; maxLate = Math.max(maxLate, l); }
    }
    if (late && late * 2 >= active) out.push({ id: d.id, late, maxLate, total: refs.length });
  }
  return out;
}
export function keepAsIs(dayId) {
  const k = dayKey(now()), ids = local.keepAsIs && local.keepAsIs.day === k ? local.keepAsIs.ids : [];
  local.keepAsIs = { day: k, ids: [...ids, dayId] };
  saveLocal();
}

export function activeCards() {
  const seen = new Set(), out = [];
  for (const c of COURSES) for (const d of c.days) {
    if (!state.started[d.id]) continue;
    for (const r of cardsIn(d)) {
      if (seen.has(r.key)) continue;
      seen.add(r.key);
      if (state.cards[r.key]) out.push([r, state.cards[r.key]]);
    }
  }
  return out;
}

const hasQuestions = id => G[id] && G[id].questions && G[id].questions.length > 0;
export const grammarDoneToday = () => local.gCount[dayKey(now())] || 0;
export const cap = () => state.settings.cap || DEFAULT_CAP;

function isDue(r, p, t) {
  if (p.suspended || p.due > t) return false;
  if (r.kind === 'g') return hasQuestions(r.id);
  return !p.graduated;
}

export function summary() {
  const t = now(), s = { n: 0, f: 0, g: 0, w: 0, overdue: 0 };
  let gd = 0;
  for (const [r, p] of activeCards()) {
    if (!isDue(r, p, t)) continue;
    if (r.kind === 'g') gd++;
    else if (p.isNew) s.n++;
    else { s.f++; if (p.due < startOfDay(t)) s.overdue++; }
  }
  const rem = Math.max(0, cap() - grammarDoneToday());
  s.g = Math.min(gd, rem); s.w = gd - s.g;
  const pend = pendingItems();
  s.rep = pend.filter(it => state.cards[it.key] && !state.cards[it.key].suspended).length;
  s.total = s.n + s.f + s.g;
  return s;
}

export function pickQuestion(gid, interval, excluding) {
  const g = G[gid]; if (!hasQuestions(gid)) return null;
  let pool = g.questions.slice();
  if (pool.length > 1 && excluding) pool = pool.filter(q => q.id !== excluding);
  const pref = pool.filter(q => interval >= 10 ? q.type !== 'blank' : q.type === 'blank');
  const from = pref.length ? pref : pool;
  return from[Math.floor(Math.random() * from.length)].id;
}

// Three tiers: overdue reviews, reviews due today, new cards. Inside a tier the order is fully random,
// so book order, word/kanji/grammar and the two directions of a word are all mixed.
function orderByUrgency(items, t) {
  const tier = x => { const u = urgency(x.p, t); return u > 0 ? 0 : u === 0 ? 1 : 2; };
  const tiers = [[], [], []];
  for (const x of items) tiers[tier(x)].push(x);
  return tiers.flatMap(shuffle);
}

// Cards of the same word or kanji (Japanese→meaning and meaning→Japanese) give each other away,
// so keep them at least `gap` cards apart when the queue is long enough.
export const sibKey = x => (x.kind === 'wj' || x.kind === 'wk' ? 'w:' : x.kind === 'kj' || x.kind === 'km' ? 'k:' : 'g:') + x.id;
export const sibGap = n => Math.min(20, Math.floor(n / 3));
function spreadSiblings(items) {
  const gap = sibGap(items.length), out = [], last = new Map(), pool = items.slice();
  while (pool.length) {
    let i = pool.findIndex(x => !last.has(sibKey(x)) || out.length - last.get(sibKey(x)) > gap);
    if (i === -1) i = 0;
    const [x] = pool.splice(i, 1);
    last.set(sibKey(x), out.length);
    out.push(x);
  }
  return out;
}

let uidSeq = 0;
export const nextUid = () => ++uidSeq;

const keysOf = dayId => new Set(cardsIn(DAYS[dayId].day).map(r => r.key));
// Same-day repeats are gone (wrong cards go to the wrong-card list instead); old leftovers are ignored.
const pendingItems = () => [];

// dayId: only that Day's cards ("Day별 복습"); part: everything due of one sort,
// 'w' words and kanji or 'g' grammar ("전체 복습").
export function buildSession(dayId, part) {
  const t = now(), flash = [], gram = [], only = dayId && DAYS[dayId] ? keysOf(dayId) : null;
  for (const [r, p] of activeCards()) {
    if (only && !only.has(r.key)) continue;
    if (part && (r.kind === 'g') !== (part === 'g')) continue;
    if (!isDue(r, p, t)) continue;
    (r.kind === 'g' ? gram : flash).push({ r, p });
  }
  const rem = Math.max(0, cap() - grammarDoneToday());
  const gPicked = gram.sort((a, b) => urgency(b.p, t) - urgency(a.p, t)).slice(0, rem);
  const items = orderByUrgency(flash.concat(gPicked), t).map(({ r, p }) => ({
    uid: nextUid(), ...r, rep: false, qid: r.kind === 'g' ? pickQuestion(r.id, p.interval, p.lastQ) : null,
  })).filter(x => x.kind !== 'g' || x.qid);
  // Repeats left over from an earlier sitting today come back at the end, in a new random order.
  const pend = pendingItems().filter(it => !only || only.has(it.key));
  for (const it of shuffle(pend.slice())) if (state.cards[it.key] && !state.cards[it.key].suspended) items.push({ ...it, uid: nextUid() });
  return spreadSiblings(items);
}

// Which review round a card is on: 1회차 = first review after learning, 2회차 = the next, …
const roundOf = (p, gram) => (gram && p.graduated ? 0 : (gram ? GLADDER : LADDER).filter(x => x <= p.interval).length);

// Started Days with something to review today, for the review menu.
export function dueDays() {
  const t = now(), out = [], pend = pendingItems();
  for (const c of COURSES) for (const d of c.days) {
    if (!state.started[d.id]) continue;
    let n = 0, fresh = 0;
    const rounds = new Map(), keys = new Set();
    for (const r of cardsIn(d)) {
      keys.add(r.key);
      const p = state.cards[r.key];
      if (!p || !isDue(r, p, t)) continue;
      n++;
      if (p.isNew) { fresh++; continue; }
      if (p.relearning || p.check) continue;
      const k = roundOf(p, r.kind === 'g');
      rounds.set(k, (rounds.get(k) || 0) + 1);
    }
    const rep = pend.filter(it => keys.has(it.key) && state.cards[it.key] && !state.cards[it.key].suspended).length;
    if (!n && !rep) continue;
    const round = [...rounds.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ id: d.id, n, fresh, rep, round: round ? round[0] : null });
  }
  return out;
}

// Cards finished today across sittings, so the progress bar does not restart at 0 after closing.
// w: word and kanji cards, g: grammar questions.
const todayDone = () => (local.done && local.done.day === dayKey(now()) ? local.done : {});
export const doneToday = part => todayDone()[part] || 0;
export function markDone(kind) {
  const d = todayDone(), part = kind === 'g' ? 'g' : 'w';
  local.done = { day: dayKey(now()), w: d.w || 0, g: d.g || 0, [part]: (d[part] || 0) + 1 };
  saveLocal();
}

// dayId: a Day-only session replaces only that Day's leftover repeats and keeps the others.
export function setPending(items, dayId) {
  const only = dayId && DAYS[dayId] ? keysOf(dayId) : null;
  const keep = only ? pendingItems().filter(it => !only.has(it.key)) : [];
  local.pending = { day: dayKey(now()), items: keep.concat(items.map(({ kind, id, key, qid }) => ({ kind, id, key, qid, rep: true }))) };
  saveLocal();
}

export function balancer() { return makeBalancer(state.cards); }

export function gradeFlash(key, grade, bal) {
  const p = state.cards[key], wasGrad = p.graduated, wasSusp = p.suspended;
  applyFlash(p, grade, now(), bal);
  logReview(key, grade === 'k' ? 'c' : grade, p.graduated && !wasGrad);
  save();
  return { p, nowSuspended: p.suspended && !wasSusp };
}

export function gradeGrammar(key, correct, ease, qid, bal) {
  const p = state.cards[key], wasGrad = p.graduated;
  p.lastQ = qid;
  applyGrammar(p, correct, ease, now(), bal);
  logReview(key, correct ? 'c' : 'w', p.graduated && !wasGrad);
  const k = dayKey(now());
  local.gCount = { [k]: (local.gCount[k] || 0) + 1 };
  save();
  return { p };
}

// ── Daily log (per device, so two devices merge without double counting) ──────

function logReview(key, result, graduated) {
  const k = dayKey(now()), dev = deviceId();
  const day = state.log[k] || (state.log[k] = {});
  const e = day[dev] || (day[dev] = { w: 0, k: 0, g: 0, c: 0, x: 0, wrong: [], grad: [] });
  const fam = KIND[refFromKey(key).kind].fam;
  e[fam]++;
  if (result === 'c') e.c++; else { e.x++; if (!e.wrong.includes(key)) e.wrong.push(key); }
  if (graduated && !e.grad.includes(key)) e.grad.push(key);
}

export function studiedDays() {
  const set = new Set();
  for (const [k, devs] of Object.entries(state.log)) if (Object.values(devs).some(e => e.w + e.k + e.g > 0)) set.add(keyToTime(k));
  Object.values(state.started).forEach(t => set.add(startOfDay(t)));
  return set;
}

export function streak() {
  const days = studiedDays();
  let d = startOfDay(now());
  if (!days.has(d)) d = dayFrom(-1, d);
  let n = 0;
  while (days.has(d)) { n++; d = dayFrom(-1, d); }
  return n;
}

export function dayRecord(t) {
  const r = { w: 0, k: 0, g: 0, c: 0, x: 0, started: [], wrong: [], grad: [] };
  for (const e of Object.values(state.log[dayKey(t)] || {})) {
    for (const f of ['w', 'k', 'g', 'c', 'x']) r[f] += e[f] || 0;
    for (const x of e.wrong || []) if (!r.wrong.includes(x)) r.wrong.push(x);
    for (const x of e.grad || []) if (!r.grad.includes(x)) r.grad.push(x);
  }
  for (const [id, st] of Object.entries(state.started)) if (startOfDay(st) === startOfDay(t) && DAYS[id]) r.started.push(id);
  return r;
}

// ── Load estimate for [학습 시작] ─────────────────────────────

export function loadEstimate(dayId) {
  const t = now(), entries = [];
  for (const [r, p] of activeCards()) entries.push({ p, family: r.kind === 'g' ? 'grammar' : 'flash' });
  const before = projectLoad(entries, t);
  for (const r of cardsIn(DAYS[dayId].day)) {
    if (state.cards[r.key]) continue;
    const p = freshCard(t);
    if (r.kind === 'g') { p.isNew = false; p.interval = 1; p.due = dayFrom(1, t); }
    entries.push({ p, family: r.kind === 'g' ? 'grammar' : 'flash' });
  }
  const after = projectLoad(entries, t);
  const stats = c => { const next = c.slice(1); return { avg: Math.round(next.reduce((a, b) => a + b, 0) / next.length), max: Math.max(...next) }; };
  const s = summary();
  return { before: stats(before), after: stats(after), backlog: s.overdue };
}

// ── Notes, word book, settings ─────────────────────────────

export const noteKey = r => KIND[r.kind].fam + ':' + r.id;
export function saveNote(key, memo, sentence) {
  if (memo || sentence) state.notes[key] = { memo, sentence, updated: now() };
  else if (state.notes[key]) state.notes[key] = { memo: '', sentence: '', updated: now() };
  save();
}

export const wordKey = g => g.d || g.t;
export const wordbookList = () => Object.entries(state.wordbook).filter(([, w]) => !w.removed).map(([k, w]) => ({ key: k, ...w })).sort((a, b) => b.added - a.added);
export const inWordbook = g => { const w = state.wordbook[wordKey(g)]; return !!(w && !w.removed); };
export function addWord(g, from) {
  state.wordbook[wordKey(g)] = { t: g.d || g.t, r: g.r || '', m: g.m || '', added: now(), from: from || '' };
  save();
}
export function removeWord(key) {
  const w = state.wordbook[key]; if (!w) return;
  state.wordbook[key] = { ...w, removed: now() };
  save();
}

export function setSetting(k, v) { state.settings[k] = v; state.settings.updated = now(); save(); }
export function setPackVisible(packId, on) { state.settings.packs = { ...state.settings.packs, [packId]: on }; state.settings.updated = now(); save(); }

// ── Grammar wrong-answer note (outside the review schedule) ─────────────────────────────

export function recordWrong(qid) {
  if (!qid) return;
  const e = state.wrongNote[qid] || { n: 0, last: 0, cleared: 0 };
  state.wrongNote[qid] = { ...e, n: e.n + 1, last: now(), cleared: 0 };
  save();
}
export function clearWrong(qid) {
  const e = state.wrongNote[qid]; if (!e) return;
  state.wrongNote[qid] = { ...e, cleared: now() };
  save();
}
export const wrongList = () => Object.entries(state.wrongNote)
  .filter(([qid, e]) => !e.cleared && Q[qid])
  .map(([qid, e]) => ({ qid, ...e, q: Q[qid] }))
  .sort((a, b) => b.last - a.last);

// ── Grammar questions answered correctly: their completed sentences are kept for reading practice ──

export function recordGood(qid) {
  if (!qid) return;
  const e = state.goodQ[qid] || { n: 0, first: 0, last: 0 };
  // A sentence deleted from the list stays deleted even if answered again.
  state.goodQ[qid] = { ...e, n: e.n + 1, first: e.first || now(), last: now() };
  save();
}
export function removeGood(qid) { const e = state.goodQ[qid]; if (!e) return; state.goodQ[qid] = { ...e, removed: now() }; save(); }
export function restoreGood(qid) { const e = state.goodQ[qid]; if (!e) return; state.goodQ[qid] = { ...e, removed: 0, restored: now() }; save(); }
const goodStamp = e => e ? Math.max(e.last || 0, e.removed || 0, e.restored || 0) : -1;
// Questions answered before the collection existed: a grammar card's last question counts
// when that day's log does not list the card as wrong. Only adds missing entries.
export function backfillGood() {
  let added = 0;
  for (const [key, p] of Object.entries(state.cards)) {
    if (!key.startsWith('g:') || !p.lastQ || !p.last || !Q[p.lastQ] || state.goodQ[p.lastQ]) continue;
    const day = state.log[dayKey(p.last)];
    if (!day || Object.values(day).some(e => (e.wrong || []).includes(key))) continue;
    state.goodQ[p.lastQ] = { n: 1, first: p.last, last: p.last };
    added++;
  }
  if (added) save();
  return added;
}
export const goodList = () => Object.entries(state.goodQ)
  .filter(([qid, e]) => Q[qid] && !e.removed)
  .map(([qid, e]) => ({ qid, ...e, q: Q[qid] }))
  .sort((a, b) => b.last - a.last);

// ── Word/kanji cards answered △ or ✕ in review, to flip through apart from the schedule ──────

export function recordWrongCard(key) {
  const e = state.wrongCards[key] || { n: 0, last: 0, cleared: 0 };
  state.wrongCards[key] = { ...e, n: e.n + 1, last: now(), cleared: 0 };
  save();
}
export function clearWrongCard(key) {
  const e = state.wrongCards[key]; if (!e || e.cleared) return;
  state.wrongCards[key] = { ...e, cleared: now() };
  save();
}
export const wrongCardList = () => Object.entries(state.wrongCards)
  .filter(([key, e]) => !e.cleared && state.cards[key])
  .map(([key, e]) => ({ key, ...e, r: refFromKey(key) }))
  .sort((a, b) => b.last - a.last);

export function unsuspend(key) {
  const p = state.cards[key];
  Object.assign(p, { suspended: false, lapses: 0, relearning: false, isNew: true, interval: 0, due: startOfDay(now()), check: null, last: now() });
  save();
}

// ── Merging two copies (two devices, or a backup file) ─────────────────────────────

export function merge(a, b) {
  const A = normalize(serialize(a)), B = normalize(serialize(b));
  const out = emptyProgress();
  const keys = new Set([...Object.keys(A.cards), ...Object.keys(B.cards)]);
  for (const k of keys) {
    const x = A.cards[k], y = B.cards[k];
    const stamp = c => Math.max(c.last || 0, c.edited || 0);
    out.cards[k] = !x ? y : !y ? x : (stamp(y) > stamp(x) ? y : x);
  }
  for (const k of new Set([...Object.keys(A.started), ...Object.keys(B.started)])) {
    const x = A.started[k], y = B.started[k], ex = A.startedEdit[k] || 0, ey = B.startedEdit[k] || 0;
    // A start date changed by hand (or a restart) wins over the older one; otherwise keep the earliest.
    if (ex || ey) { out.started[k] = ey > ex ? y : x; out.startedEdit[k] = Math.max(ex, ey); }
    else out.started[k] = x && y ? Math.min(x, y) : (x || y);
  }
  for (const k of new Set([...Object.keys(A.notes), ...Object.keys(B.notes)])) {
    const x = A.notes[k], y = B.notes[k];
    out.notes[k] = !x ? y : !y ? x : ((y.updated || 0) > (x.updated || 0) ? y : x);
  }
  for (const day of new Set([...Object.keys(A.log), ...Object.keys(B.log)])) {
    const x = A.log[day] || {}, y = B.log[day] || {}, merged = {};
    for (const dev of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const ex = x[dev], ey = y[dev];
      const size = e => e ? e.w + e.k + e.g : -1;
      merged[dev] = size(ey) > size(ex) ? ey : ex;
    }
    out.log[day] = merged;
  }
  for (const k of new Set([...Object.keys(A.wordbook), ...Object.keys(B.wordbook)])) {
    const x = A.wordbook[k], y = B.wordbook[k];
    const stamp = w => w ? Math.max(w.added || 0, w.removed || 0) : -1;
    out.wordbook[k] = stamp(y) > stamp(x) ? y : x;
  }
  for (const k of new Set([...Object.keys(A.wrongNote), ...Object.keys(B.wrongNote)])) {
    const x = A.wrongNote[k], y = B.wrongNote[k];
    const stamp = e => e ? Math.max(e.last || 0, e.cleared || 0) : -1;
    out.wrongNote[k] = stamp(y) > stamp(x) ? y : x;
  }
  for (const k of new Set([...Object.keys(A.wrongCards), ...Object.keys(B.wrongCards)])) {
    const x = A.wrongCards[k], y = B.wrongCards[k];
    const stamp = e => e ? Math.max(e.last || 0, e.cleared || 0) : -1;
    out.wrongCards[k] = stamp(y) > stamp(x) ? y : x;
  }
  for (const k of new Set([...Object.keys(A.goodQ), ...Object.keys(B.goodQ)])) {
    const x = A.goodQ[k], y = B.goodQ[k];
    out.goodQ[k] = goodStamp(y) > goodStamp(x) ? y : x;
  }
  out.settings = (B.settings.updated || 0) > (A.settings.updated || 0) ? B.settings : A.settings;
  out.updated = Math.max(A.updated || 0, B.updated || 0);
  return out;
}
