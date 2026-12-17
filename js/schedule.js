// Review rules. Intervals are counted from the previous review day.
// Words/kanji: 1 → 3 → 7 → 14 → 30 → 60 days, then graduated.
// Grammar: 1 → 4 → 10 → 25 → 60 days, then mastered with a check every 120 days.

import { dayFrom, startOfDay, daysBetween, dayKey } from './util.js';

export const LADDER = [1, 3, 7, 14, 30, 60];
export const GLADDER = [1, 4, 10, 25, 60];
export const MAINT = 120;
export const LEECH = 6;
export const KNOWN_FIRST = 7;           // [이미 앎] sends a new card's first review here
const BALANCE_FROM = { flash: 7, grammar: 10 };
const SPREAD = 0.15;

const nextStep = (iv, ladder) => { const n = ladder.find(x => x > iv); return n === undefined ? null : n; };

// A review done late and still answered correctly earns credit for the time it actually held:
// the next interval is at least the largest ladder step not longer than half the real gap.
// e.g. interval 1 reviewed 16 days later → 7 days (not 3). Interval 3 reviewed 6 days later → 7 days (unchanged).
export function lateCredit(prevLast, t, ladder) {
  if (!prevLast) return 0;
  const half = daysBetween(prevLast, t) / 2;
  return ladder.filter(x => x <= half).pop() || 0;
}

export const freshCard = t => ({
  interval: 0, due: startOfDay(t), last: null, lapses: 0, isNew: true, relearning: false, resume: 1,
  graduated: false, suspended: false, wrongParts: {}, lastWrong: [], lastQ: null, check: null, edited: 0,
});
const DEFAULTS = freshCard(0);

// Strip default values when saving so progress.json stays small.
export function packCard(p) {
  const o = {};
  for (const [k, v] of Object.entries(p)) {
    const d = DEFAULTS[k];
    if (k === 'due') { o.due = v; continue; }
    if (v === d) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length && k === 'wrongParts') continue;
    if (Array.isArray(v) && !v.length) continue;
    o[k] = v;
  }
  return o;
}
export const unpackCard = o => ({ ...freshCard(0), ...o, wrongParts: { ...(o.wrongParts || {}) }, lastWrong: [...(o.lastWrong || [])] });

// Load balancing: for long intervals pick the least busy day within ±15%.
export function makeBalancer(cards) {
  const counts = new Map();
  for (const [key, p] of Object.entries(cards)) {
    if (p.suspended || (p.graduated && !key.startsWith('g:'))) continue;
    const k = p.due;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return {
    place(interval, t, family) {
      const from = BALANCE_FROM[family];
      if (interval < from) return dayFrom(interval, t);
      const lo = Math.max(1, Math.round(interval * (1 - SPREAD))), hi = Math.round(interval * (1 + SPREAD));
      let best = null, bestCount = Infinity, bestGap = Infinity;
      for (let d = lo; d <= hi; d++) {
        const day = dayFrom(d, t), c = counts.get(day) || 0, gap = Math.abs(d - interval);
        if (c < bestCount || (c === bestCount && gap < bestGap)) { best = day; bestCount = c; bestGap = gap; }
      }
      return best;
    },
    move(oldDue, newDue) {
      if (oldDue != null) counts.set(oldDue, Math.max(0, (counts.get(oldDue) || 0) - 1));
      if (newDue != null) counts.set(newDue, (counts.get(newDue) || 0) + 1);
    },
  };
}

const simplePlace = { place: (iv, t) => dayFrom(iv, t), move() {} };

// grade: 'c' correct, 'p' partial (△), 'w' wrong (✕), 'k' already known (new cards only).
export function applyFlash(p, grade, t, bal = simplePlace) {
  const oldDue = p.due, prevLast = p.last;
  p.last = t;
  if (p.check) {
    const chk = p.check; p.check = null;
    if (grade === 'c' || grade === 'k') {
      if (chk.graduated) { p.graduated = true; bal.move(oldDue, null); return; }
      if (chk.due > startOfDay(t)) { p.interval = chk.interval; p.due = chk.due; bal.move(oldDue, p.due); return; }
      p.interval = chk.interval; p.relearning = chk.relearning; p.resume = chk.resume;
      grade = 'c';
    } else {
      p.interval = chk.graduated ? LADDER[LADDER.length - 1] : chk.interval;
      p.graduated = false; p.relearning = chk.relearning; p.resume = chk.resume;
    }
  }
  if (p.isNew) {
    p.isNew = false;
    p.interval = grade === 'k' ? KNOWN_FIRST : 1;
    p.due = bal.place(p.interval, t, 'flash');
    bal.move(oldDue, p.due);
    return;
  }
  if (grade === 'c' || grade === 'k') {
    if (p.relearning) { p.relearning = false; p.interval = p.resume; }
    else {
      const n = nextStep(p.interval, LADDER);
      if (n === null) { p.graduated = true; bal.move(oldDue, null); return; }
      p.interval = Math.max(n, lateCredit(prevLast, t, LADDER));
    }
    p.due = bal.place(p.interval, t, 'flash');
  } else {
    const before = p.relearning ? 1 : p.interval;
    p.lapses++; p.relearning = true;
    p.resume = before >= 14 ? 7 : before >= 7 ? 3 : 1;
    p.due = dayFrom(1, t);
    if (p.lapses >= LEECH) p.suspended = true;
  }
  bal.move(oldDue, p.suspended ? null : p.due);
}

// ease: 'h' hard, 'n' normal, 'e' easy.
export function applyGrammar(p, correct, ease, t, bal = simplePlace) {
  const oldDue = p.due, prevLast = p.last;
  p.last = t; p.isNew = false;
  if (correct) {
    if (p.graduated) p.interval = MAINT;
    else if (ease === 'n') { const n = nextStep(p.interval, GLADDER); if (n === null) { p.graduated = true; p.interval = MAINT; } else p.interval = n; }
    else if (ease === 'h') p.interval = Math.max(p.interval + 1, Math.round(p.interval * 1.3));
    else { const a = nextStep(p.interval, GLADDER), b = a === null ? null : nextStep(a, GLADDER); if (b === null) { p.graduated = true; p.interval = MAINT; } else p.interval = b; }
    if (!p.graduated) p.interval = Math.max(p.interval, lateCredit(prevLast, t, GLADDER));
  } else {
    p.lapses++; p.graduated = false;
    p.interval = p.interval < 14 ? 1 : Math.max(1, Math.round(p.interval * 0.2));
  }
  p.due = bal.place(p.interval, t, 'grammar');
  bal.move(oldDue, p.due);
}

// How urgent a due card is: days overdue divided by its interval. New cards come last.
export function urgency(p, t) {
  if (p.isNew) return -1;
  const late = Math.max(0, daysBetween(p.due, t));
  return late / Math.max(1, p.interval);
}

// Future daily load if every review is answered correctly (for the [학습 시작] estimate).
// entries: [{ p, family }] with family 'flash' | 'grammar'. Returns counts for the next `days` days.
export function projectLoad(entries, t, days = 30) {
  const today = startOfDay(t), counts = new Array(days + 1).fill(0);
  const add = due => { const d = daysBetween(today, due); if (d >= 0 && d <= days) counts[d]++; };
  for (const { p, family } of entries) {
    if (p.suspended) continue;
    const ladder = family === 'grammar' ? GLADDER : LADDER;
    if (family === 'flash' && p.graduated) continue;
    let iv = p.isNew ? 0 : p.interval, due = p.isNew ? today : Math.max(p.due, today);
    if (p.isNew) { add(today); iv = 1; due = dayFrom(1, today); }
    for (let guard = 0; guard < 12 && daysBetween(today, due) <= days; guard++) {
      add(due);
      const n = p.graduated && family === 'grammar' ? MAINT : nextStep(iv, ladder);
      if (n === null) { if (family === 'grammar') { iv = MAINT; due = dayFrom(MAINT, due); continue; } break; }
      iv = p.relearning && guard === 0 ? p.resume : n;
      due = dayFrom(iv, due);
    }
  }
  return counts;
}

export const dueKey = p => dayKey(p.due);
