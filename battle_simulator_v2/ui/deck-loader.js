/**
 * デッキ一覧の取得とデッキ構成の解決（test_deck/ + localStorage の保存デッキ）
 */

import { CardLibrary } from '../core/cards.js';

// test_deck/ にあるデッキ一覧の取得に失敗した時のフォールバック（通常は manifest.json を読む）
export const TEST_DECKS_FALLBACK = ['ラミィデッキ', 'あの青空のせいだ', 'ジジ', 'FUWAMOCO'];

// 画像読込など一時デッキのメモリキャッシュ（localStorage.deckData を汚さない）
const tempDecks = new Map();
let tempDeckSeq = 0;

/** 画像読込などの一時デッキを登録し、resolveDeckMap で解決できるキー('temp:...')を返す */
export function registerTempDeck(label, deckMap) {
  const key = `temp:${++tempDeckSeq}`;
  tempDecks.set(key, { label: label || `画像読込デッキ ${tempDeckSeq}`, map: { ...deckMap } });
  return key;
}

/** 一時デッキキーかどうかを判定する */
export function isTempDeckKey(key) {
  return typeof key === 'string' && key.startsWith('temp:');
}

/** 選択候補となるデッキ一覧（テストデッキ＋保存デッキ）を取得する */
export async function loadDeckSources() {
  const sources = [];
  // test_deck/ の実在デッキを manifest.json（ディレクトリから生成）から取得。失敗時はフォールバック。
  let testDecks = TEST_DECKS_FALLBACK;
  try {
    const res = await fetch('battle_simulator_v2/test_deck/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length) testDecks = list;
    }
  } catch { /* フォールバックを使う */ }
  for (const name of testDecks) {
    sources.push({ label: `テスト: ${name}`, key: `test:${name}` });
  }
  try {
    const saved = JSON.parse(localStorage.getItem('deckData') || '{}');
    for (const name of Object.keys(saved)) {
      sources.push({ label: `保存デッキ: ${name}`, key: `saved:${name}` });
    }
  } catch { /* localStorage 不正は無視 */ }
  return sources;
}

/** デッキキー（'test:名' / 'saved:名' / 'temp:N' / 接頭辞なし）からデッキ構成オブジェクトを解決する */
export async function resolveDeckMap(key) {
  if (isTempDeckKey(key)) {
    const entry = tempDecks.get(key);
    if (!entry) throw new Error(`一時デッキが見つかりません: ${key}`);
    return entry.map;
  }
  const i = key.indexOf(':');
  const kind = i >= 0 ? key.slice(0, i) : null; // 'test' / 'saved' / null(接頭辞なし)
  const name = i >= 0 ? key.slice(i + 1) : key;
  // 接頭辞 test: または接頭辞なし（リプレイの素のデッキ名等）→ まずテストデッキを試す。
  if (kind === 'test' || kind === null) {
    const res = await fetch(`battle_simulator_v2/test_deck/${encodeURIComponent(name)}.json`);
    if (res.ok) return res.json();
    if (kind === 'test') throw new Error(`テストデッキの読み込みに失敗: ${name}`);
    // 接頭辞なしはテストに無ければ保存デッキへフォールバック
  }
  const saved = JSON.parse(localStorage.getItem('deckData') || '{}');
  if (!saved[name]) throw new Error(`デッキが見つかりません: ${name}`);
  return saved[name];
}

const COLOR_CLASS_MAP = {
  '白': 'white',
  '緑': 'green',
  '赤': 'red',
  '青': 'blue',
  '紫': 'purple',
  '黄': 'yellow',
  '無色': 'colorless',
};

function colorTokens(colorStr) {
  if (!colorStr) return [];
  const found = [];
  for (const c of Object.keys(COLOR_CLASS_MAP)) {
    if (String(colorStr).includes(c)) found.push(c);
  }
  return found;
}

/** デッキ構成と CardLibrary からセットアップ画面用の概要情報を集計する */
export function summarizeDeck(deckMap, lib) {
  const summary = {
    oshi: null,
    colors: [],
    mainCount: 0,
    cheerCount: 0,
    holomemCount: 0,
    supportCount: 0,
    unknownCount: 0,
  };
  if (!deckMap || !lib) return summary;
  // デッキビルダーの保存デッキはカードID配列（枚数分並ぶ）形式なので、{ID: 枚数} に正規化してから集計する
  // （ゲーム開始側と同じ CardLibrary.normalizeDeckMap を使う。未正規化だと全枚数0になっていた）
  deckMap = CardLibrary.normalizeDeckMap(deckMap);
  const colorCounts = new Map();
  const addColor = (colorStr, n) => {
    for (const c of colorTokens(colorStr)) {
      colorCounts.set(c, (colorCounts.get(c) || 0) + n);
    }
  };
  for (const [id, rawCount] of Object.entries(deckMap)) {
    const count = Number(rawCount) || 0;
    if (count <= 0) continue;
    const card = lib.get ? lib.get(id) : null;
    if (!card) {
      summary.unknownCount += count;
      continue;
    }
    if (card.kind === 'oshi') {
      summary.oshi = {
        name: card.name || id,
        imageUrl: card.imageUrl || '',
        color: card.color || '',
        life: card.life,
        number: card.number || '',
      };
    } else if (card.kind === 'cheer') {
      summary.cheerCount += count;
      addColor(card.color, count);
    } else if (card.kind === 'holomen') {
      summary.mainCount += count;
      summary.holomemCount += count;
      addColor(card.color, count);
    } else if (card.kind === 'support') {
      summary.mainCount += count;
      summary.supportCount += count;
    } else {
      summary.mainCount += count;
    }
  }
  summary.colors = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([color, count]) => ({ color, count, cls: COLOR_CLASS_MAP[color] || 'colorless' }));
  if (!summary.colors.length && summary.oshi?.color) {
    for (const c of colorTokens(summary.oshi.color)) {
      summary.colors.push({ color: c, count: 0, cls: COLOR_CLASS_MAP[c] || 'colorless' });
    }
  }
  return summary;
}

/** 集計済みデッキ概要をプレビュー領域へ安全に描画する */
export function renderDeckPreview(container, summary, state = 'ok', message = '') {
  if (!container) return;
  container.innerHTML = '';
  container.classList.remove('is-empty', 'is-error', 'is-loading');

  if (state === 'empty') {
    container.classList.add('is-empty');
    const note = document.createElement('div');
    note.className = 'deck-preview-placeholder';
    note.textContent = message || 'デッキを選択すると推しホロメン・色・枚数を表示します';
    container.appendChild(note);
    return;
  }
  if (state === 'loading') {
    container.classList.add('is-loading');
    const note = document.createElement('div');
    note.className = 'deck-preview-placeholder';
    note.textContent = message || 'デッキ情報を読み込み中…';
    container.appendChild(note);
    return;
  }
  if (state === 'error' || !summary) {
    container.classList.add('is-error');
    const note = document.createElement('div');
    note.className = 'deck-preview-placeholder';
    note.textContent = message || 'デッキ情報の読み込みに失敗しました';
    container.appendChild(note);
    return;
  }

  const thumb = document.createElement('div');
  thumb.className = 'deck-preview-thumb';
  if (summary.oshi?.imageUrl) {
    const img = document.createElement('img');
    img.src = summary.oshi.imageUrl;
    img.alt = summary.oshi.name;
    img.loading = 'lazy';
    thumb.appendChild(img);
  } else {
    thumb.textContent = '★';
  }
  container.appendChild(thumb);

  const info = document.createElement('div');
  info.className = 'deck-preview-info';

  const head = document.createElement('div');
  head.className = 'deck-preview-head';
  const nameEl = document.createElement('span');
  nameEl.className = 'deck-preview-oshi';
  nameEl.textContent = summary.oshi ? summary.oshi.name : '推しホロメン未設定';
  head.appendChild(nameEl);
  if (summary.oshi?.life != null) {
    const life = document.createElement('span');
    life.className = 'deck-chip life';
    life.textContent = `♥ ${summary.oshi.life}`;
    head.appendChild(life);
  }
  info.appendChild(head);

  const meta = document.createElement('div');
  meta.className = 'deck-preview-badges';
  for (const c of summary.colors.slice(0, 4)) {
    const chip = document.createElement('span');
    chip.className = 'deck-chip color';
    const dot = document.createElement('span');
    dot.className = `color-dot color-${c.cls}`;
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(c.color));
    meta.appendChild(chip);
  }
  const counts = [
    `メイン ${summary.mainCount}`,
    `エール ${summary.cheerCount}`,
    `ホロ ${summary.holomemCount}`,
    `サポ ${summary.supportCount}`,
  ];
  for (const text of counts) {
    const chip = document.createElement('span');
    chip.className = 'deck-chip count';
    chip.textContent = text;
    meta.appendChild(chip);
  }
  if (summary.unknownCount > 0) {
    const warn = document.createElement('span');
    warn.className = 'deck-chip warn';
    warn.textContent = `不明 ${summary.unknownCount}`;
    meta.appendChild(warn);
  }
  info.appendChild(meta);
  container.appendChild(info);
}

const previewTokens = new WeakMap();

/** デッキキーを読み込んでプレビュー要素を更新（連続変更時の古い応答を破棄） */
export async function loadAndRenderDeckPreview(container, key, lib) {
  if (!container) return;
  const token = (previewTokens.get(container) || 0) + 1;
  previewTokens.set(container, token);
  if (!key) {
    renderDeckPreview(container, null, 'empty');
    return;
  }
  renderDeckPreview(container, null, 'loading');
  try {
    const map = await resolveDeckMap(key);
    if (previewTokens.get(container) !== token) return;
    renderDeckPreview(container, summarizeDeck(map, lib), 'ok');
  } catch (e) {
    if (previewTokens.get(container) !== token) return;
    renderDeckPreview(container, null, 'error', `⚠ ${e.message}`);
  }
}
