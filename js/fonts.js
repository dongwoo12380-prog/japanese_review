// Japanese font choice. Korean text always uses Pretendard. All font files are bundled in /fonts.

import * as db from './db.js';

export const FONTS = {
  'pretendard-jp': { name: 'Pretendard JP', css: 'fonts/pretendard-jp/font.css', stack: "'Pretendard JP Variable', 'Pretendard Variable', sans-serif", note: 'Pretendard와 같은 디자인의 일본어판. 한국어와 섞여도 자연스러워요.' },
  'noto-sans-jp': { name: 'Noto Sans JP', css: 'fonts/noto-sans-jp/font.css', stack: "'Noto Sans JP', 'Pretendard Variable', sans-serif", note: '가장 널리 쓰이는 일본어 고딕. 무난하고 또렷해요.' },
  'zen-kaku-gothic-new': { name: 'Zen Kaku Gothic New', css: 'fonts/zen-kaku-gothic-new/font.css', stack: "'Zen Kaku Gothic New', 'Pretendard Variable', sans-serif", note: '부드럽고 조금 더 손글씨 느낌이 있는 고딕.' },
  'biz-udpgothic': { name: 'BIZ UDPGothic', css: 'fonts/biz-udpgothic/font.css', stack: "'BIZ UDPGothic', 'Pretendard Variable', sans-serif", note: '읽기 쉬움을 우선한 UD 글꼴. 획이 단순해요.' },
};
const DEFAULT = 'pretendard-jp';

export const currentFont = () => { const f = db.local('jr-font'); return FONTS[f] ? f : DEFAULT; };

const loaded = new Set();
export function ensureFontCss(id) {
  if (loaded.has(id)) return;
  loaded.add(id);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = FONTS[id].css;
  document.head.appendChild(link);
}

export function applyFont(id = currentFont()) {
  ensureFontCss(id);
  document.documentElement.style.setProperty('--font-jp', FONTS[id].stack);
}

export function setFont(id) {
  if (!FONTS[id]) return;
  db.local('jr-font', id);
  applyFont(id);
}

export const loadAllFontCss = () => Object.keys(FONTS).forEach(ensureFontCss);
