// Sync with the private GitHub data repo through the contents API.
// progress.json holds learning records; content/*.json holds book data.
// The token is typed in by the user on each device and stays in this device's localStorage.

import * as db from './db.js';
import * as store from './store.js';
import { now } from './util.js';

const API = 'https://api.github.com';
const PROGRESS = 'progress.json';

export const config = () => ({
  owner: db.local('jr-gh-owner') || '',
  repo: db.local('jr-gh-repo') || '',
  token: db.local('jr-gh-token') || '',
});
export const isConfigured = () => { const c = config(); return !!(c.owner && c.repo && c.token); };
export function saveConfig({ owner, repo, token }) {
  db.local('jr-gh-owner', owner.trim() || null);
  db.local('jr-gh-repo', repo.trim() || null);
  if (token !== undefined) db.local('jr-gh-token', token.trim() || null);
}
export function forgetToken() { db.local('jr-gh-token', null); }

export const status = { busy: false, message: '', error: '' };
const listeners = new Set();
export const onStatus = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => fn());

async function gh(path, opts = {}) {
  const c = config();
  // No trailing slash: GitHub answers 404 for ".../repos/owner/repo/".
  const base = `${API}/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
  const res = await fetch(path ? `${base}/${path}` : base, {
    ...opts,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${c.token}`,
      Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  return res;
}

function explain(res, what) {
  if (res.status === 401) return '토큰이 맞지 않거나 만료됐어요. 설정에서 토큰을 다시 넣어 주세요.';
  if (res.status === 403) return '토큰에 이 저장소 권한(Contents 읽기·쓰기)이 없어요.';
  if (res.status === 404) return '저장소를 찾지 못했어요. 사용자 이름과 저장소 이름, 토큰의 저장소 범위를 확인해 주세요.';
  return `${what} 실패 (HTTP ${res.status})`;
}

const utf8ToB64 = text => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

// Returns { sha, data } or null when the file does not exist yet.
async function readJson(path) {
  const meta = await gh(`contents/${path}`);
  if (meta.status === 404) {
    const repo = await gh('');
    if (!repo.ok) throw new Error(explain(repo, '저장소 확인'));
    return null;
  }
  if (!meta.ok) throw new Error(explain(meta, '읽기'));
  const info = await meta.json();
  const raw = await gh(`contents/${path}`, { raw: true });
  if (!raw.ok) throw new Error(explain(raw, '읽기'));
  return { sha: info.sha, data: JSON.parse(await raw.text()) };
}

export async function testConnection() {
  const repo = await gh('');
  if (!repo.ok) throw new Error(explain(repo, '연결'));
  const info = await repo.json();
  if (!info.private) return '연결됐어요. 그런데 이 저장소가 공개 상태예요. 책 데이터가 있으니 비공개로 바꿔 주세요.';
  return '연결됐어요. 비공개 저장소예요.';
}

// Download content/*.json, using the cached copy when the file has not changed.
async function pullContent() {
  const res = await gh('contents/content');
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(explain(res, '책 데이터 목록 읽기'));
  const list = (await res.json()).filter(f => f.type === 'file' && f.name.endsWith('.json'));
  const cache = (await db.get('remote-packs')) || {};
  const next = {};
  let changed = Object.keys(cache).length !== list.length;
  for (const f of list) {
    if (cache[f.path] && cache[f.path].sha === f.sha) { next[f.path] = cache[f.path]; continue; }
    const raw = await gh(`contents/${f.path}`, { raw: true });
    if (!raw.ok) throw new Error(explain(raw, `${f.name} 읽기`));
    next[f.path] = { sha: f.sha, pack: JSON.parse(await raw.text()) };
    changed = true;
  }
  await db.set('remote-packs', next);
  return changed;
}

export async function cachedPacks() {
  const cache = (await db.get('remote-packs')) || {};
  return Object.values(cache).map(x => x.pack);
}

let running = null;
// Pull remote progress, merge, push the result. onContent() is called if book data changed.
export function sync({ onContent, quiet } = {}) {
  if (!isConfigured()) return Promise.resolve(false);
  if (running) return running;
  running = (async () => {
    status.busy = true; status.error = ''; if (!quiet) status.message = '동기화 중…'; emit();
    try {
      const contentChanged = await pullContent();
      for (let attempt = 0; attempt < 3; attempt++) {
        const remote = await readJson(PROGRESS);
        const merged = remote ? store.merge(store.state, remote.data) : store.state;
        store.replaceState(merged);
        const body = JSON.stringify(store.serialize());
        const remoteBody = remote ? JSON.stringify(store.serialize(store.normalize(remote.data))) : null;
        if (body !== remoteBody) {
          const put = await gh(`contents/${PROGRESS}`, {
            method: 'PUT',
            body: JSON.stringify({ message: `기록 동기화 ${new Date(now()).toISOString()}`, content: utf8ToB64(body), ...(remote ? { sha: remote.sha } : {}) }),
          });
          if (put.status === 409 || put.status === 422) continue;   // someone else wrote first: merge again
          if (!put.ok) throw new Error(explain(put, '기록 올리기'));
        }
        store.local.dirty = false;
        store.local.lastSync = Date.now();
        store.local.syncError = '';
        await store.flush();
        status.message = '';
        if (contentChanged && onContent) await onContent();
        return true;
      }
      throw new Error('다른 기기와 동시에 저장하느라 실패했어요. 잠시 뒤 다시 시도해 주세요.');
    } catch (e) {
      const msg = e && e.message && !/fetch/i.test(e.message) ? e.message : '인터넷 연결이 없어서 기기에만 저장했어요. 연결되면 올려요.';
      status.error = msg; store.local.syncError = msg; store.saveLocal();
      return false;
    } finally {
      status.busy = false; running = null; emit();
    }
  })();
  return running;
}
