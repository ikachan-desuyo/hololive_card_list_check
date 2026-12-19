/**
 * 共通デッキ画像読込＆確認・微調整モーダル（ES Module / グローバル兼用）
 *
 * deck_builder.html（通常スクリプト＋module読込）と battle_simulator_v2.html（ES Module）の
 * 両方から `openDeckImageModal(options)` で呼び出せる。
 *
 * 特徴:
 *   - 初回起動/画像投入時にのみ json_file/card_fingerprints.json（と必要時 card_data.json）を
 *     遅延ロードし、メモリキャッシュで2回目以降を高速化
 *   - ファイル選択 / ドラッグ&ドロップ / Ctrl+V 貼付（＋対応ブラウザ向け貼付ボタン）の3入力
 *   - 検出枠オーバーレイプレビュー（折りたたみ可・枠クリックで該当行へスクロール）
 *   - 推し / メイン / エール の枚数集計・要確認バッジ・±調整・削除・上位5候補切替・検索追加
 *   - 取り込み確定 / JSON保存 / 別の画像を読込 / 閉じる
 */

import { loadFingerprints, recognizeDeckImage } from './deck_image_recognizer.js';

const LOW_CARD_CONF = 0.80;
const LOW_BADGE_CONF = 0.72;
const DEFAULT_DECK_TARGETS = { oshi: 1, main: 50, cheer: 20 };

const SECTION_META = {
  oshi: { label: '推しホロメン', target: DEFAULT_DECK_TARGETS.oshi, color: '#ff6fa9', stroke: '#ffd166' },
  main: { label: 'メインデッキ', target: DEFAULT_DECK_TARGETS.main, color: '#2dd4bf', stroke: '#10b981' },
  cheer: { label: 'エールデッキ', target: DEFAULT_DECK_TARGETS.cheer, color: '#60a5fa', stroke: '#3b82f6' },
};

// ---------- モジュール内キャッシュ ----------

const fpCache = new Map(); // url -> Promise<fpIndex>
const cardDataCache = new Map(); // url -> Promise<{ cardMap, searchList }>

function normalizeSearchText(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (s) => String.fromCharCode(s.charCodeAt(0) + 0x60));
}

function joinBase(basePath, rel) {
  if (!basePath) return rel;
  return basePath.endsWith('/') ? `${basePath}${rel}` : `${basePath}/${rel}`;
}

function inferCategory(card) {
  if (!card) return 'excluded';
  if (card.number === 'null' || card.number === null) return 'excluded';
  const t = card.card_type || card.rawType || '';
  if (t === '推しホロメン') return 'oshi';
  if (t === 'エール') return 'cheer';
  if (t === 'ホロメン' || t === 'Buzzホロメン' || t.startsWith('サポート')) return 'main';
  return 'excluded';
}

function buildNormalizedCardStore(rawData, basePath = '') {
  const cardMap = {};
  const searchList = [];
  const placeholder = joinBase(basePath, 'images/placeholder.png');

  for (const [key, raw] of Object.entries(rawData || {})) {
    const id = raw?.id || key;
    const number = raw?.number === 'null' || raw?.number === null ? null : (raw?.number || id.split('_')[0]);
    const cardType = raw?.card_type || raw?.rawType || '';
    const category = inferCategory({ ...raw, number, card_type: cardType });
    const rarity = raw?.rarity && raw.rarity !== '‐' ? raw.rarity : '-';
    const imageUrl = raw?.image_url || raw?.image || raw?.imageUrl || placeholder;
    const entry = {
      id,
      number,
      name: raw?.name || id,
      rarity,
      color: raw?.color || '',
      bloom: raw?.bloom_level || raw?.bloom || '',
      card_type: cardType,
      category,
      image_url: imageUrl,
      searchKey: normalizeSearchText(`${raw?.name || ''} ${id} ${number || ''} ${rarity} ${raw?.color || ''} ${cardType}`),
    };
    cardMap[id] = entry;
    if (category !== 'excluded') searchList.push(entry);
  }

  searchList.sort((a, b) => {
    const na = a.number || a.id;
    const nb = b.number || b.id;
    if (na !== nb) return na.localeCompare(nb);
    return a.id.localeCompare(b.id);
  });

  return { cardMap, searchList };
}

/** 特徴量インデックスを遅延取得・メモリキャッシュする */
export function ensureFingerprintIndex(url = 'json_file/card_fingerprints.json') {
  if (!fpCache.has(url)) {
    const p = loadFingerprints(url).catch((err) => {
      fpCache.delete(url);
      throw err;
    });
    fpCache.set(url, p);
  }
  return fpCache.get(url);
}

/** カードDBを遅延取得・メモリキャッシュする（呼び出し元から rawCardData が渡された場合は即利用） */
export async function ensureCardStore({ cardData = null, cardDataUrl = 'json_file/card_data.json', basePath = '' } = {}) {
  if (cardData && typeof cardData === 'object' && Object.keys(cardData).length > 0) {
    return buildNormalizedCardStore(cardData, basePath);
  }
  const cacheKey = `${basePath}|${cardDataUrl}`;
  if (!cardDataCache.has(cacheKey)) {
    const p = (async () => {
      const res = await fetch(cardDataUrl);
      if (!res.ok) throw new Error(`カードデータの読み込みに失敗: HTTP ${res.status} (${cardDataUrl})`);
      const raw = await res.json();
      return buildNormalizedCardStore(raw, basePath);
    })().catch((err) => {
      cardDataCache.delete(cacheKey);
      throw err;
    });
    cardDataCache.set(cacheKey, p);
  }
  return cardDataCache.get(cacheKey);
}

/** スロット一覧から { [cardId]: count } を集計する */
export function buildDeckMapFromSlots(slots) {
  const deckMap = {};
  for (const s of slots || []) {
    if (!s || !s.id) continue;
    const count = Math.max(0, Math.floor(Number(s.count) || 0));
    if (count <= 0) continue;
    deckMap[s.id] = (deckMap[s.id] || 0) + count;
  }
  return deckMap;
}

/** スロット一覧から推し/メイン/エール合計・要確認数を集計する */
export function computeSlotTotals(slots) {
  const totals = { oshi: 0, main: 0, cheer: 0, uniqueSlots: 0, lowConfCount: 0 };
  for (const s of slots || []) {
    if (!s || !s.id || s.count <= 0) continue;
    totals.uniqueSlots += 1;
    if (s.section === 'oshi') totals.oshi += s.count;
    else if (s.section === 'cheer') totals.cheer += s.count;
    else totals.main += s.count;
    if (isSlotLowConfidence(s)) totals.lowConfCount += 1;
  }
  return totals;
}

export function isSlotLowConfidence(slot) {
  if (!slot || slot.reviewed || slot.manual) return false;
  const lowCard = (slot.confidence ?? 1) < LOW_CARD_CONF;
  const lowBadge = Boolean(slot.hasBadge) && (slot.badgeConfidence ?? 1) < LOW_BADGE_CONF;
  return lowCard || lowBadge;
}

function lowConfidenceReason(slot) {
  const lowCard = (slot.confidence ?? 1) < LOW_CARD_CONF;
  const lowBadge = Boolean(slot.hasBadge) && (slot.badgeConfidence ?? 1) < LOW_BADGE_CONF;
  if (lowCard && lowBadge) return '要確認 (カード・枚数)';
  if (lowBadge) return '要確認 (枚数)';
  if (lowCard) return '要確認 (一致度)';
  return '要確認';
}

function sanitizeFileName(name) {
  return String(name || 'deck_image_import')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || 'deck_image_import';
}

function nextTick() {
  return new Promise((resolve) => setTimeout(resolve, 16));
}

function loadImageFromBlobOrUrl(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl = null;
    if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    } else if (typeof source === 'string') {
      img.src = source;
    } else {
      reject(new Error('サポートされていない画像入力です'));
      return;
    }
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('画像のデコードに失敗しました'));
    };
  });
}

function createEl(tag, className, text = null) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== null) el.textContent = text;
  return el;
}

function formatDiff(actual, target) {
  const diff = actual - target;
  if (diff === 0) return '';
  return diff > 0 ? ` (+${diff})` : ` (${diff})`;
}

// ---------- モーダル本体 ----------

let activeController = null;

/**
 * デッキ画像読込＆確認・微調整モーダルを開く。
 *
 * @param {object} options
 * @param {(deckMap: Record<string, number>, meta: object) => (boolean|void|Promise<boolean|void>)} [options.onImport]
 * @param {'light'|'dark'|'auto'} [options.theme='auto']
 * @param {string} [options.title='📷 デッキ画像から読込']
 * @param {boolean} [options.showDeckNameInput=true]
 * @param {string} [options.defaultDeckName='']
 * @param {object|null} [options.cardData=null] 生 card_data.json 形式マップ（指定時は再fetchを回避）
 * @param {string} [options.basePath=''] サブディレクトリから呼ぶ際の相対パスプレフィックス
 * @param {string} [options.fingerprintsUrl]
 * @param {string} [options.cardDataUrl]
 * @param {File|Blob|HTMLImageElement|HTMLCanvasElement|ImageData|string|null} [options.initialImage]
 * @returns {object} controller { close, loadSource, getState, getDeckMap, element }
 */
export function openDeckImageModal(options = {}) {
  if (activeController) {
    activeController.close();
  }

  const basePath = options.basePath || '';
  const fingerprintsUrl = options.fingerprintsUrl || joinBase(basePath, 'json_file/card_fingerprints.json');
  const cardDataUrl = options.cardDataUrl || joinBase(basePath, 'json_file/card_data.json');
  const placeholderUrl = joinBase(basePath, 'images/placeholder.png');
  const showDeckNameInput = options.showDeckNameInput !== false;

  const state = {
    mode: 'input', // 'input' | 'loading' | 'review'
    statusText: '',
    statusTone: 'info', // 'info' | 'loading' | 'warn' | 'error'
    sourceName: '',
    deckName: options.defaultDeckName || '',
    deckNameEdited: Boolean(options.defaultDeckName),
    imageEl: null,
    imageObjectUrl: null,
    layout: null,
    slots: [],
    elapsedMs: 0,
    previewOpen: true,
    nextUid: 1,
    highlightedUid: null,
    closed: false,
  };

  let fpIndex = null;
  let cardStore = null;
  let pickerState = null; // { mode: 'replace'|'add', uid, section, onlySection: true, query: '' }
  let overlaySlotBoxes = []; // [{ uid, x, y, w, h }] in canvas coordinate space

  // --- DOM構築 ---
  const overlay = createEl('div', 'dim-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'デッキ画像から読込');
  if (options.theme === 'dark') overlay.dataset.theme = 'dark';
  else if (options.theme === 'light') overlay.dataset.theme = 'light';
  else if (!document.body.classList.contains('dark')) {
    // battle_simulator_v2 等のダークUIを自動判定
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) {
      const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
      if (lum < 110) overlay.dataset.theme = 'dark';
    }
  }

  const dialog = createEl('div', 'dim-dialog');
  overlay.appendChild(dialog);

  // Header
  const header = createEl('div', 'dim-header');
  const titleWrap = createEl('div', 'dim-title-wrap');
  const titleEl = createEl('h2', 'dim-title', options.title || '📷 デッキ画像から読込');
  titleWrap.appendChild(titleEl);
  const closeIconBtn = createEl('button', 'dim-close-btn', '✕');
  closeIconBtn.type = 'button';
  closeIconBtn.setAttribute('aria-label', '閉じる');
  header.appendChild(titleWrap);
  header.appendChild(closeIconBtn);
  dialog.appendChild(header);

  // Summary bar (review時のみ表示)
  const summaryBar = createEl('div', 'dim-summary-bar');
  summaryBar.hidden = true;
  dialog.appendChild(summaryBar);

  // Deck name row (review時＋有効時のみ表示)
  let nameRow = null;
  let nameInput = null;
  if (showDeckNameInput) {
    nameRow = createEl('div', 'dim-name-row');
    nameRow.hidden = true;
    const label = createEl('label', 'dim-name-label', 'デッキ名');
    label.htmlFor = 'dim-deck-name-input';
    nameInput = createEl('input', 'dim-name-input');
    nameInput.type = 'text';
    nameInput.id = 'dim-deck-name-input';
    nameInput.placeholder = '例: アユンダ・リス デッキ';
    nameInput.value = state.deckName;
    nameInput.addEventListener('input', () => {
      state.deckName = nameInput.value;
      state.deckNameEdited = true;
    });
    nameRow.appendChild(label);
    nameRow.appendChild(nameInput);
    dialog.appendChild(nameRow);
  }

  // Body
  const body = createEl('div', 'dim-body');
  dialog.appendChild(body);

  // Hidden file input
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (file) loadImageSource(file, file.name);
  });
  dialog.appendChild(fileInput);

  // Footer
  const footer = createEl('div', 'dim-footer');
  const footerLeft = createEl('div', 'dim-footer-left');
  const footerRight = createEl('div', 'dim-footer-right');

  const reloadBtn = createEl('button', 'dim-btn dim-btn-ghost', '別の画像を読込');
  reloadBtn.type = 'button';
  reloadBtn.hidden = true;
  reloadBtn.addEventListener('click', () => resetToInput());

  const jsonSaveBtn = createEl('button', 'dim-btn', '💾 JSON保存');
  jsonSaveBtn.type = 'button';
  jsonSaveBtn.hidden = true;
  jsonSaveBtn.addEventListener('click', () => downloadDeckJson());

  const cancelBtn = createEl('button', 'dim-btn dim-btn-ghost', '閉じる');
  cancelBtn.type = 'button';

  const importBtn = createEl('button', 'dim-btn dim-btn-primary', '✅ このデッキを取り込む');
  importBtn.type = 'button';
  importBtn.hidden = true;
  importBtn.addEventListener('click', () => confirmImport());

  footerLeft.appendChild(reloadBtn);
  footerLeft.appendChild(jsonSaveBtn);
  footerRight.appendChild(cancelBtn);
  footerRight.appendChild(importBtn);
  footer.appendChild(footerLeft);
  footer.appendChild(footerRight);
  dialog.appendChild(footer);

  // Candidate / Search Picker Overlay (inside dialog)
  const pickerBackdrop = createEl('div', 'dim-picker-backdrop');
  pickerBackdrop.hidden = true;
  const pickerBox = createEl('div', 'dim-picker');
  const pickerHeader = createEl('div', 'dim-picker-header');
  const pickerTitle = createEl('h3', 'dim-picker-title', 'カードを選択');
  const pickerCloseBtn = createEl('button', 'dim-close-btn', '✕');
  pickerCloseBtn.type = 'button';
  pickerCloseBtn.setAttribute('aria-label', '候補選択を閉じる');
  pickerHeader.appendChild(pickerTitle);
  pickerHeader.appendChild(pickerCloseBtn);
  const pickerBody = createEl('div', 'dim-picker-body');
  pickerBox.appendChild(pickerHeader);
  pickerBox.appendChild(pickerBody);
  pickerBackdrop.appendChild(pickerBox);
  dialog.appendChild(pickerBackdrop);

  // --- 内部ユーティリティ ---

  function setStatus(text, tone = 'info') {
    state.statusText = text;
    state.statusTone = tone;
    render();
  }

  function revokeCurrentObjectUrl() {
    if (state.imageObjectUrl) {
      URL.revokeObjectURL(state.imageObjectUrl);
      state.imageObjectUrl = null;
    }
  }

  async function ensureAssets() {
    if (fpIndex && cardStore) return { fpIndex, cardStore };
    const needFp = !fpIndex;
    const needCard = !cardStore;
    if (needFp || needCard) {
      state.statusText = needFp
        ? '特徴量辞書を読み込み中…（初回のみ約1.3MB）'
        : 'カードデータを読み込み中…';
      state.statusTone = 'loading';
      render();
      await nextTick();
    }
    const [loadedFp, loadedCards] = await Promise.all([
      fpIndex ? Promise.resolve(fpIndex) : ensureFingerprintIndex(fingerprintsUrl),
      cardStore ? Promise.resolve(cardStore) : ensureCardStore({ cardData: options.cardData, cardDataUrl, basePath }),
    ]);
    fpIndex = loadedFp;
    cardStore = loadedCards;
    return { fpIndex, cardStore };
  }

  function cardMeta(id) {
    return (cardStore && cardStore.cardMap[id]) || null;
  }

  function defaultDeckNameFromState() {
    if (state.deckNameEdited && state.deckName.trim()) return state.deckName.trim();
    const oshi = state.slots.find((s) => s.section === 'oshi' && s.id);
    if (oshi) {
      const m = cardMeta(oshi.id);
      const baseName = (m?.name || oshi.name || '').trim();
      if (baseName) return `${baseName} デッキ`;
    }
    if (state.sourceName) {
      const stripped = state.sourceName.replace(/\.[a-z0-9]+$/i, '').trim();
      if (stripped) return stripped;
    }
    return '画像読込デッキ';
  }

  function syncDeckNameIfAuto() {
    if (!state.deckNameEdited) {
      state.deckName = defaultDeckNameFromState();
      if (nameInput) nameInput.value = state.deckName;
    }
  }

  function getDeckMap() {
    return buildDeckMapFromSlots(state.slots);
  }

  function resetToInput() {
    revokeCurrentObjectUrl();
    state.mode = 'input';
    state.statusText = '';
    state.statusTone = 'info';
    state.imageEl = null;
    state.layout = null;
    state.slots = [];
    state.elapsedMs = 0;
    state.sourceName = '';
    state.highlightedUid = null;
    if (!options.defaultDeckName) {
      state.deckName = '';
      state.deckNameEdited = false;
      if (nameInput) nameInput.value = '';
    }
    closePicker();
    render();
  }

  async function handleClipboardButton() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setStatus('このブラウザはボタン貼付に未対応です。モーダルを開いたまま Ctrl+V（Macは ⌘+V）で画像を貼り付けてください。', 'warn');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await loadImageSource(blob, 'clipboard-image.png');
          return;
        }
      }
      setStatus('クリップボードに画像が見つかりませんでした。画像をコピーしてからもう一度お試しください。', 'warn');
    } catch {
      setStatus('クリップボードへのアクセスが許可されませんでした。Ctrl+V（Macは ⌘+V）で直接貼り付けてください。', 'warn');
    }
  }

  async function loadImageSource(source, name = '') {
    if (state.closed) return null;
    closePicker();
    state.sourceName = name || '';
    state.mode = 'loading';
    state.statusText = '画像を読み込み中…';
    state.statusTone = 'loading';
    render();

    try {
      const { fpIndex: idx, cardStore: store } = await ensureAssets();
      if (state.closed) return null;

      let imgSource = source;
      let displayImg = null;
      let newObjectUrl = null;

      if (source instanceof Blob || typeof source === 'string') {
        const loaded = await loadImageFromBlobOrUrl(source);
        displayImg = loaded.img;
        newObjectUrl = loaded.objectUrl;
        imgSource = loaded.img;
      } else if (source && typeof source.getContext === 'function') {
        displayImg = source;
      } else if (source && typeof source.naturalWidth === 'number') {
        displayImg = source;
      }

      if (state.closed) {
        if (newObjectUrl) URL.revokeObjectURL(newObjectUrl);
        return null;
      }

      state.statusText = 'デッキ画像からカード枠と枚数を解析中…';
      state.statusTone = 'loading';
      render();
      await nextTick();

      const t0 = performance.now();
      const result = recognizeDeckImage(imgSource, idx, { cardMap: store.cardMap });
      const elapsedMs = Math.round(performance.now() - t0);

      if (state.closed) {
        if (newObjectUrl) URL.revokeObjectURL(newObjectUrl);
        return null;
      }

      revokeCurrentObjectUrl();
      state.imageEl = displayImg;
      state.imageObjectUrl = newObjectUrl;
      state.layout = result.layout;
      state.elapsedMs = elapsedMs;
      state.slots = result.slots.map((s) => ({
        uid: state.nextUid++,
        section: s.section || 'main',
        id: s.id,
        number: s.number,
        name: s.name || cardMeta(s.id)?.name || s.id || '',
        count: s.count || 1,
        rect: s.rect ? { ...s.rect } : null,
        hasBadge: Boolean(s.hasBadge),
        badgeRect: s.badgeRect ? { ...s.badgeRect } : null,
        confidence: s.confidence ?? 0,
        badgeConfidence: s.badgeConfidence ?? 1,
        badgeRaw: s.badgeRaw || '',
        candidates: Array.isArray(s.candidates) ? s.candidates.map((c) => ({ ...c })) : [],
        reviewed: false,
        manual: false,
      }));
      state.mode = 'review';
      state.previewOpen = Boolean(displayImg);
      state.highlightedUid = null;

      if (state.slots.length === 0) {
        state.statusText = 'カード枠を自動検出できませんでした。別のデッキレシピ画像を試すか、各セクションの「＋ カードを手動追加」から追加できます。';
        state.statusTone = 'warn';
      } else {
        const totals = computeSlotTotals(state.slots);
        if (totals.lowConfCount > 0) {
          state.statusText = `認識完了: ${totals.lowConfCount}枠に「要確認」があります。必要に応じて候補切替や枚数調整を行ってください。`;
          state.statusTone = 'warn';
        } else {
          state.statusText = '';
          state.statusTone = 'info';
        }
      }

      syncDeckNameIfAuto();
      render();
      return result;
    } catch (err) {
      state.mode = 'input';
      state.statusText = `読み込みエラー: ${err?.message || err}`;
      state.statusTone = 'error';
      render();
      return null;
    }
  }

  function renderSummaryBar() {
    summaryBar.innerHTML = '';
    const show = state.mode === 'review';
    summaryBar.hidden = !show;
    if (nameRow) nameRow.hidden = !show;
    reloadBtn.hidden = !show;
    jsonSaveBtn.hidden = !show;
    importBtn.hidden = !show;
    if (!show) return;

    const totals = computeSlotTotals(state.slots);
    importBtn.disabled = totals.uniqueSlots === 0;
    jsonSaveBtn.disabled = totals.uniqueSlots === 0;

    const addPill = (sectionKey, actual) => {
      const target = DEFAULT_DECK_TARGETS[sectionKey];
      const ok = actual === target;
      const prefix = sectionKey === 'oshi' ? '推し' : sectionKey === 'main' ? 'メイン' : 'エール';
      const icon = ok ? '✅' : '⚠️';
      const pill = createEl(
        'span',
        `dim-stat-pill ${ok ? 'is-ok' : 'is-warn'}`,
        `${icon} ${prefix}: ${actual} / ${target}${formatDiff(actual, target)}`
      );
      pill.dataset.summarySection = sectionKey;
      summaryBar.appendChild(pill);
    };

    addPill('oshi', totals.oshi);
    addPill('main', totals.main);
    addPill('cheer', totals.cheer);

    summaryBar.appendChild(createEl('span', 'dim-summary-spacer'));

    const metaText = state.elapsedMs > 0
      ? `${totals.uniqueSlots}枠を認識 (${state.elapsedMs}ms)`
      : `${totals.uniqueSlots}枠`;
    summaryBar.appendChild(createEl('span', 'dim-stat-pill is-meta', metaText));

    if (totals.lowConfCount > 0) {
      summaryBar.appendChild(createEl('span', 'dim-stat-pill is-warn', `要確認 ${totals.lowConfCount}枠`));
    }
  }

  function renderStatusBanner(container) {
    if (!state.statusText) return;
    const banner = createEl('div', `dim-status-banner is-${state.statusTone}`);
    if (state.statusTone === 'loading') {
      banner.appendChild(createEl('span', 'dim-spinner'));
    }
    banner.appendChild(createEl('span', '', state.statusText));
    container.appendChild(banner);
  }

  function renderInputView() {
    renderStatusBanner(body);

    const dropzone = createEl('div', 'dim-dropzone');
    dropzone.tabIndex = 0;
    dropzone.setAttribute('role', 'button');
    dropzone.setAttribute('aria-label', '画像をドラッグ&ドロップまたはクリックして選択');

    dropzone.appendChild(createEl('div', 'dim-drop-icon', '🖼️'));
    dropzone.appendChild(createEl('div', 'dim-drop-title', 'デッキレシピ画像をドロップ / 貼り付け / 選択'));
    dropzone.appendChild(createEl(
      'div',
      'dim-drop-desc',
      'ブシロード「デッキログ」形式（PC横長・スマホ縦長）に対応。画像はこの端末のブラウザ内のみで解析され、外部サーバーへは送信されません。'
    ));

    const actions = createEl('div', 'dim-input-actions');
    const pickBtn = createEl('button', 'dim-btn dim-btn-primary', '📁 ファイルを選択');
    pickBtn.type = 'button';
    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    const pasteBtn = createEl('button', 'dim-btn', '📋 クリップボードから貼付');
    pasteBtn.type = 'button';
    pasteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleClipboardButton();
    });

    actions.appendChild(pickBtn);
    actions.appendChild(pasteBtn);
    dropzone.appendChild(actions);

    dropzone.addEventListener('click', () => {
      if (state.mode !== 'loading') fileInput.click();
    });
    dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', (e) => {
      if (!dropzone.contains(e.relatedTarget)) dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/'));
      if (file) loadImageSource(file, file.name);
      else setStatus('画像ファイル（PNG / JPG / WebP 等）をドロップしてください。', 'warn');
    });

    body.appendChild(dropzone);

    const hints = createEl('ul', 'dim-hint-list');
    for (const text of [
      'X / Twitter や公式サイトから画像をコピーし、この画面で Ctrl+V（Macは ⌘+V）を押すと保存なしでそのまま認識できます。',
      'スマホでは「📁 ファイルを選択」から写真ライブラリやスクリーンショットを直接読み込めます。',
      '初回のみ特徴量辞書（約1.3MB）を読み込み、2回目以降はメモリキャッシュで即座に解析します。',
    ]) {
      hints.appendChild(createEl('li', '', text));
    }
    body.appendChild(hints);
  }

  function drawOverlayCanvas(canvas) {
    const img = state.imageEl;
    const layout = state.layout;
    if (!img || !layout) return;

    const W = layout.width || img.naturalWidth || img.width;
    const H = layout.height || img.naturalHeight || img.height;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);

    const lineW = Math.max(3, Math.round(W / 240));
    const fontSize = Math.max(14, Math.round(W / 55));
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textBaseline = 'middle';
    overlaySlotBoxes = [];

    for (const slot of state.slots) {
      if (!slot.rect) continue;
      const { x, y, w, h } = slot.rect;
      overlaySlotBoxes.push({ uid: slot.uid, x, y, w, h });
      const low = isSlotLowConfidence(slot);
      const secColor = slot.section === 'oshi'
        ? '#ffd166'
        : slot.section === 'cheer'
          ? '#3b82f6'
          : '#10b981';
      const strokeColor = low ? '#f59e0b' : secColor;

      ctx.save();
      ctx.lineWidth = slot.uid === state.highlightedUid ? lineW * 1.8 : lineW;
      ctx.strokeStyle = strokeColor;
      if (low) ctx.setLineDash([lineW * 2.5, lineW * 1.5]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();

      // 左上ラベル（認識枚数）
      const label = low ? `×${slot.count} !` : `×${slot.count}`;
      const padX = Math.max(4, Math.round(fontSize * 0.35));
      const tw = ctx.measureText(label).width;
      const bh = Math.round(fontSize * 1.35);
      const bw = Math.ceil(tw + padX * 2);
      ctx.fillStyle = low ? '#f59e0b' : (slot.section === 'oshi' ? '#e11d74' : secColor);
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = low ? '#1f1300' : '#ffffff';
      ctx.fillText(label, x + padX, y + bh * 0.52);
    }
  }

  function renderPreviewBox() {
    if (!state.imageEl || !state.layout) return;
    const box = createEl('div', 'dim-preview-box');
    const toggle = createEl('button', 'dim-preview-toggle');
    toggle.type = 'button';
    toggle.appendChild(createEl('span', '', `検出オーバーレイプレビュー（${state.slots.filter((s) => s.rect).length}枠・枠タップで該当行へ移動）`));
    toggle.appendChild(createEl('span', '', state.previewOpen ? '▲ 隠す' : '▼ 表示'));
    toggle.addEventListener('click', () => {
      state.previewOpen = !state.previewOpen;
      render();
    });
    box.appendChild(toggle);

    if (state.previewOpen) {
      const legend = createEl('div', 'dim-preview-legend');
      for (const [label, color] of [
        ['推し', '#ffd166'],
        ['メイン', '#10b981'],
        ['エール', '#3b82f6'],
        ['要確認', '#f59e0b'],
      ]) {
        const item = createEl('span');
        const dot = createEl('span', 'dim-legend-dot');
        dot.style.background = color;
        item.appendChild(dot);
        item.appendChild(document.createTextNode(label));
        legend.appendChild(item);
      }
      box.appendChild(legend);

      const wrap = createEl('div', 'dim-preview-canvas-wrap');
      const canvas = createEl('canvas', 'dim-preview-canvas');
      drawOverlayCanvas(canvas);
      canvas.addEventListener('click', (e) => {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const cx = ((e.clientX - r.left) / r.width) * canvas.width;
        const cy = ((e.clientY - r.top) / r.height) * canvas.height;
        const hit = overlaySlotBoxes.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
        if (hit) {
          state.highlightedUid = hit.uid;
          render();
          const rowEl = body.querySelector(`.dim-slot-row[data-uid="${hit.uid}"]`);
          rowEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
      wrap.appendChild(canvas);
      box.appendChild(wrap);
    }

    body.appendChild(box);
  }

  function renderSlotRow(slot) {
    const meta = cardMeta(slot.id);
    const low = isSlotLowConfidence(slot);
    const row = createEl('div', 'dim-slot-row');
    row.dataset.uid = String(slot.uid);
    row.dataset.cardId = slot.id || '';
    if (low) row.classList.add('is-low-conf');
    if (slot.uid === state.highlightedUid) row.classList.add('is-highlighted');

    const thumb = document.createElement('img');
    thumb.className = 'dim-slot-thumb';
    thumb.src = meta?.image_url || placeholderUrl;
    thumb.alt = meta?.name || slot.name || slot.id || '';
    thumb.loading = 'lazy';
    thumb.onerror = () => {
      thumb.onerror = null;
      thumb.src = placeholderUrl;
    };
    thumb.addEventListener('click', () => openPickerForReplace(slot.uid));
    row.appendChild(thumb);

    const info = createEl('div', 'dim-slot-info');
    info.addEventListener('click', () => openPickerForReplace(slot.uid));

    const nameLine = createEl('div', 'dim-slot-name-line');
    nameLine.appendChild(createEl('span', 'dim-slot-name', meta?.name || slot.name || slot.id || '不明なカード'));
    if (meta?.rarity && meta.rarity !== '-') {
      nameLine.appendChild(createEl('span', 'dim-badge dim-badge-rarity', meta.rarity));
    }
    if (low) {
      const warnBadge = createEl('span', 'dim-badge dim-badge-warn', lowConfidenceReason(slot));
      warnBadge.title = `画像信頼度 ${(slot.confidence * 100).toFixed(0)}%${slot.hasBadge ? ` / 枚数信頼度 ${(slot.badgeConfidence * 100).toFixed(0)}%` : ''}`;
      nameLine.appendChild(warnBadge);
    } else if (slot.manual) {
      nameLine.appendChild(createEl('span', 'dim-badge dim-badge-manual', '手動追加'));
    }

    const metaLine = createEl('div', 'dim-slot-meta-line');
    metaLine.appendChild(createEl('span', '', slot.id || 'ID不明'));
    if (!slot.manual && typeof slot.confidence === 'number') {
      const parts = [`一致 ${(slot.confidence * 100).toFixed(0)}%`];
      if (slot.hasBadge) parts.push(`枚数読取 ${(slot.badgeConfidence * 100).toFixed(0)}%`);
      metaLine.appendChild(createEl('span', '', parts.join(' · ')));
    }
    info.appendChild(nameLine);
    info.appendChild(metaLine);
    row.appendChild(info);

    const controls = createEl('div', 'dim-slot-controls');

    const switchBtn = createEl('button', 'dim-btn dim-btn-sm', '候補変更');
    switchBtn.type = 'button';
    switchBtn.addEventListener('click', () => openPickerForReplace(slot.uid));

    const stepper = createEl('div', 'dim-stepper');
    const minusBtn = createEl('button', 'dim-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', '枚数を1減らす');
    minusBtn.disabled = slot.count <= 1;
    minusBtn.addEventListener('click', () => {
      if (slot.count > 1) {
        slot.count -= 1;
        slot.reviewed = true;
        render();
      }
    });
    const countSpan = createEl('span', 'dim-step-count', String(slot.count));
    const plusBtn = createEl('button', 'dim-step-btn', '＋');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', '枚数を1増やす');
    plusBtn.disabled = slot.count >= 50;
    plusBtn.addEventListener('click', () => {
      if (slot.count < 50) {
        slot.count += 1;
        slot.reviewed = true;
        render();
      }
    });
    stepper.appendChild(minusBtn);
    stepper.appendChild(countSpan);
    stepper.appendChild(plusBtn);

    const delBtn = createEl('button', 'dim-del-btn', '✕');
    delBtn.type = 'button';
    delBtn.title = 'この枠を削除';
    delBtn.setAttribute('aria-label', 'この枠を削除');
    delBtn.addEventListener('click', () => {
      state.slots = state.slots.filter((s) => s.uid !== slot.uid);
      if (state.highlightedUid === slot.uid) state.highlightedUid = null;
      syncDeckNameIfAuto();
      render();
    });

    controls.appendChild(switchBtn);
    controls.appendChild(stepper);
    controls.appendChild(delBtn);
    row.appendChild(controls);

    return row;
  }

  function renderSection(sectionKey) {
    const meta = SECTION_META[sectionKey];
    const items = state.slots.filter((s) => s.section === sectionKey);
    const total = items.reduce((sum, s) => sum + s.count, 0);

    const section = createEl('section', 'dim-section');
    section.dataset.section = sectionKey;

    const head = createEl('div', 'dim-section-header');
    const titleGroup = createEl('div', 'dim-section-title-group');
    titleGroup.appendChild(createEl('span', 'dim-section-bar'));
    titleGroup.appendChild(createEl('span', 'dim-section-title', meta.label));
    titleGroup.appendChild(createEl('span', 'dim-section-count', `${total} / ${meta.target}枚（${items.length}枠）`));

    const addBtn = createEl('button', 'dim-btn dim-btn-sm', '＋ カードを手動追加');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => openPickerForAdd(sectionKey));

    head.appendChild(titleGroup);
    head.appendChild(addBtn);
    section.appendChild(head);

    if (items.length === 0) {
      section.appendChild(createEl('div', 'dim-section-empty', `${meta.label}がまだ登録されていません`));
    } else {
      const list = createEl('div', 'dim-slot-list');
      for (const slot of items) list.appendChild(renderSlotRow(slot));
      section.appendChild(list);
    }

    return section;
  }

  function renderReviewView() {
    renderStatusBanner(body);
    renderPreviewBox();
    body.appendChild(renderSection('oshi'));
    body.appendChild(renderSection('main'));
    body.appendChild(renderSection('cheer'));
  }

  let lastRenderedMode = null;
  function render() {
    const keepScroll = lastRenderedMode === 'review' && state.mode === 'review';
    const prevScrollTop = keepScroll ? body.scrollTop : 0;
    renderSummaryBar();
    body.innerHTML = '';
    if (state.mode === 'review') {
      renderReviewView();
    } else {
      renderInputView();
    }
    lastRenderedMode = state.mode;
    if (keepScroll) {
      body.scrollTop = prevScrollTop;
    }
  }

  // --- 候補切替＆インクリメンタル検索ピッカー ---

  function openPickerForReplace(uid) {
    const slot = state.slots.find((s) => s.uid === uid);
    if (!slot) return;
    pickerState = {
      mode: 'replace',
      uid,
      section: slot.section,
      onlySection: true,
      query: '',
    };
    renderPicker();
    pickerBackdrop.hidden = false;
    pickerBackdrop.querySelector('.dim-picker-search')?.focus();
  }

  async function openPickerForAdd(section) {
    if (!cardStore) {
      try {
        cardStore = await ensureCardStore({ cardData: options.cardData, cardDataUrl, basePath });
      } catch (err) {
        setStatus(`カードデータ読込エラー: ${err?.message || err}`, 'error');
        return;
      }
    }
    pickerState = {
      mode: 'add',
      uid: null,
      section,
      onlySection: true,
      query: '',
    };
    renderPicker();
    pickerBackdrop.hidden = false;
    pickerBackdrop.querySelector('.dim-picker-search')?.focus();
  }

  function closePicker() {
    pickerState = null;
    pickerBackdrop.hidden = true;
    pickerBody.innerHTML = '';
  }

  function applyPickerSelection(cardId) {
    if (!pickerState) return;
    const meta = cardMeta(cardId);
    if (pickerState.mode === 'replace') {
      const slot = state.slots.find((s) => s.uid === pickerState.uid);
      if (slot) {
        slot.id = cardId;
        slot.number = meta?.number || cardId.split('_')[0];
        slot.name = meta?.name || cardId;
        slot.reviewed = true;
        if (meta && meta.category !== 'excluded') slot.section = meta.category;
      }
    } else {
      const targetSec = meta && meta.category !== 'excluded' ? meta.category : pickerState.section;
      const existing = state.slots.find((s) => s.id === cardId && s.section === targetSec);
      if (existing) {
        existing.count = Math.min(50, existing.count + 1);
        existing.reviewed = true;
      } else {
        state.slots.push({
          uid: state.nextUid++,
          section: targetSec,
          id: cardId,
          number: meta?.number || cardId.split('_')[0],
          name: meta?.name || cardId,
          count: 1,
          rect: null,
          hasBadge: false,
          badgeRect: null,
          confidence: 1,
          badgeConfidence: 1,
          badgeRaw: '',
          candidates: [],
          reviewed: true,
          manual: true,
        });
      }
    }
    syncDeckNameIfAuto();
    closePicker();
    render();
  }

  function makeCandidateButton(card, { isCurrent = false, scoreText = '' } = {}) {
    const btn = createEl('button', 'dim-candidate-btn');
    btn.type = 'button';
    btn.dataset.candidateId = card.id;
    if (isCurrent) btn.classList.add('is-current');

    const img = document.createElement('img');
    img.src = card.image_url || placeholderUrl;
    img.alt = card.name || card.id;
    img.loading = 'lazy';
    img.onerror = () => {
      img.onerror = null;
      img.src = placeholderUrl;
    };
    btn.appendChild(img);

    const metaWrap = createEl('div', 'dim-candidate-meta');
    metaWrap.appendChild(createEl('span', 'dim-candidate-name', card.name || card.id));
    const sub = createEl('div', 'dim-candidate-sub');
    sub.appendChild(createEl('span', '', card.id));
    if (card.rarity && card.rarity !== '-') {
      sub.appendChild(createEl('span', 'dim-badge dim-badge-rarity', card.rarity));
    }
    if (card.color) sub.appendChild(createEl('span', '', card.color));
    metaWrap.appendChild(sub);
    btn.appendChild(metaWrap);

    btn.appendChild(createEl('span', 'dim-candidate-score', isCurrent ? '選択中' : scoreText));
    btn.addEventListener('click', () => applyPickerSelection(card.id));
    return btn;
  }

  function renderPickerResults(resultsEl) {
    resultsEl.innerHTML = '';
    if (!pickerState || !cardStore) return;
    const q = normalizeSearchText(pickerState.query.trim());
    const matches = [];
    for (const c of cardStore.searchList) {
      if (pickerState.onlySection && c.category !== pickerState.section) continue;
      if (q && !c.searchKey.includes(q)) continue;
      matches.push(c);
      if (matches.length >= 40) break;
    }

    if (matches.length === 0) {
      resultsEl.appendChild(createEl('div', 'dim-section-empty', '一致するカードが見つかりません'));
      return;
    }

    const currentId = pickerState.mode === 'replace'
      ? state.slots.find((s) => s.uid === pickerState.uid)?.id
      : null;

    for (const c of matches) {
      resultsEl.appendChild(makeCandidateButton(c, { isCurrent: c.id === currentId }));
    }
  }

  function renderPicker() {
    pickerBody.innerHTML = '';
    if (!pickerState) return;
    const isReplace = pickerState.mode === 'replace';
    const slot = isReplace ? state.slots.find((s) => s.uid === pickerState.uid) : null;

    pickerTitle.textContent = isReplace
      ? '候補の切替・カード検索'
      : `カードを手動追加（${SECTION_META[pickerState.section]?.label || ''}）`;

    // ① 画像類似度 上位5候補（置換時かつ候補あり）
    if (slot && slot.candidates && slot.candidates.length > 0) {
      const topWrap = createEl('div');
      topWrap.appendChild(createEl('div', 'dim-picker-subtitle', '① 画像類似度 上位候補（タップで即切替）'));
      const list = createEl('div', 'dim-candidate-list');
      for (const cand of slot.candidates.slice(0, 5)) {
        const meta = cardMeta(cand.id) || {
          id: cand.id,
          name: cand.name || cand.id,
          rarity: cand.rarity || '-',
          color: '',
          image_url: placeholderUrl,
        };
        const pct = typeof cand.score === 'number' ? `類似 ${(cand.score * 100).toFixed(1)}%` : '';
        list.appendChild(makeCandidateButton(meta, { isCurrent: cand.id === slot.id, scoreText: pct }));
      }
      topWrap.appendChild(list);
      pickerBody.appendChild(topWrap);
    }

    // ② カード名・番号でのインクリメンタル検索
    const searchWrap = createEl('div');
    searchWrap.appendChild(createEl(
      'div',
      'dim-picker-subtitle',
      isReplace ? '② カード名・番号で検索して変更' : 'カード名・番号で検索して追加'
    ));

    const searchRow = createEl('div', 'dim-picker-search-row');
    const searchInput = createEl('input', 'dim-picker-search');
    searchInput.type = 'search';
    searchInput.placeholder = '例: アユンダ、hBP10-002、SEC、エール…';
    searchInput.value = pickerState.query;

    const scopeLabel = createEl('label', 'dim-picker-scope');
    const scopeCheck = document.createElement('input');
    scopeCheck.type = 'checkbox';
    scopeCheck.checked = pickerState.onlySection;
    scopeLabel.appendChild(scopeCheck);
    scopeLabel.appendChild(document.createTextNode(` ${SECTION_META[pickerState.section]?.label || ''}のみ`));

    searchRow.appendChild(searchInput);
    searchRow.appendChild(scopeLabel);
    searchWrap.appendChild(searchRow);

    const resultsEl = createEl('div', 'dim-candidate-list');
    resultsEl.style.marginTop = '8px';
    searchWrap.appendChild(resultsEl);
    pickerBody.appendChild(searchWrap);

    searchInput.addEventListener('input', () => {
      pickerState.query = searchInput.value;
      renderPickerResults(resultsEl);
    });
    scopeCheck.addEventListener('change', () => {
      pickerState.onlySection = scopeCheck.checked;
      renderPickerResults(resultsEl);
    });

    renderPickerResults(resultsEl);
  }

  // --- アクション ---

  function downloadDeckJson() {
    const deckMap = getDeckMap();
    const deckName = defaultDeckNameFromState();
    const jsonText = JSON.stringify(deckMap, null, 2);
    const bom = new Uint8Array([0xEF, 0xBB, 0xBF]);
    const blob = new Blob([bom, jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sanitizeFileName(deckName)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function confirmImport() {
    const deckMap = getDeckMap();
    if (Object.keys(deckMap).length === 0) return;
    const totals = computeSlotTotals(state.slots);
    const oshiSlot = state.slots.find((s) => s.section === 'oshi' && s.id) || null;
    const meta = {
      deckName: defaultDeckNameFromState(),
      totals,
      layout: state.layout,
      elapsedMs: state.elapsedMs,
      sourceName: state.sourceName,
      oshi: oshiSlot ? (cardMeta(oshiSlot.id) || { id: oshiSlot.id, name: oshiSlot.name }) : null,
      slots: state.slots.map((s) => ({ ...s })),
    };

    try {
      const result = typeof options.onImport === 'function' ? await options.onImport(deckMap, meta) : undefined;
      if (result !== false) close();
    } catch (err) {
      setStatus(`取り込みエラー: ${err?.message || err}`, 'error');
    }
  }

  // --- イベント配線（クローズ時完全解除） ---

  const onPaste = (e) => {
    if (state.closed) return;
    const items = [...(e.clipboardData?.items || [])];
    const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        loadImageSource(file, 'clipboard-image.png');
        return;
      }
    }
    const imgFile = [...(e.clipboardData?.files || [])].find((f) => f.type && f.type.startsWith('image/'));
    if (imgFile) {
      e.preventDefault();
      loadImageSource(imgFile, imgFile.name || 'clipboard-image.png');
    }
  };

  const onKeyDown = (e) => {
    if (state.closed) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!pickerBackdrop.hidden) closePicker();
      else close();
    }
  };

  function close() {
    if (state.closed) return;
    state.closed = true;
    revokeCurrentObjectUrl();
    document.removeEventListener('paste', onPaste);
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    if (activeController === controller) activeController = null;
    if (typeof options.onClose === 'function') options.onClose();
  }

  closeIconBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  pickerCloseBtn.addEventListener('click', closePicker);
  pickerBackdrop.addEventListener('click', (e) => {
    if (e.target === pickerBackdrop) closePicker();
  });
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  document.addEventListener('paste', onPaste);
  document.addEventListener('keydown', onKeyDown, true);
  document.body.appendChild(overlay);
  render();

  const controller = {
    close,
    loadSource: loadImageSource,
    getState: () => ({ ...state, slots: state.slots.map((s) => ({ ...s })) }),
    getDeckMap,
    element: overlay,
  };
  activeController = controller;

  if (options.initialImage) {
    loadImageSource(options.initialImage, options.initialImageName || '');
  }

  return controller;
}

// 通常スクリプト（deck_builder.js 等）からも利用できるようグローバルへ公開
if (typeof window !== 'undefined') {
  window.openDeckImageModal = openDeckImageModal;
}
