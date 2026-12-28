/**
 * 開発中の更新反映（ゲーム開始時に最新コードを取り込む）
 *
 * v2 は SW キャッシュをバイパスしているため、ページを読み込めば最新の JS を取得できる。
 * だがタブを開いたまま編集すると、メモリ上の旧 JS のまま「対戦開始」してしまう。
 * そこで開始時に「主要スクリプト＋このデッキで使うカード定義」の更新時刻(Last-Modified)を確認し、
 * 前回からの変化を検知したらページをリロードして最新コードで自動再開する（ハードリロード不要）。
 */

import { IMPLEMENTED } from '../cards/index.js';

export const CORE_WATCH_FILES = [
  'ui/app.js', 'ui/board.js', 'ui/replays.js',
  'ui/build-watch.js', 'ui/deck-loader.js', 'ui/online-ui.js',
  'ui/pointer-dnd.js', 'ui/inspector.js', 'ui/fx-overlay.js',
  'core/engine.js', 'core/cards.js', 'core/constants.js', 'core/rng.js',
  'core/zones.js', 'core/deck-rules.js', 'core/knowledge.js',
  'core/ai/generative.js',
  'core/rules/setup.js', 'core/rules/turns.js', 'core/rules/actions.js',
  'core/rules/performance.js', 'core/rules/check-timing.js', 'core/rules/costs.js',
  'core/effects/context.js', 'core/effects/registry.js', 'core/effects/text-compiler.js',
  'core/effects/system.js', 'core/effects/runner.js', 'core/effects/layers.js',
  'core/effects/replacements.js', 'core/effects/matchers.js', 'core/effects/actions.js',
  'cards/index.js',
];

async function fileStamp(relPath, timeoutMs = 1500) {
  let controller = null;
  let timer = null;
  try {
    if (typeof AbortController === 'function' && timeoutMs > 0) {
      controller = new AbortController();
      timer = setTimeout(() => controller.abort(), timeoutMs);
    }
    const res = await fetch(relPath, {
      method: 'HEAD',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    return res.headers.get('last-modified') || res.headers.get('etag') || '';
  } catch {
    return null; // 取得不可（オフライン/タイムアウト等）は「変化なし」扱いにして開始を妨げない
  } finally {
    if (timer != null) clearTimeout(timer);
  }
}

/** 並列数を抑えつつ軽量に HEAD チェックを行う（対戦開始を重くしない） */
async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const count = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: count }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }));
  return results;
}

/** 主要ファイル＋使用カード定義ファイルの更新時刻マップを集める */
export async function collectBuildStamps(cardNumbers = [], opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 1500;
  const concurrency = opts.concurrency ?? 8;
  const paths = [
    ...CORE_WATCH_FILES.map((p) => `battle_simulator_v2/${p}`),
    ...[...new Set(cardNumbers)].filter((n) => IMPLEMENTED[n]).map((n) => `battle_simulator_v2/cards/${n}.js`),
  ];
  const entries = await mapWithConcurrency(paths, concurrency, async (p) => [p, await fileStamp(p, timeoutMs)]);
  const map = {};
  for (const [p, s] of entries) if (s != null) map[p] = s;
  return map;
}

/** 対戦開始をブロックせずバックグラウンドで更新検知を実行する */
export function checkBuildUpdatesAsync(cardNumbers, onChanged, opts = {}) {
  const delayMs = opts.delayMs ?? 0;
  setTimeout(() => {
    collectBuildStamps(cardNumbers, { timeoutMs: opts.timeoutMs ?? 1200, concurrency: opts.concurrency ?? 6 })
      .then((stamps) => {
        if (Object.keys(stamps).length > 0 && buildChangedAndStore(stamps)) {
          onChanged?.(stamps);
        }
      })
      .catch(() => { /* バックグラウンド監視失敗は無視 */ });
  }, delayMs);
}

/** 前回記録と比較し、既知ファイルに変化があれば true。新規ファイルは変化扱いしない（記録は更新する） */
export function buildChangedAndStore(stamps) {
  let prev = {};
  try { prev = JSON.parse(localStorage.getItem('bsv2_buildStamps') || '{}'); } catch { /* 破損は無視 */ }
  let changed = false;
  for (const [p, s] of Object.entries(stamps)) {
    if (p in prev && prev[p] !== s) changed = true;
  }
  localStorage.setItem('bsv2_buildStamps', JSON.stringify({ ...prev, ...stamps }));
  return changed;
}
