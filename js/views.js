// Screens outside the review session.

import { esc, pill, now, startOfDay, fmtDate, fmtDateTime, daysUntil, dayFrom, getOffsetDays, dayKey } from './util.js';
import { COURSES, DAYS, G, K, W, KIND, PACKS, gLabel, dayLabel, refFromKey, itemTitle, locate, cardsIn, isVisible } from './content.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { glossRange } from './gloss.js';
import { FONTS, currentFont } from './fonts.js';

export const SECTIONS = [
  ['home', '오늘의 복습', '⌂'], ['courses', '코스', '▤'], ['words', '단어장', '＋'], ['weak', '약점', '△'], ['settings', '설정', '⚙'],
];

export function homeScreen(ui) {
  const s = store.summary(), st = store.state;
  let h = `
    <div class="tiles">
      <div class="tile"><span class="dot" style="background:var(--accent)"></span><span class="n">${s.n}</span><span class="l">새 카드</span></div>
      <div class="tile"><span class="dot" style="background:var(--warn)"></span><span class="n">${s.f}</span><span class="l">단어·한자 복습</span></div>
      <div class="tile"><span class="dot" style="background:var(--purple)"></span><span class="n">${s.g}</span><span class="l">문법 복습</span></div>
    </div>`;
  for (const x of store.staleDays()) {
    const e = DAYS[x.id]; if (!e) continue;
    h += `<div class="group"><div class="row confirm stack"><div class="grow">
        <b>${esc(e.course.title)} · ${esc(dayLabel(e.day))} 복습이 ${x.maxLate}일 밀렸어요</b>
        <p class="muted">카드 ${x.late}장이 일주일 넘게 밀려 있어요. [다시 학습]을 누르면 이 Day의 카드 ${x.total}장이 새 카드로 돌아가 처음부터 시작해요. 메모는 남아요.</p>
      </div><div class="confirm-btns"><button class="btn small" data-a="restartDay" data-v="${esc(x.id)}">다시 학습</button><button class="btn small ghost" data-a="keepAsIs" data-v="${esc(x.id)}">그대로 복습</button></div></div></div>`;
  }
  if (s.w) h += `<p class="muted">문법 ${s.w}개는 하루 상한(${store.cap()}문항) 때문에 내일로 넘어가요.</p>`;
  if (s.overdue) h += `<p class="muted">밀린 카드 ${s.overdue}장이 있어요. 오래 밀린 것보다 간격이 짧은 카드가 먼저 나와요.</p>`;
  s.rep = s.rep || 0;
  const any = s.total + s.rep;
  const label = s.total ? `복습 시작 (${s.total}장${s.rep ? ` + 다시 보기 ${s.rep}장` : ''})` : s.rep ? `다시 보기 이어 하기 (${s.rep}장)` : '오늘 복습 끝!';
  h += `<button class="btn" data-a="push" data-v="review:" ${any ? '' : 'disabled'}>${label}</button>`;
  if (any) h += '<p class="muted">중간에 닫아도 채점한 카드는 저장돼요. 나중에 다시 누르면 남은 카드부터 이어져요.</p>';
  if (!Object.keys(st.started).length) h += '<p class="info">코스에서 Day를 골라 [학습 시작]을 누르면 그날부터 복습이 시작돼요.</p>';
  if (store.local.syncError) h += `<p class="info warn-text">동기화: ${esc(store.local.syncError)}</p>`;
  return h + calendarView(ui);
}

function calendarView(ui) {
  if (ui.month === null) { const d = new Date(now()); ui.month = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  const m = new Date(ui.month), y = m.getFullYear(), mo = m.getMonth();
  const lead = m.getDay(), count = new Date(y, mo + 1, 0).getDate();
  const days = store.studiedDays(), today = startOfDay(now()), st = store.streak();
  let cells = ['일', '월', '화', '수', '목', '금', '토'].map(w => `<span class="cal-wd">${w}</span>`).join('');
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  for (let d = 1; d <= count; d++) {
    const t = new Date(y, mo, d).getTime();
    const cls = ['cal-day', days.has(t) ? 'on' : '', t === today ? 'today' : '', ui.selDay === t ? 'sel' : ''].join(' ');
    cells += `<button class="${cls}" data-a="selDay" data-v="${t}" aria-label="${mo + 1}월 ${d}일${days.has(t) ? ', 공부함' : ''}">${d}</button>`;
  }
  return `<section class="cal" aria-label="학습 기록 달력">
    <div class="cal-head"><span class="streak ${st ? '' : 'none'}">${st ? `${st}일 연속` : '오늘 시작해 볼까요?'}</span>
      <span class="cal-nav"><button data-a="month" data-v="-1" aria-label="이전 달">‹</button><b>${y}년 ${mo + 1}월</b><button data-a="month" data-v="1" aria-label="다음 달">›</button></span></div>
    <div class="cal-grid">${cells}</div>
    ${ui.selDay !== null ? dayRecordView(ui.selDay) : ''}</section>`;
}

function dayRecordView(t) {
  const r = store.dayRecord(t), d = new Date(t);
  let h = `<div class="cal-rec"><b>${d.getFullYear()}년 ${fmtDate(t)}</b>`;
  if (!r.w && !r.k && !r.g && !r.started.length) return h + '<p class="muted">이날은 공부한 기록이 없어요.</p></div>';
  h += `<div class="cal-stats"><span><b>${r.w}</b>단어</span><span><b>${r.k}</b>한자</span><span><b>${r.g}</b>문법</span></div><div>맞힘 ${r.c} · 틀림 ${r.x}</div>`;
  h += r.started.map(id => `<div>▶ ${esc(DAYS[id].course.title)} ${esc(dayLabel(DAYS[id].day))} 시작</div>`).join('');
  const link = (key, cls) => { const to = locate(key); return to ? `<button class="link ${cls}" data-a="push" data-v="${esc(to)}">${esc(itemTitle(refFromKey(key)))} ›</button>` : `<div>${esc(itemTitle(refFromKey(key)))}</div>`; };
  if (r.wrong.length) h += '<b class="sub">틀린 항목</b>' + r.wrong.map(k => link(k, 'bad-text')).join('');
  if (r.grad.length) h += '<b class="sub">졸업·마스터</b>' + r.grad.map(k => link(k, 'good-text')).join('');
  return h + '</div>';
}

export function coursesScreen() {
  if (!COURSES.length) return '<p class="info">아직 책 데이터가 없어요. 설정에서 GitHub를 연결하면 비공개 저장소의 데이터를 받아요.</p>';
  const byPack = new Map();
  for (const c of COURSES) { if (!byPack.has(c.pack)) byPack.set(c.pack, []); byPack.get(c.pack).push(c); }
  let h = '';
  for (const [pack, list] of byPack) {
    h += `<div class="group-title">${esc(pack.title)}${pack.temporary ? ' · 임시' : ''}</div><div class="group">` + list.map(c => {
      const started = c.days.filter(d => store.state.started[d.id]).length;
      return `<button class="row" data-a="push" data-v="course:${esc(c.id)}"><span class="grow"><span class="t">${esc(c.title)}</span><br><span class="s">${c.days.length}개 단위 · 시작 ${started}개</span></span><span class="chev">›</span></button>`;
    }).join('') + '</div>';
  }
  return h;
}

export function daysScreen(courseId) {
  const c = COURSES.find(x => x.id === courseId);
  if (!c) return '<p class="info">이 코스를 찾을 수 없어요.</p>';
  return '<div class="group">' + c.days.map(d => {
    const st = store.state.started[d.id];
    const n = cardsIn(d).length / (c.kind === 'grammar' ? 1 : 2);
    const pages = d.pages ? ` · ${esc(d.pages)}쪽` : '';
    return `<button class="row" data-a="push" data-v="day:${esc(d.id)}"><span class="grow"><span class="t">${esc(dayLabel(d))}</span> <span class="s">${n}개${pages}</span></span>${st ? pill('✓ ' + fmtDate(st), 'green') : '<span class="s">시작 전</span>'}<span class="chev">›</span></button>`;
  }).join('') + '</div>';
}

function cardStatus(keys) {
  const ps = keys.map(k => store.state.cards[k]).filter(Boolean);
  if (!ps.length) return '';
  if (ps.some(p => p.suspended)) return pill('보류', 'orange');
  if (ps.every(p => p.graduated)) return pill('졸업', 'green');
  const soon = Math.min(...ps.filter(p => !p.graduated).map(p => daysUntil(p.due)));
  return pill(soon <= 0 ? '오늘' : `${soon}일 뒤`, 'indigo');
}

export function dayScreen(dayId, ui) {
  const e = DAYS[dayId];
  if (!e) return '<p class="info">이 Day를 찾을 수 없어요.</p>';
  const { course: c, day: d } = e;
  const st = store.state.started[d.id];
  const gram = c.kind === 'grammar';
  let start;
  const n = (d.words || []).length * 2 + (d.kanji || []).length * 2 + (d.grammar || []).length;
  const today = dayKey(now());
  const dateInput = v => `<label class="date-pick">학습한 날짜 <input type="date" id="start-date" value="${v}" max="${today}"></label>`;
  const edit = ui.dayEdit && ui.dayEdit.id === d.id ? ui.dayEdit.mode : null;
  if (st && edit === 'date') {
    start = `<div class="row confirm stack"><div class="grow">
        <b>시작한 날짜 바꾸기</b>
        ${dateInput(dayKey(st))}
        <p class="muted">아직 복습하지 않은 카드는 이 날짜에 처음 배운 것으로 보고 복습 일정을 다시 잡아요. 이미 복습한 카드는 실제 기록대로 둬요.</p>
      </div><div class="confirm-btns"><button class="btn small" data-a="saveStartDate" data-v="${esc(d.id)}">저장</button><button class="btn small ghost" data-a="cancelDay">취소</button></div></div>`;
  } else if (st && edit === 'restart') {
    start = `<div class="row confirm stack"><div class="grow">
        <b>${esc(dayLabel(d))} · 처음부터 다시 학습할까요?</b>
        <p class="muted">이 Day의 카드 ${n}장이 지금까지의 복습 기록 없이 새 카드로 돌아가요. ${gram ? '내일부터 문법 복습이 다시 시작돼요.' : '오늘 복습에 새 카드로 들어가요.'} 메모와 오답 노트는 남아요.</p>
      </div><div class="confirm-btns"><button class="btn small" data-a="restartDay" data-v="${esc(d.id)}">다시 학습</button><button class="btn small ghost" data-a="cancelDay">취소</button></div></div>`;
  } else if (st) {
    start = `<div class="row"><span class="grow good-text">✓ ${fmtDate(st)}에 시작했어요</span><button class="btn small ghost" data-a="prevDay" data-v="${esc(d.id)}">‹ 전날로</button></div>
      <div class="row day-tools"><button class="btn small ghost" data-a="editDay" data-v="date|${esc(d.id)}">날짜 바꾸기</button><button class="btn small ghost" data-a="editDay" data-v="restart|${esc(d.id)}">처음부터 다시 학습</button></div>`;
  } else if (ui.confirmDay === d.id) {
    const est = store.loadEstimate(d.id);
    start = `<div class="row confirm stack"><div class="grow">
        <b>${esc(dayLabel(d))} 학습을 시작할까요?</b>
        ${dateInput(today)}
        <p class="muted">이미 공부한 Day라면 그날 날짜를 고르세요. 그 날짜를 기준으로 복습 일정이 잡혀요.</p>
        <p class="muted">시작하면 앞으로 30일 동안 하루 복습이 평균 약 ${est.after.avg}장(가장 많은 날 ${est.after.max}장)이 돼요. 지금은 평균 약 ${est.before.avg}장이에요.</p>
        ${est.backlog ? `<p class="warn-text">밀린 복습이 ${est.backlog}장 있어요. 먼저 복습하고 시작해도 돼요.</p>` : ''}
      </div><div class="confirm-btns"><button class="btn small" data-a="startDay" data-v="${esc(d.id)}">시작</button><button class="btn small ghost" data-a="cancelDay">취소</button></div></div>`;
  } else {
    start = `<button class="row" data-a="askDay" data-v="${esc(d.id)}"><span class="grow"><span class="t accent-text">▶ ${gram ? '책·수업에서 배웠어요 · 복습 시작' : '학습 시작'}</span><br><span class="s">${gram ? '누르면 내일부터 이 Day의 문법 복습이 시작돼요.' : '누르면 오늘 복습에 이 Day의 새 카드가 들어가요.'}</span></span></button>`;
  }
  let html = `<div class="group">${start}</div>`;
  if (d.words) {
    const mode = ui.wordView || 'all';
    const seg = [['all', '전체'], ['jp', '일본어만'], ['ko', '한글만']].map(([v, l]) => `<button data-a="wordView" data-v="${v}" aria-pressed="${mode === v}">${l}</button>`).join('');
    html += `<div class="group-title">단어 ${d.words.length}개</div><div class="seg" role="group" aria-label="단어 보기">${seg}</div>`;
    if (mode !== 'all') html += `<p class="muted small seg-hint">가려진 부분은 눌러서 확인해요.</p>`;
    html += `<div class="group">` + d.words.map(w => {
      const open = mode === 'all' || ui.reveal.has(w.id);
      const hideJp = mode === 'ko' && !open, hideKo = mode === 'jp' && !open;
      const jp = mode === 'jp' && !open
        ? `<span class="t jp word">${esc(w.word)}</span>`
        : `<span class="t jp word${hideJp ? ' hid' : ''}">${esc(w.word)}</span><br><span class="s jp${hideJp ? ' hid' : ''}">${esc(w.reading)}</span>`;
      const ko = `<span class="meaning${hideKo ? ' hid' : ''}">${esc(w.meaning)}${w.syn ? `<br><span class="jp small${hideJp ? ' hid' : ''}">≒ ${esc(w.syn.word)}</span>` : ''}</span>`;
      const inner = `<span class="grow">${jp}</span>${ko}${cardStatus(['wj:' + w.id, 'wk:' + w.id])}`;
      return mode === 'all' ? `<div class="row">${inner}</div>` : `<button class="row" data-a="reveal" data-v="${esc(w.id)}" aria-expanded="${open}">${inner}</button>`;
    }).join('') + '</div>';
  }
  if (d.kanji) html += `<div class="group-title">한자</div><div class="group">` + d.kanji.map(k => `<div class="row"><span class="kanji-row jp">${esc(k.character)}</span><span class="grow"><span class="jp">음 ${esc((k.onyomi || []).join('・') || '-')}　훈 ${esc((k.kunyomi || []).join('・') || '-')}</span><br><span class="s">${esc([k.koreanReading, k.meaning].filter(Boolean).join(' · '))}</span></span>${cardStatus(['kj:' + k.id, 'km:' + k.id])}</div>`).join('') + '</div>';
  if (d.grammar) html += `<div class="group-title">문법</div><div class="group">` + d.grammar.map(g => `<button class="row" data-a="push" data-v="gram:${esc(g.id)}"><span class="grow"><span class="t">${esc(gLabel(g))}</span><br><span class="s">${esc(g.meaning || '')}${(g.questions || []).length ? '' : ' · 문제 준비 중'}</span></span>${cardStatus(['g:' + g.id])}<span class="chev">›</span></button>`).join('') + '</div>';
  return html;
}

export function gramScreen(gid) {
  const g = G[gid];
  if (!g) return '<p class="info">이 문법을 찾을 수 없어요.</p>';
  const p = store.state.cards['g:' + gid];
  let h = `<div class="gram-head"><div class="gram-title jp">${esc(g.title)}</div>${g.meaning ? `<div class="gram-mean">${esc(g.meaning)}</div>` : ''}</div>`;
  if (g.description) h += `<div class="group"><div class="row">${esc(g.description)}</div></div>`;
  if (g.tip) h += `<div class="tip"><b>TIP</b> ${esc(g.tip)}</div>`;
  if (g.connection) h += `<div class="group-title">접속</div><div class="group"><div class="row jp">${esc(g.connection)}</div></div>`;
  if ((g.examples || []).length) h += `<div class="group-title">예문</div><div class="group">${g.examples.map(ex => `<div class="row"><span class="grow"><span class="jp ex-jp">${esc(ex.jp)}</span><br><span class="s">${esc(ex.ko)}</span></span></div>`).join('')}</div>`;
  const nk = store.noteKey({ kind: 'g', id: gid }), memo = (store.state.notes[nk] || {}).memo || '';
  h += `<div class="group-title">메모</div><textarea class="gram-memo" data-note="${esc(nk)}" placeholder="수업 필기, 헷갈리는 점, 나만의 예문을 적어 두세요">${esc(memo)}</textarea><p class="memo-status" id="memo-status">쓰는 대로 저장돼요</p>`;
  h += `<div class="group-title">내 복습 상태</div><div class="group">${p ? `
      <div class="row"><span class="grow">상태</span>${p.graduated ? '마스터' : '복습 중'}</div>
      <div class="row"><span class="grow">지금 간격</span>${p.interval}일</div>
      <div class="row"><span class="grow">다음 복습</span>${fmtDate(p.due)}</div>
      <div class="row"><span class="grow">틀린 횟수</span>${p.lapses}번</div>` : '<div class="empty">아직 복습을 시작하지 않았어요.</div>'}</div>`;
  if (g.page) h += `<p class="src">교재 ${esc(g.page)}쪽</p>`;
  return h;
}

export function weakScreen() {
  const entries = Object.entries(store.state.cards).map(([key, p]) => ({ r: refFromKey(key), p })).filter(x => KIND[x.r.kind]);
  const flash = entries.filter(x => x.r.kind !== 'g' && Object.keys(x.p.wrongParts).length)
    .map(x => ({ ...x, parts: Object.entries(x.p.wrongParts).sort((a, b) => b[1] - a[1]), total: Object.values(x.p.wrongParts).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total).slice(0, 100);
  const gram = entries.filter(x => x.r.kind === 'g' && x.p.lapses > 0).sort((a, b) => b.p.lapses - a.p.lapses);
  const susp = entries.filter(x => x.p.suspended).length;
  const wrongN = store.wrongList().length, cardN = store.wrongCardList().length;
  return `
    <div class="group">
      <button class="row" data-a="push" data-v="wrongcards:"><span class="grow"><span class="t">틀린 카드</span><br><span class="s">복습에서 △·✕로 답한 단어·한자를 카드로 다시 봐요. 복습 일정과는 따로예요.</span></span><span class="s">${cardN}장</span><span class="chev">›</span></button>
      <button class="row" data-a="push" data-v="wrongnote:"><span class="grow"><span class="t">문법 오답노트</span><br><span class="s">틀린 문법 문제를 언제든 다시 풀어요. 복습 일정과는 따로예요.</span></span><span class="s">${wrongN}문제</span><span class="chev">›</span></button>
      <button class="row" data-a="push" data-v="susp:"><span class="grow">보류함</span><span class="s">${susp}장</span><span class="chev">›</span></button>
    </div>
    <div class="group-title">자주 틀린 곳 · 단어·한자</div><div class="group">${flash.length ? flash.map(x => `<div class="row"><span class="grow"><span class="t">${esc(itemTitle(x.r))}</span><br><span class="s">${esc(KIND[x.r.kind].label)}</span><br><span class="warn-text small">${x.parts.map(([n, c]) => `${esc(n)} ${c}번`).join(' · ')}</span></span></div>`).join('') : '<div class="empty">아직 △로 체크한 기록이 없어요.</div>'}</div>
    <div class="group-title">자주 틀리는 문법</div><div class="group">${gram.length ? gram.map(x => `<button class="row" data-a="push" data-v="gram:${esc(x.r.id)}"><span class="grow">${esc(itemTitle(x.r))}</span><span class="bad-text">${x.p.lapses}번</span><span class="chev">›</span></button>`).join('') : '<div class="empty">아직 틀린 문법이 없어요.</div>'}</div>`;
}

export function suspScreen() {
  const list = Object.entries(store.state.cards).filter(([, p]) => p.suspended).map(([k]) => refFromKey(k)).filter(r => KIND[r.kind]);
  return `<div class="group">${list.length ? list.map(r => `<div class="row"><span class="grow"><span class="t">${esc(itemTitle(r))}</span><br><span class="s">${esc(KIND[r.kind].label)}</span></span><button class="btn small ghost" data-a="unsusp" data-v="${esc(r.key)}">다시 꺼내기</button></div>`).join('') : '<div class="empty">보류함이 비어 있어요.</div>'}</div>
    <p class="muted">6번 틀린 카드는 여기로 옮겨져 복습에 나오지 않아요. 다시 꺼내면 새 카드처럼 처음부터 시작해요.</p>`;
}

// One wrong card in the list. mode: all, jp (Japanese only) or ko (Korean meaning only); tapping shows the hidden part.
function wrongCardRow(x, mode, revealed) {
  const w = x.r.kind === 'wj' || x.r.kind === 'wk' ? W[x.r.id] : null, k = w ? null : K[x.r.id];
  const jpText = w ? w.word : k ? k.character : x.r.id;
  const reading = w ? w.reading : k ? [(k.onyomi || []).join('・'), (k.kunyomi || []).join('・')].filter(Boolean).join(' / ') : '';
  const meaning = w ? w.meaning : k ? k.meaning : '';
  const open = mode === 'all' || revealed, hideJp = mode === 'ko' && !open, hideKo = mode === 'jp' && !open;
  const inner = `<span class="grow"><span class="t jp word${hideJp ? ' hid' : ''}">${esc(jpText)}</span>${reading ? `<br><span class="s jp${open ? '' : ' hid'}">${esc(reading)}</span>` : ''}<br><span class="s">${esc(KIND[x.r.kind].label)} · ${x.n}번 틀림 · 마지막 ${fmtDate(x.last)}</span></span><span class="meaning${hideKo ? ' hid' : ''}">${esc(meaning)}</span>`;
  const main = mode === 'all' ? `<div class="row-main">${inner}</div>` : `<button class="row-main" data-a="reveal" data-v="${esc(x.key)}" aria-expanded="${open}">${inner}</button>`;
  return `<div class="row">${main}<button class="icon-btn" data-a="clearWrongCard" data-v="${esc(x.key)}" aria-label="목록에서 빼기">✕</button></div>`;
}

export function wrongCardsScreen(ui) {
  const mode = ui.wrongView || 'all';
  const list = store.wrongCardList();
  let h = '<p class="muted">오늘의 복습에서 △·✕로 답한 카드가 모여요. 복습에서는 같은 날 다시 나오지 않으니 여기서 넘겨 보세요. 여기서 보는 건 기록에 남지 않고, 복습에서 맞히면 자동으로 빠져요.</p>';
  h += `<button class="btn" data-a="cardPracticeAll" ${list.length ? '' : 'disabled'}>카드로 넘겨보기 (${list.length}장)</button>`;
  if (!list.length) return h + '<div class="group"><div class="empty">틀린 카드가 없어요.</div></div>';
  h += `<div class="seg" role="group" aria-label="틀린 카드 보기">${[['all', '전체'], ['jp', '일본어만'], ['ko', '뜻만']].map(([v, l]) => `<button data-a="wrongView" data-v="${v}" aria-pressed="${mode === v}">${l}</button>`).join('')}</div>`;
  if (mode !== 'all') h += '<p class="muted small seg-hint">가려진 부분은 눌러서 확인해요.</p>';
  return h + `<div class="group">${list.map(x => wrongCardRow(x, mode, ui.reveal.has(x.key))).join('')}</div>`;
}

export function wrongNoteScreen() {
  const list = store.wrongList();
  let h = '<p class="muted">복습이나 다시 풀기에서 틀린 문법 문제가 모여요. 여기서 푸는 건 연습이라 복습 일정이 바뀌지 않아요. 맞히면 오답노트에서 뺄 수 있어요.</p>';
  h += `<button class="btn" data-a="practiceAll" ${list.length ? '' : 'disabled'}>전부 다시 풀기 (${list.length}문제)</button>`;
  if (!list.length) return h + '<div class="group"><div class="empty">틀린 문법 문제가 없어요.</div></div>';
  const byGram = new Map();
  for (const x of list) { const gid = x.q.grammarId; if (!byGram.has(gid)) byGram.set(gid, []); byGram.get(gid).push(x); }
  for (const [gid, xs] of byGram) {
    h += `<div class="group-title">${esc(G[gid] ? gLabel(G[gid]) : gid)}</div><div class="group">` + xs.map(x => {
      const text = x.q.prompt || (x.q.passage ? `${x.q.passage.title || '지문'} · ${x.q.number}번 빈칸` : '');
      return `<button class="row" data-a="practice" data-v="${esc(x.qid)}"><span class="grow"><span class="jp">${esc(text)}</span><br><span class="s">${x.n}번 틀림 · 마지막 ${fmtDate(x.last)}</span></span><span class="accent-text small b">풀기</span></button>`;
    }).join('') + '</div>';
  }
  return h;
}

// 완성 문장: the question with its blank filled by the answer (answer in bold, words tappable,
// furigana from q.furi = [[start, end, reading], …] when on).
function filledSentence(q, furi) {
  const [before, after = ''] = q.prompt.split('（　　）'), ans = q.choices[q.answer];
  const s = before + ans + after, A = before.length, Z = A + ans.length;
  const segs = furi ? (q.furi || []) : [];
  const inner = (a, b) => {
    let o = '', i = a;
    for (const [x, y, r] of segs) {
      if (x < i || y > b) continue;
      o += esc(s.slice(i, x)) + `<ruby>${esc(s.slice(x, y))}<rt>${esc(r)}</rt></ruby>`;
      i = y;
    }
    return o + esc(s.slice(i, b));
  };
  const part = (a, b) => glossRange(s, a, b, q.glosses, q.id, inner);
  return `${part(0, A)}<b class="ans">${part(A, Z)}</b>${part(Z, s.length)}`;
}
export const plainSentence = q => q.prompt.replace('（　　）', q.choices[q.answer]);
// The answer part of a translation is written "( … )"; show it bold without the brackets.
const koSentence = t => esc(t).replace(/\( ([^()]*?) \)/g, '<b>$1</b>');
const koPlain = t => String(t || '').replace(/\( ([^()]*?) \)/g, '$1');

function sentencesScreen(ui) {
  const list = store.goodList();
  const mode = ui.sentView;
  let h = `<div class="seg" role="group" aria-label="해석 보기">${[['all', '해석 같이 보기'], ['jp', '일본어만']].map(([v, l]) => `<button data-a="sentView" data-v="${v}" aria-pressed="${mode === v}">${l}</button>`).join('')}</div>`;
  h += `<div class="seg" role="group" aria-label="후리가나">${[['on', '후리가나 ON'], ['off', '후리가나 OFF']].map(([v, l]) => `<button data-a="furi" data-v="${v}" aria-pressed="${ui.furi === v}">${l}</button>`).join('')}</div>`;
  if (mode === 'jp') h += '<p class="muted small seg-hint">가려진 해석을 누르면 보여요.</p>';
  if (ui.sentUndo) h += `<div class="info row-undo">문장을 지웠어요. <button class="link" data-a="sentRestore" data-v="${esc(ui.sentUndo)}">되돌리기</button></div>`;
  h += `<p class="muted">문법 문제를 맞히면 빈칸을 채운 문장이 여기에 모여요 (${list.length}개). 단어를 누르면 뜻이, 🔊를 누르면 읽어 줘요.</p>`;
  if (!list.length) return h + '<div class="group"><div class="empty">아직 모은 문장이 없어요. 문법 복습에서 문제를 맞혀 보세요.</div></div>';
  h += '<div class="group">' + list.map(x => {
    const q = x.q, open = mode === 'all' || ui.reveal.has('s:' + x.qid);
    const ko = q.translation ? (open ? `<div class="s sent-ko">${koSentence(q.translation)}</div>` : `<button class="s sent-ko hid" data-a="reveal" data-v="s:${esc(x.qid)}" aria-label="해석 보기">${koSentence(q.translation)}</button>`) : '';
    const gl = G[q.grammarId] ? `<button class="link small" data-a="push" data-v="gram:${esc(q.grammarId)}">${esc(gLabel(G[q.grammarId]))} ›</button>` : '';
    const copy = plainSentence(q) + (q.translation ? '\n' + koPlain(q.translation) : '');
    return `<div class="row sent-row"><div class="grow"><div class="jp sent${ui.furi === 'on' ? ' furi' : ''}">${filledSentence(q, ui.furi === 'on')}</div>${ko}${gl}</div>
      <div class="sent-tools"><button class="icon-btn" data-a="speak" data-v="${esc(plainSentence(q))}" aria-label="소리 내어 읽기">🔊</button><button class="icon-btn" data-a="copySent" data-v="${esc(copy)}" aria-label="문장 복사">📋</button><button class="icon-btn" data-a="delSent" data-v="${esc(x.qid)}" aria-label="문장 삭제">🗑</button></div></div>`;
  }).join('') + '</div>';
  return h;
}

export function wordsScreen(ui) {
  const tabs = `<div class="seg" role="group" aria-label="단어장 종류">${[['words', '단어'], ['sents', '문장']].map(([v, l]) => `<button data-a="wordsTab" data-v="${v}" aria-pressed="${ui.wordsTab === v}">${l}</button>`).join('')}</div>`;
  if (ui.wordsTab === 'sents') return tabs + sentencesScreen(ui);
  const list = store.wordbookList();
  let h = tabs + '<p class="muted">문법 문제를 풀다가 모르는 단어를 누르고 [+]로 모은 단어예요. 오늘의 복습과는 따로, 원할 때 넘겨 봐요.</p>';
  h += `<button class="btn" data-a="flipStart" ${list.length ? '' : 'disabled'}>단어장 넘겨보기 (${list.length}개)</button>`;
  h += `<div class="group">${list.length ? list.map(w => `<div class="row"><span class="grow"><span class="t jp word">${esc(w.t)}</span><br><span class="s jp">${esc(w.r)}</span></span><span class="meaning">${esc(w.m)}</span><button class="icon-btn" data-a="removeWord" data-v="${esc(w.key)}" aria-label="${esc(w.t)} 삭제">✕</button></div>`).join('') : '<div class="empty">아직 모은 단어가 없어요.</div>'}</div>`;
  return h;
}

// ── AI에게 질문: what the screen shows, sent along with the question ──

const GENERAL = '일본어(JLPT N3)를 공부하고 있어.';
export function grammarContext(g) {
  const L = ['일본어(JLPT N3) 문법을 공부하고 있어.', `문법: ${g.title}${g.meaning ? ` (${g.meaning})` : ''}`];
  if (g.description) L.push(`설명: ${g.description}`);
  if (g.connection) L.push(`접속: ${g.connection}`);
  (g.examples || []).slice(0, 3).forEach(ex => L.push(`예문: ${ex.jp} — ${ex.ko}`));
  const memo = (store.state.notes[store.noteKey({ kind: 'g', id: g.id })] || {}).memo;
  if (memo) L.push(`내 메모: ${memo}`);
  return L.join('\n');
}
export function screenAskContext(ui) {
  const top = ui.stack[ui.stack.length - 1];
  if (ui.sheet && G[ui.sheet]) return grammarContext(G[ui.sheet]);
  if (top) {
    const i = top.indexOf(':'), type = top.slice(0, i), id = top.slice(i + 1);
    if (type === 'gram' && G[id]) return grammarContext(G[id]);
    if (type === 'day' && DAYS[id]) {
      const { course, day } = DAYS[id];
      const L = [`일본어 ${course.title} ${dayLabel(day)} 내용을 공부하고 있어.`];
      if (day.grammar) L.push(`이 Day의 문법: ${day.grammar.map(g => g.title).join(', ')}`);
      if (day.words) L.push(`단어 ${day.words.length}개: ${day.words.slice(0, 40).map(w => w.word).join(', ')}${day.words.length > 40 ? ' …' : ''}`);
      return L.join('\n');
    }
  }
  if (ui.section === 'words' && !top && ui.wordsTab === 'sents') return '일본어(JLPT N3) 문법 문제에서 맞힌 문장들을 읽으며 연습하고 있어.';
  return GENERAL;
}
export const askText = (ctx, question) => `${ctx}\n\n질문: ${question.trim() || '이걸 쉽게 설명해 줘. 헷갈리기 쉬운 비슷한 표현이 있으면 같이 비교해 줘.'}\n한국어로 답해 줘.`;
export function askSheet(ctx, draft) {
  return `<div class="sheet-back" data-a="askClose"></div><div class="sheet ask-sheet" role="dialog" aria-label="AI에게 질문">
    <header class="navbar"><h1>AI에게 질문</h1><button class="back" data-a="askClose">닫기</button></header>
    <div class="scroll"><div class="inner">
      <textarea id="ask-q" placeholder="궁금한 점을 적어요. 비워 두면 '쉽게 설명해 줘'로 물어봐요.">${esc(draft || '')}</textarea>
      <div class="two"><button class="btn" data-a="askGo" data-v="claude">Claude에게 묻기</button><button class="btn ghost" data-a="askGo" data-v="gemini">Gemini에게 묻기</button></div>
      <p class="muted small">지금 화면 내용과 질문이 함께 복사돼요. 앱이 열렸는데 입력칸이 비어 있으면 붙여넣기 하세요. 하던 곳은 그대로 남아 있어요.</p>
      <div class="group-title">같이 보내는 내용</div>
      <pre class="ask-ctx">${esc(ctx)}</pre>
    </div></div></div>`;
}

export function settingsScreen(ui) {
  const c = sync.config(), st = store.state;
  const last = store.local.lastSync ? fmtDateTime(store.local.lastSync) : '아직 없음';
  let h = `
    <div class="group-title">문법</div>
    <div class="group"><div class="row"><span class="grow">문법 하루 상한</span><span class="stepper"><button data-a="cap" data-v="-5" aria-label="5 줄이기">−</button><b>${store.cap()}문항</b><button data-a="cap" data-v="5" aria-label="5 늘리기">＋</button></span></div></div>
    <p class="muted">남은 문법 복습은 다음 날로 넘어가요.</p>

    <div class="group-title">GitHub 연결</div>
    <form class="group form" data-form="github" autocomplete="off">
      <label class="field"><span>사용자 이름</span><input name="owner" value="${esc(c.owner)}" autocapitalize="off" spellcheck="false"></label>
      <label class="field"><span>데이터 저장소</span><input name="repo" value="${esc(c.repo)}" autocapitalize="off" spellcheck="false" placeholder="예: japanese-data"></label>
      <label class="field"><span>토큰</span><input name="token" type="password" placeholder="${c.token ? '저장됨 (바꿀 때만 입력)' : 'github_pat_…'}" autocapitalize="off" spellcheck="false"></label>
      <div class="form-btns"><button class="btn small" type="submit">저장하고 연결 확인</button>${c.token ? '<button class="btn small ghost" type="button" data-a="forgetToken">이 기기에서 토큰 지우기</button>' : ''}</div>
      ${ui.ghMsg ? `<p class="info">${esc(ui.ghMsg)}</p>` : ''}
    </form>
    <p class="muted">토큰은 이 기기에만 저장돼요. 데이터 저장소 하나에 Contents 읽기·쓰기만 허용한 토큰을 쓰세요.</p>

    <div class="group-title">동기화</div>
    <div class="group">
      <div class="row"><span class="grow">마지막 동기화</span><span class="s">${esc(last)}</span></div>
      <div class="row"><span class="grow">올리지 않은 기록</span><span class="s">${store.local.dirty ? '있음' : '없음'}</span></div>
      ${store.local.syncError ? `<div class="row warn-text">${esc(store.local.syncError)}</div>` : ''}
      <div class="row"><button class="btn small" data-a="syncNow" ${sync.isConfigured() && !sync.status.busy ? '' : 'disabled'}>${sync.status.busy ? '동기화 중…' : '지금 동기화'}</button></div>
    </div>

    <div class="group-title">백업</div>
    <div class="group">
      <button class="row" data-a="exportBackup"><span class="grow">기록 내보내기 (파일 저장)</span><span class="chev">›</span></button>
      <label class="row file-row"><span class="grow">기록 불러오기 (합치기)</span><input type="file" accept="application/json,.json" data-file="backup"><span class="chev">›</span></label>
      ${ui.backupMsg ? `<div class="row">${esc(ui.backupMsg)}</div>` : ''}
    </div>

    <div class="group-title">콘텐츠</div>
    <div class="group">${PACKS.length ? PACKS.map(p => `<div class="row"><span class="grow"><span class="t">${esc(p.title)}</span><br><span class="s">${p.temporary ? '임시 데이터 · ' : ''}코스 ${p.courses.length}개</span></span><button class="switch" role="switch" aria-checked="${isVisible(p.packId)}" data-a="togglePack" data-v="${esc(p.packId)}" aria-label="${esc(p.title)} 보이기"><i></i></button></div>`).join('') : '<div class="empty">불러온 데이터가 없어요.</div>'}</div>

    <div class="group-title">글꼴</div>
    <div class="group"><button class="row" data-a="push" data-v="fonts:"><span class="grow">일본어 글꼴</span><span class="s">${esc(FONTS[currentFont()].name)}</span><span class="chev">›</span></button></div>

    <details class="group test">
      <summary class="row">테스트 도구</summary>
      <div class="row"><span class="grow">날짜 앞당기기 (복습 일정 확인용)<br><span class="s">${getOffsetDays() ? `지금 +${getOffsetDays()}일` : '꺼짐'} · ${fmtDate(now())}</span></span><button class="btn small ghost" data-a="offset" data-v="1">+1일</button><button class="btn small ghost" data-a="offset" data-v="0">되돌리기</button></div>
    </details>
    <p class="src">앱 버전 ${esc(ui.version)} · 기기 ${esc(store.deviceId())}</p>`;
  return h;
}

export function fontsScreen() {
  const cur = currentFont();
  const sample = `<span class="ruby-pair"><b>経験</b><small>けいけん</small></span> 子供のころからの夢を、ようやくかなえることができた。`;
  return '<p class="muted">일본어 글자에 쓸 글꼴을 골라요. 한국어는 Pretendard를 써요.</p>' + Object.entries(FONTS).map(([id, f]) => `
    <button class="font-card ${id === cur ? 'on' : ''}" data-a="setFont" data-v="${id}" aria-pressed="${id === cur}">
      <span class="font-name">${esc(f.name)}${id === cur ? ' ✓' : ''}</span>
      <span class="font-sample" style="font-family:${f.stack}">${sample}</span>
      <span class="font-sample big" style="font-family:${f.stack}">見 観 経 験 確 認</span>
      <span class="s">${esc(f.note)}</span>
    </button>`).join('');
}

// Review menu: everything at once, or one Day at a time.
function reviewScreen() {
  const s = store.summary(), rep = s.rep || 0, days = store.dueDays();
  if (!s.total && !rep) return '<div class="done"><div class="done-mark">✓</div><h2>오늘 복습 끝!</h2></div>';
  const sub = (n, r) => `${n}장${r ? ` + 다시 보기 ${r}장` : ''}`;
  const words = s.n + s.f;
  const row = (v, t, n, what) => `<button class="row" data-a="startSession" data-v="part:${v}" ${n ? '' : 'disabled'}><span class="grow"><span class="t">${t}</span><br><span class="s">${n ? `${what} · 모든 Day를 섞어서` : '오늘 할 것이 없어요'}</span></span><span class="chev">${n ? '▶' : '✓'}</span></button>`;
  let h = '<div class="group-title">전체 복습</div><div class="group">' + row('w', '단어·한자', words, `${words}장`) + row('g', '문법', s.g, `${s.g}문제`) + '</div>';
  if (days.length) {
    h += `<div class="group-title">Day별 복습</div><div class="group">` + days.map(x => {
      const e = DAYS[x.id];
      const what = [x.fresh ? (x.fresh < x.n ? `첫 학습 ${x.fresh}장` : '첫 학습') : '', x.round === 0 ? '마스터 확인' : x.round ? `${x.round}회차 복습` : ''].filter(Boolean).join(' · ');
      return `<button class="row" data-a="startSession" data-v="${esc(x.id)}"><span class="grow"><span class="t">${esc(e.course.title)} · ${esc(dayLabel(e.day))}</span><br><span class="s">${esc(what || '복습')} · ${sub(x.n, x.rep)}</span></span><span class="chev">▶</span></button>`;
    }).join('') + '</div>';
    h += '<p class="muted">Day를 먼저 복습하면 그 카드는 끝난 것으로 빠지고, [전체 복습]에는 남은 카드만 나와요.</p>';
  }
  return h;
}

export function currentScreen(ui) {
  const top = ui.stack[ui.stack.length - 1];
  if (!top) {
    const title = SECTIONS.find(s => s[0] === ui.section)[1];
    const body = { home: homeScreen, courses: coursesScreen, words: wordsScreen, weak: weakScreen, settings: settingsScreen }[ui.section](ui);
    return { title, body };
  }
  const i = top.indexOf(':'), type = top.slice(0, i), id = top.slice(i + 1);
  if (type === 'course') { const c = COURSES.find(x => x.id === id); return { title: c ? c.title : '코스', body: daysScreen(id) }; }
  if (type === 'day') { const e = DAYS[id]; return { title: e ? `${e.course.title} · ${dayLabel(e.day)}` : 'Day', body: dayScreen(id, ui) }; }
  if (type === 'review') return { title: '복습', body: reviewScreen() };
  if (type === 'susp') return { title: '보류함', body: suspScreen() };
  if (type === 'wrongcards') return { title: '틀린 카드', body: wrongCardsScreen(ui) };
  if (type === 'wrongnote') return { title: '문법 오답노트', body: wrongNoteScreen() };
  if (type === 'fonts') return { title: '일본어 글꼴', body: fontsScreen() };
  return { title: G[id] ? '문법 - ' + gLabel(G[id]) : '문법', body: gramScreen(id) };
}
