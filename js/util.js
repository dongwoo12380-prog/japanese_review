// Small shared helpers: escaping, dates (local calendar days), random.

export const DAYMS = 86400000;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Test hook: settings can shift "today" forward to check schedules (off by default).
let offsetDays = 0;
export const setOffsetDays = n => { offsetDays = n || 0; };
export const getOffsetDays = () => offsetDays;
export const now = () => Date.now() + offsetDays * DAYMS;

export const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const dayFrom = (n, t) => { const d = new Date(startOfDay(t)); d.setDate(d.getDate() + n); return d.getTime(); };
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const keyToTime = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAYMS);
export const daysUntil = t => daysBetween(now(), t);
export const fmtDate = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
export const fmtDateTime = t => { const d = new Date(t); return `${fmtDate(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pill = (text, color) => `<span class="pill ${color}">${esc(text)}</span>`;
