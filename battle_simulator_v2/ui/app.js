/**
 * アプリ本体（オーケストレーター）: デッキ選択 → エンジン生成 → 盤面描画・AI・リプレイ・Undo・設定統合
 *
 * 責務分割された ui/ サブモジュール:
 *   - build-watch.js : 開発時の更新検知（CORE_WATCH_FILES + 使用カード定義の Last-Modified 監視）
 *   - deck-loader.js : テストデッキ(manifest.json)＋保存デッキ(localStorage)の一覧取得・解決
 *   - online-ui.js   : オンラインロビー制御・セッション同期・視点/相手情報マスク
 *   - pointer-dnd.js : Pointer Events ベースの自前D&Dと選択肢マッピング
 *   - inspector.js   : カード詳細HTML・インスペクタ/アーカイブモーダル・選択ポップアップ・ホバープレビュー
 *   - fx-overlay.js  : ステップバー/トースト・サイコロ・公開カード・アタック矢印SVG・ターン切替通知
 *   - board.js       : 盤面・手札のDOMレンダリング
 *   - replays.js     : リプレイの保存・読込・シリアライズ
 *
 * 操作モデル:
 *   - カード操作はドラッグ&ドロップ（エンジンの決定ポイントの選択肢を src/dst にマッピング）
 *   - ステップ進行・引き直し・推しスキルなどカードを動かさない操作は右パネルのボタン
 *   - フィールドの表向きカードはクリックで詳細（インスペクタ）
 */

import { CardLibrary } from '../core/cards.js';
import { Engine, cloneGameDeck } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import { GenerativeAI, validateGenerativeEndpoint } from '../core/ai/generative.js';
import { AI_DIFFICULTIES, createAIForDifficulty } from '../core/ai/lookahead.js';
import { scoreOptions, bestOptionId } from '../core/ai/score.js';
import { STEP_NAMES } from '../core/constants.js';
import { isFrontlineMoveBlocked } from '../core/zones.js';
import { distinctKeyOf, isMultiSelectionValid } from '../core/effects/runner.js';
import { renderSide, renderHand, renderOppHand } from './board.js';
import {
  loadCacheReplays, loadFileReplays, saveReplayToCache, deleteCacheReplay,
  exportCacheReplaysText, importReplaysText, replayLabel, buildReplayFromEngine,
} from './replays.js';
import { checkBuildUpdatesAsync } from './build-watch.js';
import { loadDeckSources, resolveDeckMap, loadAndRenderDeckPreview, registerTempDeck, isTempDeckKey } from './deck-loader.js';
import { openDeckImageModal } from '../../js/deck_image_modal.js';
import { createOnlineController } from './online-ui.js';
import { optionDnD, createDnDController } from './pointer-dnd.js';
import {
  escapeText, showInspector, showArchive, showChooser, setupModals, setupPreview,
  setupTouchLongPress, registerInspectTarget, wasRecentLongPress, isMobileSheetMode,
  cardPreviewSummary, buildCardMiniBadgesHtml, formatArtMetaHtml,
  closeChooser, hidePreview, showConfirmModal, closeConfirmModal,
} from './inspector.js';
import { createFxController } from './fx-overlay.js';

let lib = null;
let engine = null;
let currentDeckMaps = null; // 直近に開始した対局の [map1, map2]（デッキ構成）。リプレイ保存で自己完結データにする。
let currentDeckKeys = null; // 直近の [key1, key2]（デッキ名・表示用）
let showAllActions = false;
let resumingStart = false; // リロード後の自動再開中はビルド更新チェックを行わない

let replay = null;
let isReplaying = false; // 観戦再生中か（設定UIの出し分けに使う）
let boardViewIdx = 0; // 盤面で「手前(下=side-player)」に描くプレイヤー番号。オンラインP2は1（自分の盤面を手前に）。
let selectedClickSrc = null; // 左クリック行動メニューで選択中のカード src（移動先ハイライト用）
let renderedLogCount = 0;
let renderedFirstLog = '';

const CATEGORY_BADGE_LABELS = {
  bloom: 'ブルーム',
  collab: 'コラボ',
  gift: 'ギフト',
  support: 'サポート',
  oshi: '推しスキル',
  spOshi: 'SP推しスキル',
  oshiStage: '推しステージ',
  art: 'アーツ',
  activated: '起動能力',
  attach: '装着時',
  trigger: '自動誘発',
};

// ============ オンライン・演出・D&D コントローラ ============

const online = createOnlineController({
  resolveDeckMap,
  startGame,
  getEngine: () => engine,
  render,
  onBeforeStart: () => {
    aiOverride = [false, false]; // オンラインはAIを動かさない（手ログだけ適用）
    aiAgents[0] = aiAgents[1] = null;
  },
});

const fx = createFxController({
  sideElFor,
  selfPlayerIdx,
  getCardByNumber: (num) => (num && lib ? lib.getByNumber(num) : null),
  getPlayerName: (i) => engine?.state.players[i]?.name || `プレイヤー${i + 1}`,
  onSkipInterstitial: () => {
    if (diceDelayTimer) {
      clearTimeout(diceDelayTimer);
      diceDelayTimer = null;
    }
    if (engine) render();
  },
});

const dnd = createDnDController({
  getEngine: () => isReplaying ? null : engine,
  onChoose: (x, y, opts) => showChooser(x, y, opts, '', (id) => engine?.apply(id), {
    onHover: (opt) => highlightActionOption(opt),
    onLeave: () => clearActionLinks(),
    onClose: () => clearActionLinks(),
  }),
});

/** 行動ボタンホバー時の盤面ホロメン連動ハイライトを全解除 */
function clearActionLinks() {
  for (const el of document.querySelectorAll('.action-link-src, .action-link-dst')) {
    el.classList.remove('action-link-src', 'action-link-dst');
  }
}

/** 選択肢に対応する盤面ホロメン／手札をホバー連動で光らせる */
function highlightActionOption(opt) {
  clearActionLinks();
  const s = engine?.state;
  const pending = s?.pending;
  if (!pending || !opt) return;
  const a = pending.player;
  const o = 1 - a;
  const mark = (sel, cls) => {
    const el = sel ? document.querySelector(sel) : null;
    if (el) el.classList.add(cls);
  };
  const dndInfo = optionDnD(pending, opt);
  if (dndInfo) {
    mark(`[data-src="${dndInfo.src}"]`, 'action-link-src');
    for (const dst of dndInfo.dsts || []) {
      // 「場に出す」(table)全体は光らせず、具体的なスロット/対象のみ光らせる
      if (dst.endsWith(':zone:table')) continue;
      mark(`[data-drop="${dst}"]`, 'action-link-dst');
    }
  } else if (opt.kind === 'activatedAbility' && opt.pos) {
    mark(`[data-src="${a}:${opt.pos.zone}:${opt.pos.index}"]`, 'action-link-src');
  } else if (opt.kind === 'oshiSkill') {
    const sideEl = sideElFor(a);
    sideEl?.querySelector('.zone.oshi .card')?.classList.add('action-link-src');
  } else if ((pending.type === 'attachCheer' || pending.type === 'attachLifeCheer') && opt.pos) {
    mark(`[data-drop="${a}:mem:${opt.pos.zone}:${opt.pos.index}"]`, 'action-link-dst');
  } else if (pending.type === 'performance' && opt.kind === 'art' && opt.target) {
    mark(`[data-src="${a}:${opt.zone}:0"]`, 'action-link-src');
    mark(`[data-drop="${o}:mem:${opt.target.zone}:${opt.target.index || 0}"]`, 'action-link-dst');
  }
}

/** 左クリック選択モード（移動先ハイライト）を解除 */
function clearClickSelection() {
  selectedClickSrc = null;
  for (const el of document.querySelectorAll('.click-selected, .click-drop-ok')) {
    el.classList.remove('click-selected', 'click-drop-ok');
  }
  clearActionLinks();
}

/** 指定 src で現在実行可能な選択肢を抽出（人間手番のみ） */
function executableOptionsForSrc(src, extraMeta = null) {
  if (isReplaying) return [];
  const s = engine?.state;
  const pending = s?.pending;
  if (!pending || pending.player == null) return [];
  if (aiEnabled(pending.player)) return [];
  if (online.isOnline && (online.isSpectator || online.responsibleIdx(s) !== online.myIdx)) return [];
  const list = [];
  for (const opt of pending.options || []) {
    const dndInfo = optionDnD(pending, opt);
    if (dndInfo && dndInfo.src === src) {
      list.push(opt);
    } else if (
      extraMeta?.kind === 'holomem' &&
      opt.kind === 'activatedAbility' &&
      pending.player === extraMeta.sideIdx &&
      opt.pos?.zone === extraMeta.zone &&
      opt.pos?.index === extraMeta.index
    ) {
      list.push(opt);
    }
  }
  return list;
}

/** ホロメン詳細インスペクタ向け: 現在の継続効果・修正内訳配列 */
function buildHolomemModifiers(holomem, sideIdx, zone) {
  const s = engine?.state;
  const fxSys = engine?.effects;
  if (!s || !fxSys || !holomem) return [];
  const items = [];
  const baseHp = holomem.stack[0]?.hp ?? 0;
  const effHp = engine.effectiveHp(holomem);
  if (effHp !== baseHp) {
    const diff = effHp - baseHp;
    items.push({
      tone: diff > 0 ? 'pos' : 'neg',
      label: `最大HP ${diff > 0 ? '+' : ''}${diff}`,
      detail: `基礎 ${baseHp} → 現在 ${effHp}`,
    });
  }
  const artsMod = fxSys.artsBonus?.(holomem, sideIdx) || 0;
  if (artsMod !== 0) {
    items.push({
      tone: artsMod > 0 ? 'pos' : 'neg',
      label: `アーツ ${artsMod > 0 ? '+' : ''}${artsMod}`,
      detail: '継続効果・装着サポート等によるアーツ修正',
    });
  }
  const artRecv = fxSys.damageReceivedDelta?.(holomem, zone, 'arts', null) || 0;
  if (artRecv !== 0) {
    items.push({
      tone: artRecv < 0 ? 'pos' : 'neg',
      label: `被アーツダメ ${artRecv > 0 ? '+' : ''}${artRecv}`,
      detail: artRecv < 0 ? 'アーツダメージ軽減中' : '受けるアーツダメージ増加中',
    });
  }
  const spRecv = fxSys.damageReceivedDelta?.(holomem, zone, 'special', null) || 0;
  if (spRecv !== 0) {
    items.push({
      tone: spRecv < 0 ? 'pos' : 'neg',
      label: `被特殊ダメ ${spRecv > 0 ? '+' : ''}${spRecv}`,
      detail: spRecv < 0 ? '特殊ダメージ軽減中' : '受ける特殊ダメージ増加中',
    });
  }
  const imm = fxSys.damageImmuneInfo?.(holomem, zone, 'arts', null);
  if (imm?.immune) {
    items.push({ tone: 'gold', label: 'ダメージ免疫', detail: imm.reason || '効果によりダメージを受けない' });
  }
  if (zone === 'center') {
    const baseBaton = holomem.stack[0]?.batonTouch || [];
    const effBaton = engine._effectiveBatonCost(holomem, baseBaton, sideIdx) || [];
    if (effBaton.length !== baseBaton.length) {
      const diff = effBaton.length - baseBaton.length;
      items.push({
        tone: diff < 0 ? 'pos' : 'neg',
        label: `バトン ${diff > 0 ? '+' : ''}${diff}`,
        detail: `必要エール ${baseBaton.length}個 → ${effBaton.length}個`,
      });
    }
  }
  if (isFrontlineMoveBlocked(s, holomem, sideIdx)) {
    items.push({ tone: 'neg', label: '移動不可', detail: '前衛からのバトンタッチ・交代が禁止' });
  }
  const oshiStage = engine._oshiStage?.(sideIdx);
  if (holomem.skipNextReset || oshiStage?.blocksReset?.(holomem, engine, sideIdx)) {
    items.push({ tone: 'neg', label: '起きない', detail: '次のリセットステップでアクティブにならない' });
  }
  if (fxSys.isAbilityNullified?.(holomem, sideIdx)) {
    items.push({ tone: 'neg', label: '能力無効', detail: 'このホロメンの能力は無効化中' });
  }
  if (fxSys.isTreatedAllColors?.(holomem)) {
    items.push({ tone: 'gold', label: '全色扱い', detail: 'すべての色を持つホロメンとして扱う' });
  }
  return items;
}

// ============ デッキ選択画面 ============

function attachImportedDeckToPlayer(playerNum, deckMap, meta) {
  const selectId = playerNum === 2 ? 'deck-p2' : 'deck-p1';
  const select = document.getElementById(selectId);
  if (!select) return false;
  const totalCount = Object.values(deckMap || {}).reduce((s, n) => s + (Math.max(0, Number(n) || 0)), 0);
  if (totalCount === 0) return false;
  const baseName = (meta?.deckName || (meta?.oshi?.name ? `${meta.oshi.name} デッキ` : `P${playerNum}画像デッキ`)).trim();
  const label = `📷 画像: ${baseName} (${totalCount}枚)`;
  const key = registerTempDeck(label, deckMap);
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = label;
  select.appendChild(opt);
  select.value = key;
  select.dispatchEvent(new Event('change'));
  const errBox = document.getElementById('setup-error');
  if (errBox) errBox.textContent = '';
  return true;
}

async function initSetupScreen() {
  const sources = await loadDeckSources();
  const settings = getSettings();
  const lastKey = { 'deck-p1': settings.lastDeckP1, 'deck-p2': settings.lastDeckP2 };
  for (const id of ['deck-p1', 'deck-p2']) {
    const select = document.getElementById(id);
    select.innerHTML = '';
    // 前回使用したデッキが（今も候補に）あればそれを初期選択。無ければ「選択してください」を促す
    const last = lastKey[id];
    const hasLast = last && sources.some((s) => s.key === last);
    if (!hasLast) {
      const ph = document.createElement('option');
      ph.value = '';
      ph.textContent = '選択してください';
      ph.disabled = true;
      ph.selected = true;
      select.appendChild(ph);
    }
    for (const s of sources) {
      const opt = document.createElement('option');
      opt.value = s.key;
      opt.textContent = s.label;
      if (hasLast && s.key === last) opt.selected = true;
      select.appendChild(opt);
    }
    const previewId = id === 'deck-p1' ? 'deck-preview-p1' : 'deck-preview-p2';
    const previewEl = document.getElementById(previewId);
    const refreshPreview = () => loadAndRenderDeckPreview(previewEl, select.value, lib);
    select.addEventListener('change', refreshPreview);
    refreshPreview();
  }
  for (const playerNum of [1, 2]) {
    const btn = document.getElementById(`import-image-p${playerNum}`);
    btn?.addEventListener('click', () => {
      openDeckImageModal({
        theme: 'dark',
        title: `📷 プレイヤー${playerNum} デッキ画像読込`,
        showDeckNameInput: true,
        onImport: (deckMap, meta) => attachImportedDeckToPlayer(playerNum, deckMap, meta),
      });
    });
  }
  const startBtn = document.getElementById('start-button');
  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      await startGame({ useGenerative: true });
    } finally {
      startBtn.disabled = false;
    }
  });

  // デッキ選択画面のCPU設定（設定パネルと同じ settings.aiPlayers を読み書き＝自動的に同期）
  document.getElementById('setup-ai-buttons').addEventListener('click', (e) => {
    const idx = e.target.dataset?.ai;
    if (idx == null) return;
    const current = getSettings().aiPlayers || [false, false];
    current[Number(idx)] = !current[Number(idx)];
    aiOverride = null; // 手動変更したらURL上書きは解除
    saveSettings({ aiPlayers: current });
    refreshSettingsUI();
  });
  // デッキ選択画面のCPU難易度設定（設定パネルと同じ settings.aiDifficulty を読み書き＝同期）
  document.getElementById('setup-difficulty-buttons')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-difficulty]');
    if (!btn) return;
    selectDifficulty(btn.dataset.difficulty);
  });
  refreshSettingsUI(); // 現在の設定をボタンに反映
}

/**
 * 対局を開始する。
 * @param {object} opts 省略時はデッキ選択画面の入力から開始。リプレイ再生では以下で「ドロップダウン非依存」に開始する:
 *   - map1/map2 … デッキ構成({id:枚数})を直接指定（リプレイの自己完結データ。最優先）
 *   - key1/key2 … デッキ名から解決（登録デッキ）。map が無い時のフォールバック＋表示名
 *   - seed/first … シードと先攻（テスト/リプレイ/旧オンラインルームで明示時のみ事前固定。省略時は開始時にランダム抽選勝者が選択）
 *   - isReplay … 再生用フラグ（前回デッキの保存・ビルド更新リロードをスキップ）
 */
async function startGame(opts = {}) {
  const errBox = document.getElementById('setup-error');
  errBox.textContent = '';
  try {
    const connectedPlayers = opts.useGenerative ? readGenerativePlayers() : [null, null];
    const key1 = opts.key1 != null ? opts.key1 : document.getElementById('deck-p1').value;
    const key2 = opts.key2 != null ? opts.key2 : document.getElementById('deck-p2').value;
    // デッキ構成: 明示マップ(リプレイの自己完結データ)を最優先。無ければデッキ名から解決。
    //   → これにより「ドロップダウンに無い/登録されていないデッキ」でもリプレイを正しく再生できる。
    let map1; let map2;
    try {
      const src1 = opts.map1 != null ? opts.map1 : (key1 ? await resolveDeckMap(key1) : null);
      const src2 = opts.map2 != null ? opts.map2 : (key2 ? await resolveDeckMap(key2) : null);
      if (!src1 || !src2) { errBox.textContent = 'デッキを選択してください'; return; }
      map1 = CardLibrary.normalizeDeckMap(src1);
      map2 = CardLibrary.normalizeDeckMap(src2);
    } catch (e) {
      errBox.textContent = (opts.isReplay ? 'リプレイのデッキ読み込みに失敗しました: ' : 'デッキの読み込みに失敗しました: ') + e.message;
      return;
    }
    const deck1 = lib.buildGameDeck(map1);
    const deck2 = lib.buildGameDeck(map2);
    const errors = [
      ...deck1.errors.map((e) => `P1: ${e}`),
      ...deck2.errors.map((e) => `P2: ${e}`),
    ];
    if (errors.length > 0) {
      errBox.textContent = errors.join('\n');
      return;
    }
    // 最新コードの反映チェックは対戦開始をブロックしない非同期軽量実行にする
    // （更新が見つかった場合のみ控えめなバナーで再読み込みを案内）
    const isAutostart = opts.isReplay || opts.online || new URLSearchParams(location.search).has('autostart')
      || new URLSearchParams(location.search).has('replay') || new URLSearchParams(location.search).has('applied');
    const deckNumbers = [...Object.keys(map1), ...Object.keys(map2)]
      .map((id) => lib.get(id)?.number)
      .filter(Boolean);
    if (!isAutostart && !resumingStart) {
      checkBuildUpdatesAsync(deckNumbers, () => {
        const banner = document.getElementById('update-banner');
        if (banner) {
          banner.hidden = false;
          banner.classList.add('show');
        }
      });
    }
    // 正常に組めたデッキを「前回使用」として記憶（一時画像デッキはリロードで消えるため除外）。リプレイ再生では記憶しない。
    if (!opts.isReplay && !opts.online && key1 && key2) {
      const savePatch = {};
      if (!isTempDeckKey(key1)) savePatch.lastDeckP1 = key1;
      if (!isTempDeckKey(key2)) savePatch.lastDeckP2 = key2;
      if (Object.keys(savePatch).length > 0) saveSettings(savePatch);
    }
    currentDeckMaps = [map1, map2];
    currentDeckKeys = [key1 || null, key2 || null];
    const seedInput = document.getElementById('seed-input').value;
    const seed = opts.seed != null ? opts.seed : (seedInput ? Number(seedInput) : Math.floor(Math.random() * 1e9));
    currentSeed = seed;
    // カード効果定義の事前読み込み（手書き定義 > テキスト自動コンパイル）
    const registry = new EffectRegistry();
    const numbers = [...Object.keys(map1), ...Object.keys(map2)]
      .map((id) => lib.get(id)?.number)
      .filter(Boolean);
    await registry.preload(numbers, lib);
    clearDriveTimers();
    replay?.stop();
    replay = null;
    engine = new Engine({
      decks: [deck1, deck2],
      seed,
      firstPlayer: opts.first != null ? Number(opts.first) : undefined, // リプレイ/テスト明示時のみ事前固定。未指定時は開始後にランダム抽選勝者が選択
      names: ['プレイヤー1', 'プレイヤー2'],
      onChange: render,
      registry,
      confirmOptionalEffects: getSettings().confirmOptionalEffects !== false, // 任意効果の発動確認（既定ON）
      detailLog: true, // 詳細ログを常に記録（自己対戦ハーネス ?full= 等が使用。UIのコピー機能はリプレイ保存に置き換えたため廃止）
      cardLibrary: lib, // AIの相手ブルーム脅威見積り用（公開のカードプール参照）
    });
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('game-screen').classList.add('active');
    isReplaying = !!opts.isReplay;
    online.setOnline(!!opts.online);
    aiAgents[0] = aiAgents[1] = null; // 新規対局ごとにAIインスタンスとBeliefキャッシュを初期化
    generativePlayers = connectedPlayers;
    updateGenerativeStatus();
    fx.resetForNewGame(); // 対戦開始の先攻/後攻アナウンスを新規対局ごとに出し直す
    renderedLogCount = 0;
    renderedFirstLog = '';
    clearClickSelection();
    closeChooser();
    updateModeUI(); // モード（ソロ/観戦再生/オンライン）に応じて設定UIを出し分ける
    refreshSettingsUI();
    engine.start();
    updateBoardScale();
    // 詳細ログ用: 各プレイヤーが「人間 / CPU(難易度・探索方式)」のどれかを記録
    for (let i = 0; i < 2; i++) {
      engine.state.detailLogs.push(`[プレイヤー${i + 1}] = ${describePlayerMode(i)}`);
    }
    return engine;
  } catch (e) {
    errBox.textContent = e.message;
  }
}

// ============ モード・視点ヘルパー ============

/** 「あなた」に当たるプレイヤー番号（オンライン対戦者＝自分／ソロ対CPU＝人間1人）。無ければnull（ホットシート/観戦）。 */
function selfPlayerIdx() {
  if (online.isOnline) return online.isSpectator ? null : online.myIdx;
  const humans = [0, 1].filter((i) => !aiEnabled(i));
  return humans.length === 1 ? humans[0] : null;
}

/** プレイヤー番号 → 盤面のDOM要素（視点 boardViewIdx に応じて手前/奥を割り当て）。 */
function sideElFor(playerIdx) {
  return document.getElementById(playerIdx === boardViewIdx ? 'side-player' : 'side-opponent');
}

// 再生スピード（1手の間隔）。進行速度設定(stepSpeed)に連動させる＝再生中は「進行速度」が再生スピードとして効く。
const REPLAY_DELAYS = { fast: 350, normal: 1100, slow: 2200 };
function replayDelayMs() { return REPLAY_DELAYS[getSettings().stepSpeed] ?? 1100; }

/**
 * モード（ソロ/観戦再生/オンライン対戦）に応じて設定UIを出し分ける。
 *   - 観戦再生: AI/先読み/任意効果/評価値/投了/保存 を隠す（残すは 再生速度・リセット）。進行速度を「再生速度」に。
 *   - オンライン: AI/先読み/進行速度/評価値/リセット/保存 を隠す（残すは 任意効果確認・投了・退室）。
 *   - ソロ: 全部表示。
 */
function updateModeUI() {
  const mode = online.isOnline ? 'online' : isReplaying ? 'replay' : 'solo';
  document.getElementById('game-screen').classList.toggle('is-replay', isReplaying);
  document.getElementById('replay-advance').hidden = true;
  const setSec = (id, show) => { const sec = document.getElementById(id)?.closest('.settings-section'); if (sec) sec.style.display = show ? '' : 'none'; };
  const setBtn = (id, show) => { const b = document.getElementById(id); if (b) b.style.display = show ? '' : 'none'; };
  // セクション可視性
  setSec('ai-buttons', mode === 'solo');
  setSec('difficulty-buttons', mode === 'solo');
  setSec('lookahead-turns-buttons', mode === 'solo');
  setSec('show-eval-buttons', mode === 'solo');
  setSec('hotseat-view-buttons', mode === 'solo');
  setSec('confirm-optional-buttons', mode !== 'replay');       // ソロ・オンラインは表示、再生は隠す
  setSec('pause-speed-buttons', mode !== 'online');            // ソロ・再生は表示、オンラインは隠す
  // ボタン可視性
  setBtn('save-replay-button', mode === 'solo');
  setBtn('reset-game-button', mode !== 'online');             // オンラインは「退室」を使う
  setBtn('concede-p1-button', mode === 'solo' || (mode === 'online' && online.myIdx === 0));
  setBtn('concede-p2-button', mode === 'solo' || (mode === 'online' && online.myIdx === 1));
  setBtn('online-leave-button', mode === 'online');
  // 進行速度ラベル
  const label = document.getElementById('pause-speed-buttons')?.closest('.settings-section')?.querySelector('.settings-label');
  if (label) label.textContent = mode === 'replay' ? '再生速度（観戦）' : '進行速度（CPUの指す速さ・ステップ送り）';
  document.getElementById('play-speed-note').hidden = isReplaying;
  document.getElementById('replay-speed-note').hidden = !isReplaying;
}

// ============ リプレイ（観戦再生） ============

/**
 * リプレイ(applied列)を本物の盤面で再生する。エンジンは記録と同条件で構築し、AIは動かさず記録手だけを順に適用。
 * URL(?applied=) からも、デッキ選択画面の一覧からも、この関数を呼ぶ。
 * 重要: デッキはドロップダウンの選択ではなく「リプレイのデッキ構成(deckA/deckB)」を最優先で使う＝
 *       現在選択中のデッキや、登録されていないデッキに影響されず、必ず記録どおりのデッキで再生する。
 */
async function startReplay({ a, b, deckA, deckB, seed, first, applied, delay = undefined }) {
  if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; } // ステップ自動送りの予約を解除（競合防止）
  aiOverride = [false, false]; // 再生中はAIを動かさない（記録列だけ適用）
  aiAgents[0] = aiAgents[1] = null;
  const seq = Array.isArray(applied) ? applied : String(applied || '').split(',').map((x) => x.trim()).filter(Boolean);
  const hasFirstChoice = seq[0] === 'first_0' || seq[0] === 'first_1' || seq[0] === 'random';
  const game = await startGame({
    map1: deckA || undefined, // 自己完結データ（最優先）
    map2: deckB || undefined,
    key1: a, key2: b,          // 無い時のフォールバック＋表示名
    seed,
    // 新形式リプレイ(applied[0]が選択権結果)では RNG 消費ズレを防ぐため firstPlayer 未指定(null)で開始する
    first: hasFirstChoice ? null : (first != null ? Number(first) : 0),
    isReplay: true,
  });
  if (!game || game !== engine || game.state.phase === 'ended' || !game.state.pending) {
    // デッキ解決に失敗（登録外＆自己完結データ無し等）。startGame が setup-error に理由を表示済み。
    console.warn('リプレイ再生: 対局を開始できませんでした');
    return;
  }
  let idx = 0;
  let timer = null;
  let fixedDelay = 900;
  const canAdvance = () => game === engine && game.state.phase !== 'ended' && !!game.state.pending && idx < seq.length;
  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  const syncSpeed = () => {
    const manual = getSettings().stepSpeed === 'manual';
    const hasNext = canAdvance();
    const button = document.getElementById('replay-advance');
    const hidden = !manual || !hasNext;
    if (button.hidden !== hidden) {
      button.hidden = hidden;
      updateBoardScale();
    }
    if (manual || !hasNext) {
      stop();
    } else if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        if (getSettings().stepSpeed === 'manual') syncSpeed();
        else advance();
      }, fixedDelay ?? delay ?? replayDelayMs());
    }
  };
  const applyOne = () => {
    const pd = game.state.pending;
    const id = seq[idx++];
    const valid = pd.options.some((o) => o.id === id)
      || (pd.type === 'chooseFirstPlayer' && id === 'random')
      || (pd.multiSelect && id === 'confirm');
    try { game.apply(valid ? id : pd.options[0].id); }
    catch (e) { console.warn('観戦再生: 適用失敗', id, e.message); }
    if (!valid) console.warn('観戦再生: 記録とズレ', id, '→ 自動', pd.options[0]?.id);
  };
  const advance = () => {
    if (!canAdvance()) return;
    const pd = game.state.pending;
    // 複数選択(chooseCards)は「トグル列＋確定」を1ステップで一気に適用する。
    // 1枚ずつ遅延を挟むとモーダルが毎回再描画され、選択枚数表示がチラついて「1→2→1のループ」に見えるため。
    if (pd.multiSelect) {
      let guard = 0;
      while (game.state.pending === pd && canAdvance() && guard++ < 200) {
        const wasConfirm = seq[idx] === 'confirm';
        applyOne();
        if (wasConfirm) break; // 確定で複数選択は終了
      }
      fixedDelay = null;
    } else {
      fixedDelay = pd.type === 'stepPause' || pd.options.length === 1 ? 220 : null;
      applyOne();
    }
    syncSpeed();
    if (!canAdvance()) console.log('▶ 観戦再生 終了');
  };
  replay = { advance, stop, syncSpeed };
  syncSpeed();
  console.log('▶ 観戦再生モード開始（記録手数=' + seq.length + '）');
}

// ============ 1手戻す（手動プレイ専用のアンドゥ） ============
//
// エンジンは完全に決定的（乱数=シード付きRNGのみ）なので、現在状態は
// (初期デッキ構成 + シード + 適用した決定列 appliedIds) から一意に再現できる
// （先読みAIの rollout.js / リプレイ機能と同じ原理）。
// よって「1手戻す」= appliedIds を末尾から削って最初から再生し直すだけでよい。
// スナップショットもクローンも不要（ターン修正のクロージャも再生時に正しく張り直される）。

/**
 * いまの局面が「人間の入力待ち」で止まる地点か。
 * = ドライバ(handleAI / handleStepPause)が自動で先へ進めない状態。
 * 戻り先はここに限定する（AIや自動ステップ送りの途中に戻すと、すぐ前へ進んでしまうため）。
 */
function isHumanWaiting(s) {
  if (!s.pending || s.phase === 'ended') return false;
  if (s.pending.player != null && aiEnabled(s.pending.player)) return false; // AIが自動で指す
  // ステップ境界(stepPause)は「手動」以外では自動送りされる→入力待ちとは見なさない
  if (s.pending.type === 'stepPause' && (PAUSE_SPEEDS[getSettings().stepSpeed] ?? 700) !== 0) return false;
  return true;
}

/**
 * 現在の engine と同じ初期条件で新エンジンを作り、appliedIds の先頭 count 手だけを再生する。
 * 描画フックは付けずに静かに作る（呼び出し側で swap 後に render する）。
 */
function rebuildEngineTo(count) {
  const ri = engine._replayInfo;
  const fresh = new Engine({
    decks: ri.decks.map(cloneGameDeck), // 独立コピー（汚染防止）
    seed: ri.seed,
    firstPlayer: ri.firstPlayer,
    names: ri.names,
    onChange: () => {},                 // 再生中は描画しない
    registry: engine.registry,          // 効果定義は不変なので共有してよい
    confirmOptionalEffects: engine.confirmOptionalEffects,
    detailLog: engine.detailLog,
    cardLibrary: engine.cardLibrary,
  });
  fresh.start();
  const ids = engine.state.appliedIds;
  for (let i = 0; i < count; i++) {
    if (fresh.state.phase === 'ended' || !fresh.state.pending) break;
    try { fresh.apply(ids[i]); } catch { break; }
  }
  return fresh;
}

/** 戻れる地点（直前の人間入力待ち）の applied 手数を返す。無ければ null。 */
function findUndoTarget() {
  if (!engine || isReplaying) return null;
  const n = (engine.state.appliedIds || []).length;
  // 現局面(=n手適用)より手前で、最大の「人間入力待ち」になる手数を探す。
  // 戻り先は対局本編(playing)に限定する（セットアップ=引き直し/配置までは戻さない）。
  for (let m = n - 1; m >= 0; m--) {
    const sim = rebuildEngineTo(m);
    if (sim.state.phase === 'playing' && isHumanWaiting(sim.state)) return m;
  }
  return null;
}

/** 進行中の自動送りタイマーをすべて解除（戻した先で古いタイマーが暴発しないように） */
function clearDriveTimers() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; }
  if (diceDelayTimer) { clearTimeout(diceDelayTimer); diceDelayTimer = null; }
  aiJob?.abort();
  aiJob = null;
}

/** 1手戻す。押すたびに直前の「自分（人間）の決定」をやり直せる地点へ戻る。 */
function undoOneMove() {
  const target = findUndoTarget();
  if (target == null) return false;
  clearDriveTimers();
  const fresh = rebuildEngineTo(target);
  fresh.onChange = render; // 以降の操作で通常どおり再描画する
  engine = fresh;
  // 再生で作り直した盤面に対し、演出系の「表示済み」マーカーを現局面に合わせる
  // （古い大型表示=サイコロ/公開/ターン通知/ステップトーストを再生し直さないため）。
  fx.syncAfterUndo(fresh.state);
  lastChoicePending = null;
  selectedChoiceId = null;
  renderedLogCount = 0;
  renderedFirstLog = '';
  clearClickSelection();
  closeChooser();
  render();
  return true;
}

/** 1手戻すボタンの表示/活性を更新（手動プレイ中だけ表示）。render から呼ぶ。 */
function updateUndoButton(s) {
  const btn = document.getElementById('undo-button');
  if (!btn) return;
  // 観戦再生中・完全CPU対戦・対局前(セットアップ)・対局終了後は隠す。
  // = 人間が操作する対局の本編(playing)中だけ出す。
  const anyHuman = !aiEnabled(0) || !aiEnabled(1);
  const show = !isReplaying && !online.isOnline && anyHuman && s.phase === 'playing'; // オンラインは戻せない（同期状態）
  // CSS既定が display:none のため、表示時は空文字('')ではなく明示的に 'block' を入れる
  // （'' だとインライン指定が消えてCSSの none に戻り、見えなくなる）。
  btn.style.display = show ? 'block' : 'none';
  if (!show) return;
  // 活性判定は軽量に: 1手以上適用済みなら押せる扱い（厳密な戻り先探索=再構築は
  // クリック時にだけ行う。毎描画で再構築すると終盤で重くなるため）。
  btn.disabled = (s.appliedIds || []).length === 0;
}

/** デッキ選択画面のリプレイ一覧を再描画（キャッシュ＋replay_data/ ファイル）。 */
async function renderReplayList() {
  const box = document.getElementById('replay-list');
  if (!box) return;
  box.textContent = '読み込み中…';
  let cache = [];
  let files = [];
  try { cache = loadCacheReplays(); } catch { /* 無視 */ }
  try { files = await loadFileReplays(); } catch { /* 無視 */ }
  const all = [...cache, ...files];
  if (all.length === 0) { box.innerHTML = '<div class="replay-empty">保存済みリプレイはありません（対戦後にリザルトの「リプレイを保存」、または replay_data/ にJSONを置く）</div>'; return; }
  box.innerHTML = '';
  for (const r of all) {
    const row = document.createElement('div');
    row.className = 'replay-row';
    const tag = r.source === 'file' ? '📁' : '💾';
    const label = document.createElement('span');
    label.className = 'replay-label';
    label.textContent = `${tag} ${replayLabel(r)}`;
    const play = document.createElement('button');
    play.className = 'replay-play';
    play.textContent = '▶ 再生';
    play.addEventListener('click', () => {
      startReplay({ a: r.a, b: r.b, deckA: r.deckA, deckB: r.deckB, seed: r.seed, first: r.first, applied: r.applied });
    });
    row.appendChild(label);
    row.appendChild(play);
    if (r.source === 'cache') {
      const del = document.createElement('button');
      del.className = 'replay-del';
      del.textContent = '🗑';
      del.title = '削除';
      del.addEventListener('click', () => {
        if (deleteCacheReplay(r.id)) renderReplayList();
      });
      row.appendChild(del);
    }
    box.appendChild(row);
  }
}

/** リプレイUIのボタン群を一度だけ配線する。 */
function setupReplayUI() {
  const msg = (t) => { const m = document.getElementById('replay-msg'); if (m) { m.textContent = t; setTimeout(() => { if (m.textContent === t) m.textContent = ''; }, 2500); } };
  document.getElementById('replay-refresh')?.addEventListener('click', renderReplayList);
  document.getElementById('replay-export')?.addEventListener('click', () => {
    const text = exportCacheReplaysText();
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'bsv2-replays.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    msg('エクスポートしました');
  });
  const fileInput = document.getElementById('replay-import-file');
  document.getElementById('replay-import')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const n = importReplaysText(text);
      msg(`${n}件インポートしました`);
      renderReplayList();
    } catch (e) { msg('インポート失敗: ' + e.message); }
    fileInput.value = '';
  });
  // リザルトの「リプレイを保存」ボタン
  document.getElementById('save-replay-button')?.addEventListener('click', () => {
    const btn = document.getElementById('save-replay-button');
    if (!engine) return;
    // デッキ名(表示用)＋デッキ構成(自己完結データ)をリプレイに含める＝再生時にドロップダウンに依存しない。
    const a = currentDeckKeys?.[0]; const b = currentDeckKeys?.[1];
    const replay = buildReplayFromEngine(engine, a, b, currentSeed, currentDeckMaps?.[0], currentDeckMaps?.[1]);
    if (generativePlayers.some(Boolean)) replay.generativeAI = generativeResults();
    const id = saveReplayToCache(replay);
    btn.textContent = id ? '✅ 保存しました' : '⚠ 保存失敗';
    setTimeout(() => { btn.textContent = '💾 リプレイを保存'; }, 1800);
  });
}

// ============ 描画フック・進行管理 ============

/** メインステップ中に発動可能な推しスキルのアクション一覧 */
function oshiSkillActions(sideIdx) {
  if (isReplaying) return [];
  const s = engine?.state;
  if (!s?.pending || s.pending.type !== 'main' || s.pending.player !== sideIdx) return [];
  if (aiEnabled(sideIdx)) return [];
  return s.pending.options.filter((o) => o.kind === 'oshiSkill');
}

const hooks = {
  onInspect: (data) => showInspector(data),
  onArchive: (sideIdx) => showArchive(engine.state.players[sideIdx]),
  previewSummary: (card) => cardPreviewSummary(card),
  holomemModifiers: (holomem, sideIdx, zone) => buildHolomemModifiers(holomem, sideIdx, zone),
  effectiveBaton: (holomem, sideIdx) => engine._effectiveBatonCost(holomem, holomem.stack[0].batonTouch || [], sideIdx) || [],
  // 左クリック: 実行可能アクションがあればコンテキストメニュー＆移動先ハイライト、無ければ詳細インスペクタ
  onCardClick: ({ kind, sideIdx, zone, index, src, event, el, detail }) => {
    const chooser = document.getElementById('chooser');
    if (selectedClickSrc === src && chooser?.style.display !== 'none') {
      closeChooser();
      clearClickSelection();
      return;
    }
    const opts = executableOptionsForSrc(src, { kind, sideIdx, zone, index });
    if (opts.length === 0) {
      closeChooser();
      clearClickSelection();
      showInspector(detail);
      return;
    }
    clearClickSelection();
    selectedClickSrc = src;
    el.classList.add('click-selected');
    // 有効ドロップ先も光らせ、直接盤面クリックでも実行できるようにする
    const pending = engine?.state.pending;
    const dstSet = new Set();
    for (const opt of opts) {
      const info = optionDnD(pending, opt);
      for (const d of info?.dsts || []) {
        if (!d.endsWith(':zone:table')) dstSet.add(d);
      }
    }
    for (const dst of dstSet) {
      document.querySelector(`[data-drop="${dst}"]`)?.classList.add('click-drop-ok');
    }
    // コンテキスト行動メニューを構築（hpText / cheerCount 識別ミニタグ付き + 詳細ボタン）
    const menuOpts = opts.map((opt) => {
      if (opt.artMeta) return opt;
      const meta = [];
      if (opt.hpText) meta.push(`HP ${escapeText(opt.hpText)}`);
      if (opt.cheerCount > 0) meta.push(`エール${opt.cheerCount}`);
      return {
        ...opt,
        html: meta.length
          ? `<div class="chooser-opt-label">${escapeText(opt.label)}</div><div class="chooser-opt-meta">${meta.join(' ・ ')}</div>`
          : undefined,
      };
    });
    menuOpts.push({ separator: true });
    menuOpts.push({
      label: isMobileSheetMode() ? '🔍 カード詳細を見る' : 'ℹ カード詳細を見る（右クリックでも可）',
      className: 'chooser-inspect-item',
      run: () => showInspector(detail),
    });
    const rect = el.getBoundingClientRect();
    showChooser(
      event?.clientX || rect.right + 6,
      event?.clientY || rect.top,
      menuOpts,
      '',
      (id) => {
        clearClickSelection();
        engine?.apply(id);
      },
      {
        title: detail.title,
        sourceKey: src,
        onHover: (opt) => highlightActionOption(opt),
        onLeave: () => clearActionLinks(),
        onClose: () => clearClickSelection(),
      },
    );
  },
  // HP表示は装着カード等の修正込みの実効値を使う（基礎HPだと「0なのに生きてる」表示になる）
  effectiveHp: (holomem) => engine.effectiveHp(holomem),
  // 継続効果・装着・アウラ等によるアーツ補正（±N）。盤面でアーツが盛られているか可視化する
  artsBonus: (holomem, sideIdx) => engine.effects.artsBonus(holomem, sideIdx),
  // バトンタッチ必要エールの増減（実効コスト枚数 − 素のバトンコスト枚数）。継続効果で増えていれば可視化
  batonDelta: (holomem, sideIdx) => {
    const base = holomem.stack[0].batonTouch || [];
    const eff = engine._effectiveBatonCost(holomem, base, sideIdx) || [];
    return eff.length - base.length;
  },
  // 継続効果・状態バッジ（読み取り専用）
  statusBadges: (holomem, sideIdx, zone, index) => {
    const items = [];
    const s = engine?.state;
    const fxSys = engine?.effects;
    if (!s || !fxSys) return items;

    // ダメージ免疫
    const imm = fxSys.damageImmuneInfo?.(holomem, zone, 'arts', null);
    if (imm?.immune) {
      items.push({
        cls: 'status-pill st-immune',
        text: '✨無敵',
        title: `ダメージ免疫: ${imm.reason || '効果による免疫'}`,
      });
    }

    // 被ダメージ軽減 / 増加（アーツ優先、なければ特殊ダメ確認）
    let dmgDelta = fxSys.damageReceivedDelta?.(holomem, zone, 'arts', null) || 0;
    let dmgScope = 'アーツ';
    if (dmgDelta === 0) {
      dmgDelta = fxSys.damageReceivedDelta?.(holomem, zone, 'special', null) || 0;
      dmgScope = '特殊';
    }
    if (dmgDelta < 0) {
      items.push({
        cls: 'status-pill st-shield',
        text: `🛡${dmgDelta}`,
        title: `受ける${dmgScope}ダメージ ${dmgDelta}`,
      });
    } else if (dmgDelta > 0) {
      items.push({
        cls: 'status-pill st-vuln',
        text: `💥+${dmgDelta}`,
        title: `受ける${dmgScope}ダメージ +${dmgDelta}`,
      });
    }

    // 前衛移動禁止
    if (isFrontlineMoveBlocked(s, holomem, sideIdx)) {
      items.push({
        cls: 'status-pill st-lock',
        text: '🔒移動不可',
        title: '前衛からの移動（バトンタッチ・交代等）が禁止されています',
      });
    }

    // 次リセットでアクティブにならない
    const oshiStage = engine._oshiStage?.(sideIdx);
    if (holomem.skipNextReset || oshiStage?.blocksReset?.(holomem, engine, sideIdx)) {
      items.push({
        cls: 'status-pill st-sleep',
        text: '💤起きない',
        title: '次のリセットステップでアクティブになりません',
      });
    }

    // 能力無効
    if (fxSys.isAbilityNullified?.(holomem, sideIdx)) {
      items.push({
        cls: 'status-pill st-nullify',
        text: '🚫無効',
        title: 'このホロメンの能力は無効化されています',
      });
    }

    // 全色扱い
    if (fxSys.isTreatedAllColors?.(holomem)) {
      items.push({
        cls: 'status-pill st-allcolor',
        text: '🌈全色',
        title: 'すべての色を持つホロメンとして扱われます',
      });
    }

    // 起動型能力所持
    const abilityNames = [];
    for (const card of [holomem.stack[0], ...(holomem.attachments || [])]) {
      const abs = engine.registry?.get?.(card?.number)?.activatedAbilities;
      if (Array.isArray(abs)) {
        for (const ab of abs) abilityNames.push(ab.name || card.name);
      }
    }
    if (abilityNames.length > 0) {
      const ready = s.pending?.type === 'main' && s.pending.player === sideIdx
        && (s.pending.options || []).some((o) =>
          o.kind === 'activatedAbility' && o.pos?.zone === zone && o.pos?.index === index);
      items.push({
        cls: `status-pill st-activated${ready ? ' is-ready' : ''}`,
        text: '⚡起動',
        title: `起動型能力: ${abilityNames.join(' / ')}${ready ? '（現在発動可）' : ''}`,
      });
    }

    return items;
  },
  // 推しホロメンカード: スキル発動可能なら光らせ、クリックでその場から発動できる
  oshiCanAct: (sideIdx) => oshiSkillActions(sideIdx).length > 0,
  onOshi: (sideIdx, card, ev) => {
    const acts = oshiSkillActions(sideIdx);
    const detail = {
      title: `推しホロメン: ${card.name}`,
      sections: [{ label: '推しホロメン', cards: [card] }],
    };
    if (acts.length === 0) {
      showInspector(detail);
      return;
    }
    // 推しステージスキル（常在能力）はアクション選択ポップアップにも常時表示する
    const info = card.oshiStageText
      ? `<b>推しステージスキル</b><br>${escapeText(card.oshiStageText)}`
      : '';
    showChooser(ev.clientX, ev.clientY, [
      ...acts,
      { separator: true },
      {
        label: isMobileSheetMode() ? '🔍 カード詳細を見る' : 'ℹ カード詳細を見る',
        className: 'chooser-inspect-item',
        run: () => showInspector(detail),
      },
    ], info, (id) => engine?.apply(id), {
      title: detail.title,
      onHover: (opt) => highlightActionOption(opt),
      onLeave: () => clearActionLinks(),
      onClose: () => clearActionLinks(),
    });
  },
};

/**
 * ステップ境界の「間」(stepPause) を一定時間後に自動で進める。
 * タイマー発火時に pending が別物になっていたら何もしない（手動クリックとの競合防止）。
 * 速度は設定パネルで変更可能（手動 = 自動進行なし、▶次へ ボタンで送る）
 */
let pauseTimer = null;
const PAUSE_SPEEDS = { fast: 350, normal: 700, slow: 1300, manual: 0 };

function getSettings() {
  try {
    return {
      stepSpeed: 'normal',
      aiDifficulty: DEFAULT_AI_DIFFICULTY,
      ...JSON.parse(localStorage.getItem('bsv2_settings') || '{}'),
    };
  } catch {
    return { stepSpeed: 'normal', aiDifficulty: DEFAULT_AI_DIFFICULTY };
  }
}

function saveSettings(patch) {
  localStorage.setItem('bsv2_settings', JSON.stringify({ ...getSettings(), ...patch }));
}

function handleStepPause(s) {
  // 観戦再生・オンラインでは自動送りしない（再生ドライバ／責任者の手ログ駆動が送るため、ここで先に送ると競合）。
  if (isReplaying || online.isOnline) return;
  if (s.pending?.type !== 'stepPause') return;
  if (pauseTimer) return; // この pending 用に予約済み
  const ms = PAUSE_SPEEDS[getSettings().stepSpeed] ?? 700;
  if (ms === 0) return; // 手動モード
  const pendingRef = s.pending;
  pauseTimer = setTimeout(() => {
    pauseTimer = null;
    if (engine.state.pending === pendingRef) engine.apply('ok');
  }, ms);
}

// ============ 描画 ============

/** ターン権ステータスHUD（LIMITED / コラボ / バトン / 推しスキル / SPスキル） */
function renderTurnRightsHud(s) {
  const hud = document.getElementById('turn-rights-hud');
  if (!hud) return;
  hud.innerHTML = '';
  const order = [boardViewIdx, 1 - boardViewIdx];
  for (let oi = 0; oi < order.length; oi++) {
    const idx = order[oi];
    const p = s.players[idx];
    if (!p) continue;
    if (oi > 0) {
      const sep = document.createElement('span');
      sep.className = 'rights-sep';
      sep.textContent = '|';
      hud.appendChild(sep);
    }
    const group = document.createElement('div');
    group.className = `rights-group p${idx + 1}${s.turnPlayer === idx ? ' is-turn' : ''}`;
    group.dataset.playerIdx = String(idx);

    const tag = document.createElement('span');
    tag.className = 'rights-player';
    tag.textContent = `P${idx + 1}${oi === 0 ? '自' : '相'}`;
    tag.title = `${p.name}${s.turnPlayer === idx ? '（現在のターン）' : ''}`;
    group.appendChild(tag);

    if (s.firstPlayer != null) {
      const isFirst = s.firstPlayer === idx;
      const fpBadge = document.createElement('span');
      fpBadge.className = `rights-fp-badge ${isFirst ? 'is-first' : 'is-second'}`;
      fpBadge.innerHTML = `<span class="rights-label-full">${isFirst ? '【先攻】' : '【後攻】'}</span><span class="rights-label-short">${isFirst ? '先' : '後'}</span>`;
      fpBadge.title = `${p.name} は${isFirst ? '先攻' : '後攻'}です`;
      group.appendChild(fpBadge);
    }

    const limitedCapVal = engine._limitedCap ? engine._limitedCap(idx) : 1;
    const limitedUsed = p.limitedPlayedThisTurn || 0;
    const isSetupPreFirst = s.phase === 'setup' && s.firstPlayer == null;
    const isFirstTurnBlock = engine._isFirstTurnGoingFirst
      ? engine._isFirstTurnGoingFirst(idx)
      : (s.firstPlayer != null ? idx === s.firstPlayer && s.turn === 1 : (s.turn === 1 && idx === s.turnPlayer));
    const limitedFirstBlock = isFirstTurnBlock || (s.phase === 'setup' && s.firstPlayer != null && idx === s.firstPlayer);
    const isGoingSecondPreTurn = (s.phase === 'setup' || s.turn === 1) && s.firstPlayer != null && idx !== s.firstPlayer;
    const hasNormalOshi = (p.oshi?.oshiSkills || []).some((sk) => !sk.sp);
    const hasSpOshi = (p.oshi?.oshiSkills || []).some((sk) => sk.sp);
    const oshiCapVal = engine._oshiSkillCap ? engine._oshiSkillCap(idx) : 1;
    const oshiUsed = p.usedOshiSkillThisTurn || 0;

    const pills = [
      {
        key: 'limited',
        label: 'LIMITED',
        short: 'LIM',
        state: limitedUsed >= limitedCapVal ? 'used' : ((limitedFirstBlock || isSetupPreFirst) ? 'na' : 'ready'),
        title: isSetupPreFirst
          ? '先攻/後攻決定前（先攻1ターン目は原則LIMITED使用不可）'
          : limitedFirstBlock
            ? '先攻1ターン目は原則LIMITED使用不可（例外カード除く）'
            : isGoingSecondPreTurn
              ? `後攻1ターン目から使用可（残り ${Math.max(0, limitedCapVal - limitedUsed)}/${limitedCapVal}）`
              : `LIMITEDサポート: 残り ${Math.max(0, limitedCapVal - limitedUsed)}/${limitedCapVal}`,
      },
      {
        key: 'collab',
        label: 'コラボ',
        short: 'コ',
        state: p.usedCollabThisTurn ? 'used' : 'ready',
        title: p.usedCollabThisTurn ? 'このターン使用済み' : 'このターン未使用',
      },
      {
        key: 'baton',
        label: 'バトン',
        short: 'バ',
        state: p.usedBatonTouchThisTurn ? 'used' : 'ready',
        title: p.usedBatonTouchThisTurn ? 'このターン使用済み' : 'このターン未使用',
      },
      {
        key: 'oshi',
        label: '推し',
        short: '推',
        state: !hasNormalOshi ? 'na' : (oshiUsed >= oshiCapVal ? 'used' : 'ready'),
        title: !hasNormalOshi ? '通常の推しスキルなし' : `推しスキル: 残り ${Math.max(0, oshiCapVal - oshiUsed)}/${oshiCapVal}`,
      },
      {
        key: 'sp',
        label: 'SP',
        short: 'SP',
        state: !hasSpOshi ? 'na' : (p.usedSpOshiSkillThisGame ? 'used' : 'ready'),
        isSp: true,
        title: !hasSpOshi ? 'SP推しスキルなし' : (p.usedSpOshiSkillThisGame ? 'ゲーム中使用済み' : 'ゲーム中1回 未使用'),
      },
    ];

    for (const info of pills) {
      const pill = document.createElement('span');
      pill.className = `rights-pill ${info.state}${info.isSp ? ' is-sp' : ''}`;
      pill.dataset.right = info.key;
      pill.title = `${p.name} - ${info.title}`;
      const dot = document.createElement('span');
      dot.className = 'rights-dot';
      pill.appendChild(dot);
      const lblFull = document.createElement('span');
      lblFull.className = 'rights-label-full';
      lblFull.textContent = info.label;
      const lblShort = document.createElement('span');
      lblShort.className = 'rights-label-short';
      lblShort.textContent = info.short;
      pill.appendChild(lblFull);
      pill.appendChild(lblShort);
      if (info.state === 'used') {
        const mark = document.createElement('span');
        mark.className = 'rights-used-mark';
        mark.textContent = '済';
        pill.appendChild(mark);
      }
      group.appendChild(pill);
    }
    hud.appendChild(group);
  }
}

/** 操作可能カード（.can-drag）に「場出し / Bloom / サポート / コラボ / バトン / アーツ可」の枠色・角バッジを付ける */
function renderActionHighlights(s) {
  for (const tag of document.querySelectorAll('.act-tag')) tag.remove();
  for (const el of document.querySelectorAll('.act-place, .act-bloom, .act-support, .act-move, .act-art, .act-cheer, .act-penalty')) {
    el.classList.remove('act-place', 'act-bloom', 'act-support', 'act-move', 'act-art', 'act-cheer', 'act-penalty');
  }
  const pending = s?.pending;
  if (!pending || (pending.player != null && aiEnabled(pending.player))) return;
  if (online.isOnline && (online.isSpectator || online.responsibleIdx(s) !== online.myIdx)) return;

  const bySrc = new Map();
  const addKind = (src, cls, label, priority) => {
    const prev = bySrc.get(src);
    if (!prev || priority > prev.priority) {
      bySrc.set(src, { cls, label, priority, labels: new Set([label]) });
    } else if (prev) {
      prev.labels.add(label);
    }
  };

  for (const opt of pending.options || []) {
    const dndInfo = optionDnD(pending, opt);
    if (!dndInfo) continue;
    const src = dndInfo.src;
    if (pending.type === 'placementCenter' || pending.type === 'placementBack') {
      addKind(src, 'act-place', '場出', 30);
    } else if (pending.type === 'placementPenalty') {
      addKind(src, 'act-penalty', '戻す', 20);
    } else if (pending.type === 'chooseCenter') {
      addKind(src, 'act-move', '移動', 40);
    } else if (pending.type === 'attachCheer' || pending.type === 'attachLifeCheer') {
      addKind(src, 'act-cheer', 'エール', 40);
    } else if (pending.type === 'main') {
      if (opt.kind === 'place') addKind(src, 'act-place', '場出', 30);
      else if (opt.kind === 'bloom') addKind(src, 'act-bloom', 'Bloom', 50);
      else if (opt.kind === 'support' || opt.kind === 'supportAttach') addKind(src, 'act-support', 'サポ', 35);
      else if (opt.kind === 'collab') addKind(src, 'act-move', 'コラボ', 40);
      else if (opt.kind === 'baton') addKind(src, 'act-move', 'バトン', 38);
    } else if (pending.type === 'performance' && opt.kind === 'art') {
      addKind(src, 'act-art', 'アーツ', 60);
    }
  }

  for (const [src, info] of bySrc.entries()) {
    const el = document.querySelector(`[data-src="${src}"]`);
    if (!el || !el.classList.contains('can-drag')) continue;
    el.classList.add(info.cls);
    const tag = document.createElement('span');
    tag.className = `act-tag ${info.cls}`;
    tag.textContent = info.labels.has('コラボ') && info.labels.has('バトン') ? 'コラボ/バトン' : info.label;
    el.appendChild(tag);
  }
}

/** PC手札のアコーディオン配置（枚数に応じてカード間隔を自動調整し横スクロール無しで一覧化） */
function updateHandLayout() {
  const handEl = document.getElementById('hand');
  if (!handEl) return;
  if (isMobileLayout()) {
    handEl.style.removeProperty('--hand-overlap');
    handEl.classList.remove('is-accordion', 'is-overflow');
    handEl.classList.toggle('is-scrollable', handEl.scrollWidth > handEl.clientWidth + 2);
    return;
  }
  handEl.classList.remove('is-scrollable');
  const cards = handEl.querySelectorAll('.card');
  const n = cards.length;
  if (n <= 1) {
    handEl.style.setProperty('--hand-overlap', '0px');
    handEl.classList.remove('is-accordion', 'is-overflow');
    return;
  }
  const cardW = cards[0].offsetWidth || (window.innerHeight <= 860 ? 76 : 90);
  const availW = Math.max(260, Math.min(window.innerWidth - 320 - 36, window.innerWidth * 0.78));
  const naturalW = n * cardW + (n - 1) * 8;
  if (naturalW <= availW) {
    handEl.style.setProperty('--hand-overlap', '0px');
    handEl.classList.remove('is-accordion', 'is-overflow');
    return;
  }
  const rawStep = (availW - cardW) / (n - 1);
  const minStep = 34;
  if (rawStep >= minStep) {
    handEl.style.setProperty('--hand-overlap', `${(rawStep - cardW).toFixed(1)}px`);
    handEl.classList.add('is-accordion');
    handEl.classList.remove('is-overflow');
  } else {
    handEl.style.setProperty('--hand-overlap', `${minStep - cardW}px`);
    handEl.classList.add('is-accordion', 'is-overflow');
  }
}

function render() {
  if (!engine) return;
  const s = engine.state;

  // 手札表示対象を先に決める。
  //   オンライン対戦者: 常に自分の手札を下に、相手は裏向き。
  //   観戦者: 常にP1を下・P2を上に固定し、両方とも表向き（手番で入れ替わらず見やすい）。
  //   ソロ: 人間が1人ならその人、ホットシートは手番側。
  const humans = [0, 1].filter((i) => !aiEnabled(i));
  const handPlayer = (online.isOnline && online.isSpectator)
    ? 0
    : (online.isOnline && !online.isSpectator && online.myIdx != null)
      ? online.myIdx
      : (humans.length === 1 ? humans[0] : (s.pending && s.pending.player != null ? s.pending.player : s.turnPlayer));

  // 視点: オンライン対戦者は自分の盤面を手前(下)にする。
  //       ホットシート（両者人間・非オンライン・非リプレイ）は「視点固定」OFFなら handPlayer に同期。
  //       相手側盤面は常に実卓通り 180° 回転表示。
  const isHotseat = !online.isOnline && !isReplaying && humans.length === 2;
  boardViewIdx = (online.isOnline && !online.isSpectator && online.myIdx != null)
    ? online.myIdx
    : (isHotseat && !getSettings().hotseatFixView)
      ? handPlayer
      : 0;

  renderSide(document.getElementById('side-player'), s.players[boardViewIdx], boardViewIdx, hooks);
  renderSide(document.getElementById('side-opponent'), s.players[1 - boardViewIdx], 1 - boardViewIdx, hooks);
  clearClickSelection();
  fx.notifyTurnChange(s);
  fx.renderStepBar(s);
  renderTurnRightsHud(s);
  fx.enqueueStepToasts(s);
  fx.handleCardReveal(s);
  fx.handleAttack(s);
  fx.handleFxEvents(s);

  renderHand(document.getElementById('hand'), s.players[handPlayer].hand, handPlayer, hooks);
  renderOppHand(document.getElementById('opp-hand'), s.players[1 - handPlayer].hand, online.isSpectator);
  updateHandLayout();

  // 下の手札が誰のものかを明示（ホットシートの切替に気づける）＋【先攻】/【後攻】を常時表示（対局中いつでも確認できる）。
  const ownerTag = document.getElementById('hand-owner');
  const isHandFirst = s.firstPlayer != null && s.firstPlayer === handPlayer;
  const fpTag = s.firstPlayer != null
    ? `　<span class="fp-badge ${isHandFirst ? 'is-first' : 'is-second'}">${isHandFirst ? '【先攻】' : '【後攻】'}</span>`
    : '';
  ownerTag.innerHTML = `🖐 ${escapeText(s.players[handPlayer].name)} の手札（${s.players[handPlayer].hand.length}枚）${fpTag}`;
  ownerTag.className = handPlayer === 0 ? 'p1' : 'p2';

  dnd.wire();
  renderActionHighlights(s);
  renderStatus(s, handPlayer);
  renderMobileControls(s);
  renderPregameModal(s);
  renderActions(s);
  renderEvalOverlay(s);
  renderEffectChoiceModal(s);
  renderLog(s);
  renderResult(s);
  updateUndoButton(s);
  updateBoardScale();
  handleStepPause(s);
  handleAI(s);
}

/**
 * 効果の選択UI。種類ごとに最も直感的な方法で提示する:
 *  - chooseCard    → カード画像のグリッドモーダル（クリックで選択）
 *  - chooseHolomem → 盤面の対象ホロメンを金色に光らせ、直接クリックで選択
 *  - confirm など  → 中央のダイアログ（ボタン）
 */
const DICE_MODAL_DELAY_MS = 1500;
let diceDelayTimer = null;
let lastChoicePending = null; // 新しい選択になったらピーク状態を解除するための参照
let selectedChoiceId = null;  // カード選択モーダルの「選択中」状態（確定前）

function renderEffectChoiceModal(s) {
  const modal = document.getElementById('choice-modal');
  const bar = document.getElementById('choice-bar');
  // オンライン: 相手の決定（効果選択・カード選択・エール送り等）は自分の画面に出さない。
  // → 相手のデッキサーチ候補や手札の中身が見えたり、選べてしまう問題を防ぐ（観戦者は全部見える）。
  if (online.hideOpponentChoice(s)) { modal.classList.remove('active'); bar.classList.remove('active'); return; }
  let isEffect = s.pending?.type === 'effectChoice';
  // AIの選択は表示しない（デッキサーチ候補などの非公開情報が見えてしまうため）
  if (isEffect && aiEnabled(s.pending.player)) isEffect = false;

  // --- スポットライト状態の初期化 ---
  document.querySelector('.table')?.classList.remove('has-choice-spotlight');
  document.body.classList.remove('choice-bar-open');
  for (const pEl of document.querySelectorAll('.choice-pill')) pEl.remove();

  // --- エール送り（ライフめくり / エールステップ）も盤面クリックで送り先を選ぶ ---
  // 公開されたエールがどのホロメンに行くかを分かりやすくするため、送り先を金色に光らせる
  const isCheerSend = s.pending?.type === 'attachCheer' || s.pending?.type === 'attachLifeCheer';
  if (isCheerSend && !aiEnabled(s.pending.player)) {
    modal.classList.remove('active');
    document.querySelector('.table')?.classList.add('has-choice-spotlight');
    document.body.classList.add('choice-bar-open');
    for (const opt of s.pending.options) {
      if (!opt.pos) continue;
      const el = document.querySelector(`[data-drop="${s.pending.player}:mem:${opt.pos.zone}:${opt.pos.index}"]`);
      if (el) {
        el.classList.add('choice-target');
        if (!isReplaying) el.dataset.choiceId = opt.id;
        const pill = document.createElement('span');
        pill.className = 'choice-pill';
        pill.textContent = isReplaying ? '▼ 候補' : '▼ 選択';
        el.appendChild(pill);
      }
    }
    bar.innerHTML = '';
    if (s.pending.cheer?.imageUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'choice-bar-thumb';
      thumb.src = s.pending.cheer.imageUrl;
      thumb.alt = s.pending.cheer.name || 'エール';
      bar.appendChild(thumb);
    }
    const label = document.createElement('span');
    const cheerName = s.pending.cheer?.name || 'エール';
    const src = s.pending.type === 'attachLifeCheer' ? 'ライフの ' : '';
    label.textContent = isReplaying ? `${src}${cheerName} の送り先候補` : `${src}${cheerName} を送るホロメンを選択`;
    bar.appendChild(label);
    bar.classList.add('active');
    return;
  }

  // サイコロ表示中は次の選択モーダルを出さない（サイコロが隠れて見えなくなるため）
  const sinceDice = Date.now() - fx.diceShownAt;
  if (isEffect && sinceDice < DICE_MODAL_DELAY_MS) {
    modal.classList.remove('active');
    bar.classList.remove('active');
    clearTimeout(diceDelayTimer);
    diceDelayTimer = setTimeout(() => {
      diceDelayTimer = null;
      if (engine) render();
    }, DICE_MODAL_DELAY_MS - sinceDice + 30);
    return;
  }

  const kind = isEffect ? s.pending.request?.kind : null;

  // --- 盤面クリック選択（chooseHolomem） ---
  if (kind === 'chooseHolomem') {
    modal.classList.remove('active');
    document.querySelector('.table')?.classList.add('has-choice-spotlight');
    document.body.classList.add('choice-bar-open');
    const skipOptions = [];
    for (const opt of s.pending.options) {
      if (!opt.pos) {
        skipOptions.push(opt);
        continue;
      }
      const sideIdx = opt.side === 'opp' ? 1 - s.pending.player : s.pending.player;
      const el = document.querySelector(`[data-drop="${sideIdx}:mem:${opt.pos.zone}:${opt.pos.index}"]`);
      if (el) {
        el.classList.add('choice-target');
        if (!isReplaying) el.dataset.choiceId = opt.id;
        const pill = document.createElement('span');
        pill.className = 'choice-pill';
        pill.textContent = isReplaying ? '▼ 候補' : '▼ 選択';
        el.appendChild(pill);
      }
    }
    bar.innerHTML = '';
    const srcMeta = s.pending.request?.sourceMeta;
    const srcCard = srcMeta?.cardNumber ? lib?.getByNumber(srcMeta.cardNumber) : null;
    if (srcCard?.imageUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'choice-bar-thumb';
      thumb.src = srcCard.imageUrl;
      thumb.alt = srcMeta.cardName || srcCard.name || '';
      bar.appendChild(thumb);
    }
    const label = document.createElement('span');
    label.textContent = `${s.pending.request.title || 'ホロメンを選択'}`;
    bar.appendChild(label);
    for (const opt of skipOptions) {
      const btn = document.createElement('button');
      btn.textContent = opt.label;
      btn.disabled = isReplaying;
      btn.addEventListener('click', () => engine.apply(opt.id));
      bar.appendChild(btn);
    }
    bar.classList.add('active');
    return;
  }
  bar.classList.remove('active');

  // --- モーダル（chooseCard / chooseCards / confirm / chooseMode 等） ---
  if (!isEffect) {
    modal.classList.remove('active');
    return;
  }
  modal.classList.add('active');
  // 新しい選択が来たらピーク（盤面確認）と選択状態を解除する
  if (lastChoicePending !== s.pending) {
    lastChoicePending = s.pending;
    selectedChoiceId = null;
    modal.classList.remove('peek');
    document.getElementById('choice-restore').classList.remove('show');
  }

  // 発生源カードヘッダー（全効果モーダル共通）
  const sourceBox = document.getElementById('choice-source');
  const sourceMeta = s.pending.request?.sourceMeta;
  if (sourceBox) {
    if (sourceMeta && (sourceMeta.cardNumber || sourceMeta.cardName || sourceMeta.category)) {
      const ownerIdx = sourceMeta.ownerIdx ?? s.pending.player;
      const srcCard = sourceMeta.cardNumber ? lib?.getByNumber(sourceMeta.cardNumber) : null;
      const catLabel = CATEGORY_BADGE_LABELS[sourceMeta.category] || sourceMeta.category || '効果';
      const ownerName = s.players[ownerIdx]?.name || `プレイヤー${ownerIdx + 1}`;
      sourceBox.className = `choice-source-bar p${ownerIdx + 1}`;
      sourceBox.innerHTML = '';
      if (srcCard?.imageUrl) {
        const img = document.createElement('img');
        img.src = srcCard.imageUrl;
        img.alt = sourceMeta.cardName || srcCard.name || '';
        img.dataset.preview = srcCard.imageUrl;
        img.dataset.previewName = srcCard.name || sourceMeta.cardName || '';
        img.dataset.previewSummary = cardPreviewSummary(srcCard);
        img.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          showInspector({ title: srcCard.name, sections: [{ label: '発生源カード', cards: [srcCard] }] });
        });
        sourceBox.appendChild(img);
      }
      const metaCol = document.createElement('div');
      metaCol.className = 'choice-source-info';
      const topRow = document.createElement('div');
      topRow.className = 'choice-source-badges';
      const pBadge = document.createElement('span');
      pBadge.className = 'source-owner-badge';
      pBadge.textContent = `P${ownerIdx + 1} ${ownerName}`;
      const cBadge = document.createElement('span');
      cBadge.className = `source-cat-badge cat-${sourceMeta.category || 'trigger'}`;
      cBadge.textContent = catLabel;
      topRow.appendChild(pBadge);
      topRow.appendChild(cBadge);
      metaCol.appendChild(topRow);
      const nameRow = document.createElement('div');
      nameRow.className = 'choice-source-name';
      const cname = sourceMeta.cardName || srcCard?.name || '';
      nameRow.textContent = (sourceMeta.skillName && sourceMeta.skillName !== cname)
        ? `${cname} ─ ${sourceMeta.skillName}`
        : cname;
      metaCol.appendChild(nameRow);
      sourceBox.appendChild(metaCol);
      sourceBox.hidden = false;
    } else {
      sourceBox.hidden = true;
      sourceBox.innerHTML = '';
    }
  }

  // 複数選択（chooseCards）: トグルで複数選んで確定。選択状態はエンジン側 pending.multiSelect が保持。
  const ms = s.pending.multiSelect || null;
  const grid = document.getElementById('choice-grid');
  const prevGridScrollTop = lastChoicePending === s.pending ? grid.scrollTop : 0;
  const rangeLabel = ms
    ? (ms.allowEmpty && ms.min > 0
      ? `0 または ${ms.min === ms.max ? ms.max : `${ms.min}〜${ms.max}`}`
      : (ms.min === ms.max ? `${ms.max}` : `${ms.min}〜${ms.max}`))
    : '';
  const countHint = ms ? `（${ms.selected.length}/${rangeLabel}枚選択）` : '';
  document.getElementById('choice-title').textContent =
    `${s.players[s.pending.player].name}: ${s.pending.request.title || '選択してください'}${countHint}`;
  grid.innerHTML = '';
  grid.classList.remove('is-option-list');
  const footer = document.getElementById('choice-footer');
  footer.innerHTML = '';
  footer.classList.remove('is-confirm');
  const contentBox = document.getElementById('choice-content');

  // 確定ボタン。単一選択: カードを選んでから確定。複数選択: 枚数/重複/カスタム条件を満たしたら確定可。
  const confirmBtn = document.createElement('button');
  confirmBtn.id = 'choice-confirm';
  const msById = ms ? new Map(s.pending.options.map((o) => [o.id, o.value])) : null;
  const msUsedKeys = (ms && ms.distinctBy)
    ? new Set(ms.selected.map((sid) => distinctKeyOf(msById.get(sid), ms.distinctBy)).filter((k) => k !== null && k !== undefined))
    : null;
  if (ms) {
    const okCount = isMultiSelectionValid(ms, s.pending.options);
    confirmBtn.textContent = ms.allowEmpty && ms.selected.length === 0
      ? `✔ 確定（選ばない）`
      : `✔ 確定 (${ms.selected.length})`;
    confirmBtn.disabled = isReplaying || !okCount;
    confirmBtn.addEventListener('click', () => engine.apply('confirm'));
  } else {
    confirmBtn.textContent = '✔ 確定';
    confirmBtn.disabled = isReplaying || selectedChoiceId == null;
    confirmBtn.addEventListener('click', () => {
      if (selectedChoiceId != null) engine.apply(selectedChoiceId);
    });
  }

  const hasCards = s.pending.options.some((o) => o.card);
  const displayCards = s.pending.request.displayCards || [];
  const isDeckSearch = !!s.pending.request.deckSearch;
  const isRichOptionList = !hasCards && s.pending.options.some((o) => o.cardNumber || o.categoryLabel);
  const isConfirmModal = !ms && !hasCards && !isRichOptionList && (
    kind === 'confirm' || (
      s.pending.options.length === 2 &&
      s.pending.options.every((o) => o.id === 'yes' || o.id === 'no')
    )
  );
  contentBox?.classList.toggle('is-confirm', isConfirmModal);
  footer.classList.toggle('is-confirm', isConfirmModal);

  const wireCardPreviewAndInspect = (el, card, sectionLabel) => {
    const detail = () => ({ title: card.name, sections: [{ label: sectionLabel, cards: [card] }] });
    el.dataset.preview = card.imageUrl || '';
    el.dataset.previewName = card.name || '';
    el.dataset.previewSummary = cardPreviewSummary(card);
    registerInspectTarget(el, detail);
    el.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (wasRecentLongPress()) return;
      showInspector(detail());
    });
    const imgWrap = el.querySelector('.choice-card-img-wrap');
    if (imgWrap && !imgWrap.querySelector('.inspect-btn')) {
      const ib = document.createElement('button');
      ib.type = 'button';
      ib.className = 'inspect-btn choice-inspect-btn';
      ib.textContent = 'i';
      ib.title = 'カード詳細';
      ib.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      ib.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        showInspector(detail());
      });
      imgWrap.appendChild(ib);
    }
  };

  if (isRichOptionList) {
    // 同時誘発の解決順選択など: サムネイル・種別バッジ付きボタンリスト
    grid.classList.add('is-option-list');
    s.pending.options.forEach((opt, idx) => {
      const cardObj = opt.cardNumber ? lib?.getByNumber(opt.cardNumber) : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-order-option';
      btn.disabled = isReplaying;
      if (cardObj) wireCardPreviewAndInspect(btn, cardObj, '誘発能力の発生源');
      const numEl = document.createElement('span');
      numEl.className = 'order-idx';
      numEl.textContent = String(idx + 1);
      btn.appendChild(numEl);
      if (cardObj?.imageUrl) {
        const img = document.createElement('img');
        img.src = cardObj.imageUrl;
        img.alt = opt.cardName || cardObj.name || '';
        btn.appendChild(img);
      }
      const txtWrap = document.createElement('div');
      txtWrap.className = 'order-text';
      if (opt.categoryLabel) {
        const badge = document.createElement('span');
        badge.className = 'order-cat';
        badge.textContent = opt.categoryLabel;
        txtWrap.appendChild(badge);
      }
      const lbl = document.createElement('div');
      lbl.className = 'order-label';
      lbl.textContent = opt.label;
      txtWrap.appendChild(lbl);
      btn.appendChild(txtWrap);
      btn.addEventListener('click', () => engine.apply(opt.id));
      grid.appendChild(btn);
    });
  } else {
    // --- 上段: 選択可能なカード枠（カード以外の選択肢はフッターのボタンへ） ---
    for (const opt of s.pending.options) {
      if (opt.confirm || (ms && opt.id === 'skip')) continue; // 複数選択の確定・スキップは専用ボタンで出す
      if (opt.card) {
        const orderIdx = ms ? ms.selected.indexOf(opt.id) : -1;
        const selected = ms ? orderIdx >= 0 : (selectedChoiceId === opt.id);
        const candKey = (msUsedKeys && !selected) ? distinctKeyOf(opt.value, ms.distinctBy) : null;
        const distinctBlocked = !!(msUsedKeys && !selected && candKey !== null && candKey !== undefined && msUsedKeys.has(candKey));
        const maxBlocked = !!(ms && !selected && ms.selected.length >= ms.max);
        const c = document.createElement('div');
        c.className = (isReplaying ? 'archive-grid-card display-only' : 'archive-grid-card selectable')
          + (selected ? ' selected' : '')
          + (distinctBlocked ? ' is-distinct-blocked' : '')
          + (maxBlocked ? ' is-max-blocked' : '');
        const orderNums = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];
        const orderBadge = (ms && selected)
          ? `<span class="choice-select-order">${orderNums[orderIdx] || String(orderIdx + 1)}</span>`
          : '';
        c.innerHTML = `<div class="choice-card-img-wrap"><img src="${opt.card.imageUrl || ''}" alt="${escapeText(opt.card.name)}" loading="lazy">${orderBadge}</div>${buildCardMiniBadgesHtml(opt.card)}<div class="archive-card-name">${escapeText(opt.card.name)}</div>`;
        if (distinctBlocked) c.title = '同じ条件のカードは選択できません';
        wireCardPreviewAndInspect(c, opt.card, '選択候補');
        if (!isReplaying) {
          c.addEventListener('click', () => {
            if (ms) {
              if (distinctBlocked || maxBlocked) return;
              engine.apply(opt.id); // トグル（エンジンが選択状態を保持→再描画）
            } else {
              selectedChoiceId = opt.id;
              for (const el of grid.querySelectorAll('.selected')) el.classList.remove('selected');
              c.classList.add('selected');
              confirmBtn.disabled = false;
            }
          });
          if (!ms) {
            c.addEventListener('dblclick', (ev) => {
              ev.preventDefault();
              hidePreview();
              engine.apply(opt.id);
            });
          }
        }
        grid.appendChild(c);
      } else {
        const btn = document.createElement('button');
        btn.textContent = opt.label;
        btn.disabled = isReplaying;
        if (isConfirmModal) {
          const isYes = opt.id === 'yes' || /^(発動する|はい|使う|行う|する|OK)/.test(opt.label || '');
          const isNo = opt.id === 'no' || /^(発動しない|いいえ|使わない|やめる|しない|スキップ)/.test(opt.label || '');
          if (isYes) btn.classList.add('choice-btn-primary');
          else if (isNo) btn.classList.add('choice-btn-secondary');
        }
        btn.addEventListener('click', () => engine.apply(opt.id));
        footer.appendChild(btn);
      }
    }
  }
  if (!isReplaying && ms && ms.selected.length > 0) {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'choice-btn-secondary';
    clearBtn.textContent = '↺ 選択解除';
    clearBtn.addEventListener('click', () => {
      const toRemove = [...ms.selected];
      for (const id of toRemove) engine.apply(id);
    });
    footer.appendChild(clearBtn);
  }
  if (ms || hasCards) footer.appendChild(confirmBtn);
  if (prevGridScrollTop > 0) grid.scrollTop = prevGridScrollTop;
  // デッキサーチで選べる対象が無い場合の注記（デッキ確認のみ）
  if (isDeckSearch && !hasCards) {
    const note = document.createElement('div');
    note.style.cssText = 'grid-column:1/-1;color:#889;padding:6px 0;';
    note.textContent = '選択できる対象はありません（デッキを確認できます）';
    grid.appendChild(note);
  }

  // --- 下段: 確認用（選択不可）カード枠。デッキサーチはデッキ全体、その他は「対象外」公開カード ---
  if (displayCards.length) {
    const divider = document.createElement('div');
    divider.className = 'choice-divider';
    divider.style.cssText = 'grid-column:1/-1;margin:10px 0 4px;padding-top:8px;border-top:1px dashed #556;color:#aab;font-size:0.85em;text-align:center;';
    divider.textContent = isDeckSearch
      ? '― デッキ内（確認用・選択不可 / 確認後シャッフルされます）―'
      : '― 対象外（確認用）―';
    grid.appendChild(divider);
    for (const card of displayCards) {
      const c = document.createElement('div');
      c.className = 'archive-grid-card display-only';
      c.innerHTML = `<div class="choice-card-img-wrap"><img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy"></div>${buildCardMiniBadgesHtml(card)}<div class="archive-card-name">${escapeText(card.name)}</div>`;
      wireCardPreviewAndInspect(c, card, 'デッキ内確認');
      grid.appendChild(c);
    }
  }
}

function renderStatus(s, handPlayer) {
  const status = document.getElementById('status');
  const stepName = s.step ? STEP_NAMES[s.step] : 'セットアップ';
  const pendingName = s.pending && s.pending.player != null ? s.players[s.pending.player].name : '';
  const turnFp = s.firstPlayer != null
    ? (s.firstPlayer === s.turnPlayer ? ' <span class="fp-badge is-first">【先攻】</span>' : ' <span class="fp-badge is-second">【後攻】</span>')
    : '';
  status.innerHTML = `
    <div class="turn-banner">ターン${s.turn || '-'} ・ ${stepName}</div>
    <div>ターンプレイヤー: ${escapeText(s.players[s.turnPlayer]?.name || '-')}${turnFp}</div>
    <div>${pendingName ? `🎯 ${escapeText(pendingName)} の操作` : ''}</div>
    <div style="color:#889">手札表示: ${escapeText(s.players[handPlayer].name)}</div>
  `;
}

/**
 * スマホ用「最も使う進行操作」を1つ抽出する。
 *  - stepPause（ステップ境界の「間」）→ 'ok' で次へ
 *  - メイン/パフォーマンス等の pass（ステップ/ターン終了）
 *  - 配置完了などの done
 * AIが操作中の選択には介入しない（stepPause は誰のものでもないので対象外）。
 */
function primaryAdvanceOption(s) {
  if (!s.pending) return null;
  // 縦画面は元の分かりやすい「▶ 次ステップ」、横画面コンパクトバーは幅に収まる「▶ 次へ」
  const LABEL = isLandscapeMobileLayout() ? '▶ 次へ' : '▶ 次ステップ';
  if (s.pending.type === 'stepPause') return { id: 'ok', label: LABEL };
  if (s.pending.player != null && aiEnabled(s.pending.player)) return null;
  const opts = s.pending.options || [];
  const pass = opts.find((o) => o.kind === 'pass');
  if (pass) return { id: pass.id, label: LABEL };
  const done = opts.find((o) => o.id === 'done');
  if (done) return { id: done.id, label: LABEL };
  return null;
}

/** スマホ用コントロール（盤外の概要ステータス・▶次へ・📋アクション有無）を更新 */
function renderMobileControls(s) {
  const ms = document.getElementById('mobile-status');
  if (ms) {
    const stepName = s.step ? STEP_NAMES[s.step] : 'セットアップ';
    const shortStep = stepName.replace(/ステップ$/, '');
    const turnTag = s.turnPlayer != null ? `P${s.turnPlayer + 1}` : '-';
    const pendingTag = s.pending && s.pending.player != null ? `🎯P${s.pending.player + 1}` : '';
    const fpClass = s.firstPlayer != null ? (s.firstPlayer === s.turnPlayer ? 'is-first' : 'is-second') : '';
    const fpTxt = s.firstPlayer != null ? (s.firstPlayer === s.turnPlayer ? '先' : '後') : '';
    ms.innerHTML =
      `<span class="ms-turn">T${s.turn || '-'}・${escapeText(shortStep)}</span>`
      + `<span class="ms-player">${escapeText(turnTag)}${fpTxt ? `<span class="ms-fp ${fpClass}">${fpTxt}</span>` : ''}</span>`
      + (pendingTag ? `<span class="ms-pending">${escapeText(pendingTag)}</span>` : '');
  }

  const advBtn = document.getElementById('mobile-advance');
  if (advBtn) {
    const adv = isReplaying ? null : primaryAdvanceOption(s);
    advBtn.hidden = !adv;
    if (adv) { advBtn.textContent = adv.label; advBtn.dataset.applyId = adv.id; }
    else { advBtn.dataset.applyId = ''; }
  }

  const toggle = document.getElementById('panel-toggle-button');
  if (toggle) {
    const hasActions = !!(!isReplaying && s.pending
      && s.pending.type !== 'stepPause' && s.pending.type !== 'effectChoice'
      && s.pending.type !== 'chooseFirstPlayer' && s.pending.type !== 'redraw'
      && (s.pending.player == null || !aiEnabled(s.pending.player))
      && (s.pending.options || []).length > 0);
    toggle.classList.toggle('has-actions', hasActions);
  }
}

/**
 * 対戦開始前の専用モーダル（先攻後攻の決定 / 最初の手札の引き直し）。PC・スマホ共通。
 * これらは盤面操作ではなく「対戦が始まる前の初期設定」なので、右パネルではなく
 * 中央モーダルで提示する。AIプレイヤーの手番は自動処理に任せ、モーダルは出さない。
 */
function renderPregameModal(s) {
  const modal = document.getElementById('pregame-modal');
  const pending = s.pending;
  const isChooseFirst = !!pending && pending.type === 'chooseFirstPlayer';
  const isPregame = !!pending && (isChooseFirst || pending.type === 'redraw');
  if (!isPregame) { modal.classList.remove('active'); return; }
  // AIプレイヤーの手番（先攻後攻選択／引き直し）は handleAI に任せ、モーダルは出さない
  if (pending.player != null && aiEnabled(pending.player)) { modal.classList.remove('active'); return; }
  // オンライン: 自分の引き直しでない場合はモーダルを出さず待機する。先攻後攻選択中は待機メッセージを表示。
  if (online.isOnline && !isChooseFirst && (online.isSpectator || pending.player !== online.myIdx)) {
    modal.classList.remove('active');
    return;
  }

  const title = document.getElementById('pregame-title');
  const body = document.getElementById('pregame-body');
  const actions = document.getElementById('pregame-actions');
  body.innerHTML = '';
  actions.innerHTML = '';

  const content = document.getElementById('pregame-content');
  content?.classList.toggle('is-mulligan', pending.type === 'redraw');

  if (isChooseFirst) {
    const chooser = pending.player;
    const chooserName = chooser != null ? (s.players[chooser]?.name || `プレイヤー${chooser + 1}`) : '';
    const otherName = chooser != null ? (s.players[1 - chooser]?.name || `プレイヤー${2 - chooser}`) : '';
    const self = selfPlayerIdx();
    const isSelf = chooser != null && self === chooser;
    if (online.isOnline && (online.isSpectator || chooser !== online.myIdx)) {
      title.textContent = online.isSpectator ? '🎲 先攻・後攻の選択中' : '🎲 先攻・後攻の選択（待機中）';
      const waitMsg = online.isSpectator
        ? `抽選の結果、${escapeText(chooserName)} が選択権を獲得しました。先攻・後攻の選択を待っています…`
        : '🎲 相手が先攻・後攻を選択しています…（待機中）';
      body.innerHTML = `<div class="pregame-note pregame-waiting">${waitMsg}</div>`;
      modal.classList.add('active');
      return;
    }
    if (isReplaying) {
      title.textContent = '🎲 先攻・後攻の選択';
      body.textContent = `抽選の結果、${chooserName} が選択権を獲得しました。`;
    } else if (online.isOnline) {
      title.textContent = '🎲 抽選に勝ちました！先攻・後攻を選んでください';
      body.innerHTML = '<div class="pregame-note">あなたが先攻・後攻の選択権を獲得しました。どちらで始めるか選んでください。</div>';
    } else if (isSelf) {
      title.textContent = '🎲 抽選の結果、あなたが先攻・後攻を選べます！';
      body.innerHTML = `<div class="pregame-note">あなたが選択権を獲得しました（${escapeText(chooserName)}）。どちらで始めるか選んでください。</div>`;
    } else {
      title.textContent = `🎲 抽選の結果、${chooserName} が先攻・後攻を選べます！`;
      body.innerHTML = `<div class="pregame-note">${escapeText(chooserName)} が選択権を獲得しました。どちらで始めるか選んでください。<br><span class="pregame-subnote">※【先攻】を選ぶと ${escapeText(chooserName)} 先攻、【後攻】を選ぶと ${escapeText(otherName)} 先攻で開始します</span></div>`;
    }
    for (const opt of isReplaying ? [] : pending.options) {
      const btn = document.createElement('button');
      const isFirstChoice = opt.role === 'first' || (chooser != null && opt.value === chooser);
      btn.className = 'pregame-btn' + (isFirstChoice ? ' primary' : '');
      btn.textContent = isFirstChoice ? '⚡ 先攻を選ぶ' : '🛡️ 後攻を選ぶ';
      btn.dataset.choiceId = opt.id;
      btn.dataset.choiceRole = isFirstChoice ? 'first' : 'second';
      btn.addEventListener('click', () => engine.apply(opt.id));
      actions.appendChild(btn);
    }
  } else { // redraw
    const p = s.players[pending.player];
    const hintTxt = isMobileSheetMode()
      ? '※ カードをタップ／長押しで詳細確認'
      : '※ カードにカーソルを合わせると拡大プレビュー、右クリックで詳細確認';
    title.textContent = `🃏 ${p.name}：最初の手札（${p.hand.length}枚）`;
    const redrawPrompt = isReplaying ? '' : 'この手札で対戦を始めますか？「引き直す」を選ぶと、手札を全てデッキに戻してシャッフルし、引き直します（このターンに1回だけ）。<br>';
    body.innerHTML = `<div class="pregame-note">${redrawPrompt}<span class="pregame-subnote">${hintTxt}</span></div>`;
    const hand = document.createElement('div');
    hand.className = 'pregame-hand';
    for (const c of p.hand) {
      const detail = () => ({ title: c.name, sections: [{ label: '最初の手札', cards: [c] }] });
      const wrap = document.createElement('div');
      wrap.className = 'pregame-card';
      wrap.dataset.preview = c.imageUrl || '';
      wrap.dataset.previewName = c.name || '';
      wrap.dataset.previewSummary = cardPreviewSummary(c);
      wrap.innerHTML = `<div class="pregame-card-img-wrap"><img src="${c.imageUrl || ''}" alt="${escapeText(c.name)}" loading="lazy"><button type="button" class="inspect-btn pregame-inspect-btn" title="カード詳細">i</button></div>${buildCardMiniBadgesHtml(c)}`;
      const ib = wrap.querySelector('.pregame-inspect-btn');
      ib?.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      ib?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        showInspector(detail());
      });
      registerInspectTarget(wrap, detail);
      wrap.addEventListener('click', (ev) => {
        if (wasRecentLongPress()) return;
        if (isMobileSheetMode()) {
          ev.stopPropagation();
          showInspector(detail());
        }
      });
      wrap.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (wasRecentLongPress()) return;
        showInspector(detail());
      });
      hand.appendChild(wrap);
    }
    body.appendChild(hand);
    for (const opt of isReplaying ? [] : pending.options) {
      const btn = document.createElement('button');
      btn.className = 'pregame-btn' + (opt.id === 'no' ? ' primary' : '');
      btn.textContent = opt.label;
      btn.addEventListener('click', () => engine.apply(opt.id));
      actions.appendChild(btn);
    }
  }
  modal.classList.add('active');
}

// ============ 評価値オーバーレイ（CPUと同じ score.js の数値をカード上に表示） ============

// オンライン対戦中は常にOFF: 評価値はAIの脅威見積り（相手手札のエール付与サポート等【全情報許可】）を
// 織り込むため、対人戦で表示すると間接的な情報漏えいになる（設定持ち越し・?showeval=1 でも無効化）。
function showEvalOn() { return !online.isOnline && getSettings().showEval === true; }

function clearEvalBadges() {
  for (const b of document.querySelectorAll('.eval-badge')) b.remove();
}

/** 選択肢 opt に対応する「評価値を出す要素」のセレクタ（カード/盤上ホロメン） */
function evalElementSelector(pending, opt) {
  const a = pending.player;
  switch (pending.type) {
    case 'main':
      if (opt.kind === 'bloom' || opt.kind === 'place' || opt.kind === 'support' || opt.kind === 'supportAttach') {
        return opt.handIndex != null ? `[data-src="${a}:hand:${opt.handIndex}"]` : null;
      }
      if (opt.kind === 'collab' || opt.kind === 'baton') return `[data-src="${a}:back:${opt.backIndex}"]`;
      return null; // oshiSkill / pass はボタン側に表示
    case 'performance':
      return opt.kind === 'art' ? `[data-src="${a}:${opt.zone}:0"]` : null;
    case 'attachCheer':
    case 'attachLifeCheer':
      return opt.pos ? `[data-drop="${a}:mem:${opt.pos.zone}:${opt.pos.index}"]` : null;
    case 'placementCenter':
    case 'placementBack':
    case 'placementPenalty':
      return opt.handIndex != null ? `[data-src="${a}:hand:${opt.handIndex}"]` : null;
    case 'chooseCenter':
      return opt.backIndex != null ? `[data-src="${a}:back:${opt.backIndex}"]` : null;
    case 'effectChoice':
      if (pending.request?.kind === 'chooseHolomem' && opt.value?.pos) {
        const side = opt.side === 'opp' ? (1 - a) : a;
        return `[data-drop="${side}:mem:${opt.value.pos.zone}:${opt.value.pos.index}"]`;
      }
      return null;
    default:
      return null;
  }
}

function renderEvalOverlay(s) {
  clearEvalBadges();
  if (!showEvalOn()) return;
  const pending = s.pending;
  if (!pending || pending.player == null || pending.type === 'stepPause') return;
  if (aiEnabled(pending.player)) return; // AIの手番では出さない（相手の手を覗かない）
  const scores = scoreOptions(engine, pending.player, pending);
  const bestId = bestOptionId(engine, pending.player, pending);
  // 同じ要素に複数選択肢（アーツ複数等）が対応する場合は最大スコアを表示
  const byEl = new Map();
  for (const opt of pending.options) {
    const sel = evalElementSelector(pending, opt);
    if (!sel) continue;
    const el = document.querySelector(sel);
    if (!el) continue;
    const sc = scores[opt.id];
    if (sc == null || sc === -Infinity) continue;
    const cur = byEl.get(el);
    if (!cur || sc > cur.score) byEl.set(el, { score: sc, best: opt.id === bestId });
  }
  for (const [el, info] of byEl) {
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const r = Math.round(info.score);
    const badge = document.createElement('div');
    badge.className = 'eval-badge ' + (info.best ? 'best' : r > 0 ? 'pos' : r < 0 ? 'neg' : '');
    badge.textContent = r > 0 ? `+${r}` : `${r}`;
    el.appendChild(badge);
  }
}

function pendingHint(pending) {
  const map = {
    redraw: '手札を引き直すか選んでください',
    placementCenter: '手札のDebutホロメンをセンターへドラッグ',
    placementPenalty: '手札のカードをデッキへドラッグ（引き直しペナルティ）',
    placementBack: '手札のDebut/Spotをバックへドラッグ（任意）→「配置を終える」',
    chooseCenter: 'バックのホロメンをセンターへドラッグ',
    attachCheer: '公開中のエールをホロメンへドラッグ',
    attachLifeCheer: '公開中のライフエールをホロメンへドラッグ',
    main: '手札やバックのカードをドラッグして行動（光っているカードが操作可能）',
    performance: '自分のセンター/コラボを相手のホロメンへドラッグして攻撃',
    stepPause: '進行中…（クリックで早送り）',
  };
  if (pending.type === 'effectChoice') return pending.request?.title || 'カード効果の選択';
  return map[pending.type] || '';
}

function renderActions(s) {
  const box = document.getElementById('actions');
  box.innerHTML = '';
  if (isReplaying || !s.pending) return;
  // オンライン: 自分の決定でない局面では操作を出さず待機表示（観戦者は常に操作不可）。
  // ※安全のためエンジンのapplyも非責任者のクリックを無視するが、UI上も明示する。
  if (online.isOnline && (online.isSpectator || online.responsibleIdx(s) !== online.myIdx)) {
    const w = document.createElement('div');
    w.className = 'actions-title';
    w.textContent = online.isSpectator
      ? '👀 観戦中（両者の手札が見えます）'
      : (s.pending.type === 'chooseFirstPlayer'
        ? '🎲 相手が先攻・後攻を選択しています…（待機中）'
        : '⏳ 相手の番です（待機中）');
    box.appendChild(w);
    return;
  }
  // 先攻後攻の決定・引き直しは専用モーダル(renderPregameModal)で扱うため右パネルには出さない
  if (s.pending.type === 'chooseFirstPlayer' || s.pending.type === 'redraw') return;

  const hint = document.createElement('div');
  hint.className = 'actions-title';
  hint.textContent = pendingHint(s.pending);
  box.appendChild(hint);

  // 効果の選択はモーダル/盤面クリックで行うため、ここではボタンを出さない
  if (s.pending.type === 'effectChoice') {
    return;
  }

  // 評価値（CPUと同じ score.js）。設定ON かつ 人間の手番のときボタンにも数値を付ける
  const evalScores = (showEvalOn() && s.pending.player != null && !aiEnabled(s.pending.player))
    ? scoreOptions(engine, s.pending.player, s.pending) : null;
  const appendEval = (btn, opt) => {
    if (!evalScores || evalScores[opt.id] == null || evalScores[opt.id] === -Infinity) return;
    const r = Math.round(evalScores[opt.id]);
    const span = document.createElement('span');
    span.className = 'action-eval';
    span.textContent = r > 0 ? `+${r}` : `${r}`;
    btn.appendChild(span);
  };

  const wireHoverLink = (btn, opt) => {
    btn.addEventListener('mouseenter', () => highlightActionOption(opt));
    btn.addEventListener('focus', () => highlightActionOption(opt));
    btn.addEventListener('mouseleave', () => clearActionLinks());
    btn.addEventListener('blur', () => clearActionLinks());
  };

  // パフォーマンスステップのアーツは予測ダメージ・撃破予測リッチUIで常に表示
  const artOptions = s.pending.type === 'performance'
    ? s.pending.options.filter((opt) => opt.kind === 'art')
    : [];
  for (const opt of artOptions) {
    const btn = document.createElement('button');
    btn.className = 'art-option-btn' + (opt.artMeta?.predictedLethal ? ' is-lethal' : '');
    btn.innerHTML = formatArtMetaHtml(opt);
    appendEval(btn, opt);
    wireHoverLink(btn, opt);
    btn.addEventListener('click', () => { clearActionLinks(); engine.apply(opt.id); });
    box.appendChild(btn);
  }

  // D&D で操作できない選択肢（パス・引き直し・推しスキル等）はボタンで出す
  const buttonOptions = s.pending.options.filter((opt) => !optionDnD(s.pending, opt));
  for (const opt of buttonOptions) {
    const btn = document.createElement('button');
    btn.textContent = opt.label;
    if (opt.kind === 'pass' || opt.id === 'done' || opt.id === 'no') btn.classList.add('pass-btn');
    appendEval(btn, opt);
    wireHoverLink(btn, opt);
    btn.addEventListener('click', () => { clearActionLinks(); engine.apply(opt.id); });
    box.appendChild(btn);
  }

  // フォールバック: 全選択肢をボタンで表示するトグル（D&Dが効かない環境用）
  const dndRest = s.pending.options.filter((opt) => optionDnD(s.pending, opt) && !artOptions.includes(opt));
  const dndCount = dndRest.length;
  if (dndCount > 0) {
    const toggle = document.createElement('button');
    toggle.className = 'toggle-all';
    toggle.textContent = showAllActions ? '▲ ボタン操作を隠す' : `▼ 全操作をボタンで表示（${dndCount}件）`;
    toggle.addEventListener('click', () => {
      showAllActions = !showAllActions;
      render();
    });
    box.appendChild(toggle);
    if (showAllActions) {
      for (const opt of dndRest) {
        const btn = document.createElement('button');
        btn.textContent = opt.label;
        appendEval(btn, opt);
        wireHoverLink(btn, opt);
        btn.addEventListener('click', () => { clearActionLinks(); engine.apply(opt.id); });
        box.appendChild(btn);
      }
    }
  }
}

function buildLogRow(line) {
  const div = document.createElement('div');
  div.className = 'log-row';
  if (line.startsWith('――')) div.classList.add('turn-line');
  else if (line.startsWith('TODO')) div.classList.add('todo-line');
  else if (line.startsWith('【')) div.classList.add('log-step');
  else if (/ダウン！|ダウンさせた|ライフダメージ/.test(line)) div.classList.add('log-down');
  else if (/ダメージ/.test(line)) div.classList.add('log-damage');
  else if (/サポート|推しスキル|ブルームエフェクト|コラボエフェクト|起動/.test(line)) div.classList.add('log-skill');
  else if (/にBloom/.test(line)) div.classList.add('log-bloom');
  else if (/ドロー|サーチ|手札に/.test(line)) div.classList.add('log-draw');
  else if (/エール/.test(line)) div.classList.add('log-cheer');

  const pm = /^(プレイヤー[12]|P[12]):\s?(.*)$/.exec(line);
  if (pm && !div.classList.contains('turn-line')) {
    const tag = document.createElement('span');
    tag.className = pm[1].includes('2') ? 'log-actor p2' : 'log-actor p1';
    tag.textContent = pm[1].includes('2') ? 'P2' : 'P1';
    div.appendChild(tag);
    div.appendChild(document.createTextNode(pm[2]));
  } else {
    div.textContent = line;
  }
  return div;
}

function renderLog(s) {
  const box = document.getElementById('log');
  if (!box) return;
  const logs = s.logs || [];
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
  const firstLine = logs[0] || '';
  const needFullRebuild = logs.length < renderedLogCount || firstLine !== renderedFirstLog || renderedLogCount === 0;
  if (needFullRebuild) {
    box.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const line of logs) frag.appendChild(buildLogRow(line));
    box.appendChild(frag);
    renderedLogCount = logs.length;
    renderedFirstLog = firstLine;
    box.scrollTop = box.scrollHeight;
  } else if (logs.length > renderedLogCount) {
    const frag = document.createDocumentFragment();
    for (let i = renderedLogCount; i < logs.length; i++) frag.appendChild(buildLogRow(logs[i]));
    box.appendChild(frag);
    renderedLogCount = logs.length;
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }
}

function renderResult(s) {
  const overlay = document.getElementById('result-overlay');
  if (s.phase !== 'ended') {
    overlay.classList.remove('active');
    document.getElementById('show-result-button').classList.remove('show');
    return;
  }
  overlay.classList.add('active');
  const msg = document.getElementById('result-message');
  msg.textContent = s.winner === 'draw'
    ? '引き分け'
    : `🏆 ${s.players[s.winner].name} の勝利！（${s.lossReason}）`;
}

// ============ AI（CPU操作） ============

const DEFAULT_AI_DIFFICULTY = 'hard';
const DIFFICULTY_DESCRIPTIONS = {
  easy: '初級（Easy）：シンプル思考・練習向け（公開盤面のみ・評価ノイズあり）',
  normal: '中級（Normal）：標準的な先読み（相手デッキ予測・K=4 / 2ターン）',
  hard: '上級（Hard・推奨）：相手デッキ予測＋2ターン勝率先読み（K=10・既定）',
  master: '最強（Master）：相手デッキ予測＋深い勝率モンテカルロ探索（K=20 / 3ターン・2段階枝刈り）',
};

const aiAgents = [null, null];
let generativePlayers = [null, null];
let aiOverride = null; // URLパラメータによる一時上書き（保存しない）
let difficultyOverride = null; // ?difficulty=easy|normal|hard|master による一時上書き（保存しない）
let lookaheadOverride = null; // ?lookahead=0|1|2|3|both で先読みAIを使うプレイヤー（後方互換・実験用）
let lookaheadTurnsOverride = null; // ?deep= / ?lookahead=3 による一時上書き（保存しない）
let aiTimer = null;
let aiJob = null; // 実行中の決定。局面を作り直すときは通信も取り消す
// CPUの「1手ごと」の進行間隔。設定パネルの速度（stepSpeed）に連動させる＝速い/普通/ゆっくりでCPUの指す速さも変わる。
// 「手動」はステップ境界だけ手動送りにするモードで、CPUの各決定（配置/ブルーム/攻撃など）はステップ境界ではないため
// 自動で進む必要がある→0にはせず普通速度にする（CPUが止まらないように）。
const AI_DELAYS = { fast: 150, normal: 600, slow: 1200, manual: 600 };
const AI_DELAY_MULTIPLIERS = {
  routine: 0.72,
  effect: 1.55,
  attack: 1.85,
  impact: 2.25,
};
function aiDelayMs(weight = 'routine') {
  const speed = getSettings().stepSpeed;
  const base = AI_DELAYS[speed] ?? 600;
  if (speed === 'fast') {
    // 高速モードでも最低限のテンポを維持しつつ微調整
    const fastMap = { routine: 130, effect: 200, attack: 260, impact: 320 };
    return fastMap[weight] ?? base;
  }
  const mult = AI_DELAY_MULTIPLIERS[weight] ?? 1;
  return Math.round(base * mult);
}

function normalizeDifficulty(val) {
  if (!val) return null;
  const k = String(val).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(AI_DIFFICULTIES, k) ? k : null;
}

function aiDifficulty() {
  if (difficultyOverride) return difficultyOverride;
  return normalizeDifficulty(getSettings().aiDifficulty) || DEFAULT_AI_DIFFICULTY;
}

function customLookaheadTurns() {
  if (lookaheadTurnsOverride != null) return lookaheadTurnsOverride;
  const saved = Number(getSettings().lookaheadTurnsOverride);
  return (saved === 1 || saved === 2 || saved === 3 || saved === 5) ? saved : null;
}

function aiEnabled(idx) {
  if (online.isOnline) return false; // オンラインは常にAI無効（対人戦での不正・自動操作防止）
  if (generativePlayers[idx]) return true;
  if (aiOverride) return aiOverride[idx];
  return !!(getSettings().aiPlayers || [false, false])[idx];
}

function readGenerativePlayers() {
  const models = [0, 1].map((idx) => document.getElementById(`generative-model-${idx}`).value.trim());
  if (!models.some(Boolean)) return [null, null];
  const endpoint = validateGenerativeEndpoint(document.getElementById('generative-endpoint').value.trim());
  const key = document.getElementById('generative-key').value.trim();
  return models.map((model) => (model ? new GenerativeAI({ endpoint, key, model }) : null));
}

function generativeResults() {
  return generativePlayers.map((agent) => agent && ({
    model: agent.model,
    decisions: agent.decisions,
    requests: agent.requests,
    fallback: agent.failure,
  }));
}

function updateGenerativeStatus(waitingIdx = null) {
  const lines = generativeResults().flatMap((result, idx) => {
    if (!result) return [];
    const state = result.fallback ? ` / CPUに切替（${result.fallback}）`
      : waitingIdx === idx ? ' / 応答待ち' : '';
    return [`P${idx + 1} 生成AI（${result.model}）: ${result.decisions}判断 / ${result.requests}回呼び出し${state}`];
  });
  for (const id of ['generative-ai-status', 'result-generative-ai']) {
    const el = document.getElementById(id);
    el.hidden = lines.length === 0;
    el.textContent = lines.join('\n');
  }
}

function lookaheadEnabled(idx) {
  // ?lookahead=0|none の場合は強制的に簡易AI、それ以外は難易度設定に従う
  if (lookaheadOverride) return lookaheadOverride[idx];
  return AI_DIFFICULTIES[aiDifficulty()]?.mode === 'lookahead';
}

function resolveEffectiveDifficulty(laOn) {
  const diff = aiDifficulty();
  if (laOn && AI_DIFFICULTIES[diff]?.mode !== 'lookahead') return DEFAULT_AI_DIFFICULTY;
  return diff;
}

function effectiveDisplayTurns() {
  const diff = aiDifficulty();
  const preset = AI_DIFFICULTIES[diff] || AI_DIFFICULTIES[DEFAULT_AI_DIFFICULTY];
  const custom = customLookaheadTurns();
  if (preset.mode !== 'lookahead') return null;
  return custom != null ? custom : preset.turns;
}

function describePlayerMode(idx) {
  if (!aiEnabled(idx)) return '人間';
  if (generativePlayers[idx]) return `生成AI（${generativePlayers[idx].model}）`;
  const laOn = lookaheadEnabled(idx);
  if (lookaheadOverride && !laOn) return 'CPU(簡易AI)';
  const diff = resolveEffectiveDifficulty(laOn);
  const preset = AI_DIFFICULTIES[diff] || AI_DIFFICULTIES[DEFAULT_AI_DIFFICULTY];
  if (preset.mode === 'heuristic') return `CPU(${preset.label}・簡易AI)`;
  const custom = customLookaheadTurns();
  const turns = custom != null ? custom : preset.turns;
  return `CPU(${preset.label}・${turns}手先読み/K=${preset.samples})`;
}

function selectDifficulty(rawDiff) {
  if (online.isOnline) return; // オンラインは難易度変更無効
  const diff = normalizeDifficulty(rawDiff);
  if (!diff) return;
  difficultyOverride = null; // 手動変更したらURL上書きは解除
  lookaheadTurnsOverride = null;
  if (lookaheadOverride && AI_DIFFICULTIES[diff].mode === 'lookahead') lookaheadOverride = null;
  const preset = AI_DIFFICULTIES[diff];
  saveSettings({
    aiDifficulty: diff,
    lookaheadTurns: preset.mode === 'lookahead' ? preset.turns : null,
    lookaheadTurnsOverride: null,
  });
  aiAgents[0] = aiAgents[1] = null; // 次の手番で新難易度のAIを作り直す
  refreshSettingsUI();
}

/** AI担当プレイヤーの決定ポイントを少し間を置いて自動で進める */
function getAgent(idx) {
  if (!aiAgents[idx]) {
    const laOn = lookaheadEnabled(idx);
    if (lookaheadOverride && !laOn) {
      aiAgents[idx] = new HeuristicAI(idx);
    } else {
      const diff = resolveEffectiveDifficulty(laOn);
      const opts = { cardLibrary: lib };
      if (currentSeed != null && Number.isFinite(Number(currentSeed))) {
        opts.seed = ((Number(currentSeed) | 0) + (idx + 1) * 1000003) >>> 0;
      }
      const custom = customLookaheadTurns();
      if (custom != null && AI_DIFFICULTIES[diff]?.mode === 'lookahead') {
        opts.turns = custom;
      }
      aiAgents[idx] = createAIForDifficulty(idx, diff, opts);
    }
  }
  return aiAgents[idx];
}

function handleAI(s) {
  if (isReplaying || online.isOnline) return; // 観戦再生・オンラインはAIを動かさない（手ログだけ適用）
  if (!s.pending || s.phase === 'ended') return;
  const idx = s.pending.player;
  if (!aiEnabled(idx)) return;
  if (aiTimer || aiJob) return;
  const weight = fx.consumeEventWeight();
  const pendingRef = s.pending;
  const game = engine;
  aiTimer = setTimeout(async () => {
    aiTimer = null;
    if (engine !== game || game.state.pending !== pendingRef) {
      // pending が既に進んでいた場合でも、現局面でAIを再起動して停止を防ぐ（タイマー空振りで止まらないように）
      if (engine && engine.state.pending && engine.state.phase !== 'ended') handleAI(engine.state);
      return;
    }
    const job = new AbortController();
    aiJob = job;
    try {
      const wasChooseFirst = pendingRef.type === 'chooseFirstPlayer';
      const chooserIdx = pendingRef.player;
      const agent = generativePlayers[idx];
      let choice;
      if (agent && !agent.failure) {
        const response = agent.choose(game, job.signal);
        updateGenerativeStatus(pendingRef.multiSelect || pendingRef.options.length > 1 ? idx : null);
        try {
          choice = await response;
        } catch (e) {
          if (job.signal.aborted || game !== engine || game.state.pending !== pendingRef) return;
          agent.failure = e.message;
          game.log(`生成AI P${idx + 1}: ${agent.failure}。既存CPUに切り替えました。`);
        }
        if (job.signal.aborted || game !== engine || game.state.pending !== pendingRef
          || game.state.phase === 'ended' || online.isOnline || isReplaying) return;
      }
      const id = choice ? choice.id : getAgent(idx).choose(game);
      if (id != null) {
        game.apply(id);
        if (choice?.generated) agent.decisions++;
        if (wasChooseFirst && engine.state.firstPlayer != null && engine.state.players[chooserIdx]) {
          const pickedRole = engine.state.firstPlayer === chooserIdx ? '先攻' : '後攻';
          const pName = engine.state.players[chooserIdx].name;
          fx.showTurnToast(`🎲 抽選で CPU（${pName}）が選択権を獲得 → 【${pickedRole}】を選択しました`, { pregame: true });
        }
      }
      // 複数選択(chooseCards)はトグル＋確定を一気に解決する（1トグルごとに待つと遅いため）。
      let guard = 0;
      while (engine.state.pending?.type === 'effectChoice' && engine.state.pending.multiSelect
        && aiEnabled(engine.state.pending.player) && guard++ < 60) {
        const nextAgent = generativePlayers[engine.state.pending.player];
        if (nextAgent && !nextAgent.failure) break;
        const nid = getAgent(engine.state.pending.player).choose(engine);
        if (nid == null) break;
        engine.apply(nid);
      }
    } catch (e) {
      console.error('AIの手の適用に失敗:', e);
    } finally {
      if (aiJob === job) {
        aiJob = null;
        if (generativePlayers.some(Boolean)) updateGenerativeStatus();
        if (engine) handleAI(engine.state);
      }
    }
  }, aiDelayMs(weight));
}

// ============ 設定パネル ============

let currentSeed = null;

function setupSettingsPanel() {
  const button = document.getElementById('settings-button');
  const panel = document.getElementById('settings-panel');

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.classList.toggle('open');
    refreshSettingsUI();
  });
  document.addEventListener('click', (e) => {
    if (panel.classList.contains('open') && !panel.contains(e.target) && e.target !== button) {
      panel.classList.remove('open');
    }
  });

  // ステップ送り速度
  document.getElementById('pause-speed-buttons').addEventListener('click', (e) => {
    const speed = e.target.dataset?.speed;
    if (!speed) return;
    saveSettings({ stepSpeed: speed });
    refreshSettingsUI();
    replay?.syncSpeed();
  });

  // 任意効果の発動確認（確認する / 自動で発動）
  document.getElementById('confirm-optional-buttons').addEventListener('click', (e) => {
    const v = e.target.dataset?.confirmOptional;
    if (!v) return;
    const on = v === 'on';
    saveSettings({ confirmOptionalEffects: on });
    if (engine) engine.confirmOptionalEffects = on; // 実行中のゲームにも即反映
    refreshSettingsUI();
  });

  // CPU 難易度（Easy / Normal / Hard / Master）
  document.getElementById('difficulty-buttons')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-difficulty]');
    if (!btn) return;
    selectDifficulty(btn.dataset.difficulty);
  });

  // 先読みの深さ（1手/2手/3手/5手・任意の上書き）
  document.getElementById('lookahead-turns-buttons').addEventListener('click', (e) => {
    if (online.isOnline) return;
    const v = e.target.dataset?.lookaheadTurns;
    if (!v) return;
    const turns = Number(v);
    lookaheadTurnsOverride = null;
    saveSettings({ lookaheadTurns: turns, lookaheadTurnsOverride: turns });
    aiAgents[0] = aiAgents[1] = null; // 深さが変わるので次の手番でAIを作り直す（実行中のゲームにも即反映）
    refreshSettingsUI();
  });

  // 評価値の表示（CPUと同じ score.js の数値をカード上に表示）
  document.getElementById('show-eval-buttons').addEventListener('click', (e) => {
    const v = e.target.dataset?.showEval;
    if (!v) return;
    saveSettings({ showEval: v === 'on' });
    refreshSettingsUI();
    if (engine) render(); // 即反映
  });

  // ホットシート視点（人間 vs 人間: 手番同期 / 視点固定）
  document.getElementById('hotseat-view-buttons')?.addEventListener('click', (e) => {
    const v = e.target.dataset?.hotseatView;
    if (!v) return;
    saveSettings({ hotseatFixView: v === 'fixed' });
    refreshSettingsUI();
    if (engine) render(); // 即反映
  });

  // AI適用（CPUが操作するプレイヤーの切り替え）
  document.getElementById('ai-buttons').addEventListener('click', (e) => {
    const idx = e.target.dataset?.ai;
    if (idx == null || generativePlayers[Number(idx)]) return;
    const current = getSettings().aiPlayers || [false, false];
    current[Number(idx)] = !current[Number(idx)];
    aiOverride = null; // 手動変更したらURL上書きは解除
    saveSettings({ aiPlayers: current });
    refreshSettingsUI();
    if (engine) render(); // AIループを起動
  });

  // 投了（アプリ内確認モーダル）
  const doConcede = async (idx) => {
    if (!engine) return;
    const ok = await showConfirmModal(`プレイヤー${idx + 1}が投了します。よろしいですか？`, {
      okText: '投了する',
      cancelText: 'キャンセル',
      danger: true,
    });
    if (!ok || !engine) return;
    if (online.isOnline) online.concede(); // オンラインは手ログ経由で全員に同期
    else {
      clearDriveTimers();
      engine.concede(idx);
      updateGenerativeStatus();
    }
    document.getElementById('settings-panel').classList.remove('open');
  };
  document.getElementById('concede-p1-button').addEventListener('click', () => doConcede(0));
  document.getElementById('concede-p2-button').addEventListener('click', () => doConcede(1));
  document.getElementById('online-leave-button')?.addEventListener('click', () => online.leave());

  // ゲームリセット（アプリ内確認モーダル）
  document.getElementById('reset-game-button').addEventListener('click', async () => {
    const ok = await showConfirmModal('ゲームをリセットしてデッキ選択に戻ります。よろしいですか？', {
      okText: 'リセットする',
      cancelText: 'キャンセル',
      danger: true,
    });
    if (ok) location.reload();
  });

  // TODO(CPU対戦): ここに「AI適用」（各プレイヤーをCPUに切り替える）項目を追加予定
}

/** スマホ用コントロールの配線（▶次へ / 📋パネル開閉 / シートの閉じる） */
function setupMobileControls() {
  const sidePanel = document.getElementById('side-panel');
  const advBtn = document.getElementById('mobile-advance');
  const toggle = document.getElementById('panel-toggle-button');
  const handle = document.getElementById('panel-sheet-handle');

  advBtn?.addEventListener('click', () => {
    const id = advBtn.dataset.applyId;
    if (engine && id) engine.apply(id);
  });
  toggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    sidePanel.classList.toggle('mobile-open');
  });
  handle?.addEventListener('click', () => sidePanel.classList.remove('mobile-open'));
}

function refreshSettingsUI() {
  const speed = getSettings().stepSpeed;
  for (const btn of document.querySelectorAll('#pause-speed-buttons button')) {
    btn.classList.toggle('active', btn.dataset.speed === speed);
  }
  // 設定パネルとデッキ選択画面、両方のCPUトグルを同期表示する
  for (const btn of document.querySelectorAll('#ai-buttons button, #setup-ai-buttons button')) {
    btn.classList.toggle('active', aiEnabled(Number(btn.dataset.ai)));
    if (btn.parentElement.id === 'ai-buttons') {
      const connected = !!generativePlayers[Number(btn.dataset.ai)];
      btn.disabled = connected;
      btn.title = connected ? '対戦前に選択した生成AI' : '';
    }
  }
  // 設定パネルとデッキ選択画面、両方の難易度セレクタを同期表示する
  const diff = aiDifficulty();
  const customTurns = customLookaheadTurns();
  const anyCpu = aiEnabled(0) || aiEnabled(1);
  for (const btn of document.querySelectorAll('#difficulty-buttons button, #setup-difficulty-buttons button')) {
    btn.classList.toggle('active', btn.dataset.difficulty === diff);
  }
  const setupDiffSec = document.getElementById('setup-difficulty-section');
  if (setupDiffSec) setupDiffSec.classList.toggle('is-cpu-off', !anyCpu);
  const baseDesc = DIFFICULTY_DESCRIPTIONS[diff] || DIFFICULTY_DESCRIPTIONS[DEFAULT_AI_DIFFICULTY];
  const overrideSuffix = (customTurns != null && AI_DIFFICULTIES[diff]?.mode === 'lookahead')
    ? `（※先読み ${customTurns}手に上書き中）` : '';
  const diffNote = document.getElementById('difficulty-note');
  if (diffNote) diffNote.textContent = baseDesc + overrideSuffix;
  const setupDiffNote = document.getElementById('setup-difficulty-note');
  if (setupDiffNote) {
    setupDiffNote.textContent = baseDesc + overrideSuffix + (anyCpu ? '' : '（CPU有効時に適用されます）');
  }
  const confirmOptOn = getSettings().confirmOptionalEffects !== false;
  for (const btn of document.querySelectorAll('#confirm-optional-buttons button')) {
    btn.classList.toggle('active', (btn.dataset.confirmOptional === 'on') === confirmOptOn);
  }
  const showEval = getSettings().showEval === true;
  for (const btn of document.querySelectorAll('#show-eval-buttons button')) {
    btn.classList.toggle('active', (btn.dataset.showEval === 'on') === showEval);
  }
  const hotseatFixed = getSettings().hotseatFixView === true;
  for (const btn of document.querySelectorAll('#hotseat-view-buttons button')) {
    btn.classList.toggle('active', (btn.dataset.hotseatView === 'fixed') === hotseatFixed);
  }
  const laTurns = effectiveDisplayTurns();
  for (const btn of document.querySelectorAll('#lookahead-turns-buttons button')) {
    btn.classList.toggle('active', laTurns != null && Number(btn.dataset.lookaheadTurns) === laTurns);
  }
  document.getElementById('seed-display').textContent = `シード値: ${currentSeed ?? '-'}`;
}

/**
 * 盤面のレスポンシブスケーリング。
 * テーブルは 1060x800 の固定レイアウトなので、ウィンドウが狭いと左右端
 * （ライフ・アーカイブ）が見切れる。シーンの実寸に合わせて全体を縮小する。
 */
const MOBILE_MQ = window.matchMedia('(max-width: 768px), (max-height: 500px) and (orientation: landscape)');
const LANDSCAPE_MOBILE_MQ = window.matchMedia('(max-height: 500px) and (orientation: landscape)');
function isMobileLayout() { return MOBILE_MQ.matches; }
function isLandscapeMobileLayout() { return LANDSCAPE_MOBILE_MQ.matches; }

function updateBoardScale() {
  const root = document.documentElement;
  const gameScreen = document.getElementById('game-screen');
  const sceneEl = document.querySelector('.scene');
  const tableEl = document.querySelector('.table');
  const winW = window.innerWidth;
  const winH = window.innerHeight;
  const isActive = !!gameScreen?.classList.contains('active');

  if (isMobileLayout()) {
    const isLand = isLandscapeMobileLayout();
    root.style.removeProperty('--opp-hand-top');
    const availW = Math.max(240, winW - (isLand ? 16 : 4));
    let topBound = isLand ? 40 : 88;
    let bottomBound = winH - (isLand ? 76 : 126);
    if (isActive) {
      let measuredTop = 0;
      const topIds = document.body.classList.contains('choice-bar-open')
        ? ['mobile-status', 'home-button', 'settings-button', 'choice-bar', 'replay-advance']
        : (isLand
          ? ['mobile-status', 'turn-rights-hud', 'home-button', 'settings-button', 'panel-toggle-button', 'mobile-advance', 'replay-advance', 'undo-button', 'opp-hand']
          : ['mobile-status', 'turn-rights-hud', 'home-button', 'settings-button', 'panel-toggle-button', 'opp-hand', 'undo-button', 'mobile-advance', 'replay-advance']);
      for (const id of topIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.2) continue;
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.width > 0) measuredTop = Math.max(measuredTop, r.bottom);
      }
      if (measuredTop > 0) topBound = measuredTop;

      let measuredBottom = winH;
      for (const id of ['hand', 'hand-owner']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.width > 0) measuredBottom = Math.min(measuredBottom, r.top);
      }
      if (measuredBottom < winH) bottomBound = measuredBottom;
    }
    const gapV = 4;
    const safeTop = topBound + gapV;
    const safeBottom = bottomBound - gapV;
    const availH = Math.max(140, safeBottom - safeTop);
    const targetCenterY = (safeTop + safeBottom) / 2;
    const sceneRect = sceneEl ? sceneEl.getBoundingClientRect() : { top: 0, height: winH };
    const sceneCenterY = (sceneRect.height > 0 ? sceneRect.top + sceneRect.height / 2 : winH / 2);

    const baseW = isLand ? 1080 : 664;
    const baseH = isLand ? 620 : 720;
    let scale = Math.max(0.26, Math.min(1, availW / (baseW + (isLand ? 16 : 24)), availH / (baseH * (isLand ? 0.94 : 0.86))));
    let lift = Math.round(targetCenterY - sceneCenterY);
    root.style.setProperty('--board-scale', String(Number(scale.toFixed(4))));
    root.style.setProperty('--board-lift', `${lift}px`);

    if (isActive && tableEl) {
      const marginX = isLand ? 8 : 2;
      const fitMult = isLand ? 0.985 : 0.996;
      const growThreshold = isLand ? 1.02 : 1.008;
      for (let pass = 0; pass < 2; pass++) {
        let tr = tableEl.getBoundingClientRect();
        if (!(tr.width > 0 && tr.height > 0)) break;
        const fitW = availW / tr.width;
        const fitH = availH / tr.height;
        const factor = Math.min(fitW, fitH);
        if (factor < 0.998 || (factor > growThreshold && scale < 1)) {
          scale = Math.max(0.26, Math.min(1, scale * factor * fitMult));
          root.style.setProperty('--board-scale', String(Number(scale.toFixed(4))));
          tr = tableEl.getBoundingClientRect();
        }
        const deltaY = targetCenterY - (tr.top + tr.height / 2);
        if (Math.abs(deltaY) > 0.5) {
          lift += deltaY;
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        }
        if (tr.top < safeTop) {
          lift += (safeTop - tr.top);
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        } else if (tr.bottom > safeBottom) {
          lift -= (tr.bottom - safeBottom);
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        }
        if (tr.left >= marginX - 0.5 && tr.right <= winW - marginX + 0.5 && tr.top >= safeTop - 0.5 && tr.bottom <= safeBottom + 0.5) {
          break;
        }
      }
    }
    return;
  }

  const sidePanel = document.getElementById('side-panel');
  const sideW = sidePanel ? (sidePanel.getBoundingClientRect().width || 320) : 320;
  const playW = Math.max(360, winW - sideW);
  const availW = Math.max(360, playW - 16);

  // PC: 相手手札は上端クリアに配置。ホーム・ステップバーは最上段、2段ターン権HUDは台形左外の空きポケットへ収める。
  const oppTop = winH <= 860 ? 6 : 8;
  root.style.setProperty('--opp-hand-top', `${oppTop}px`);
  root.style.removeProperty('--rights-hud-top');

  let leftHudBottom = 88;
  let hudRect = null;
  let topBound = 46;
  let bottomBound = winH - (winH <= 860 ? 142 : 168);

  if (isActive) {
    let measuredLeft = 0;
    for (const id of ['home-button', 'step-bar', 'turn-rights-hud']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) measuredLeft = Math.max(measuredLeft, r.bottom);
    }
    if (measuredLeft > 0) leftHudBottom = measuredLeft;
    root.style.setProperty('--left-hud-bottom', `${Math.ceil(leftHudBottom + 8)}px`);

    const rightsHudEl = document.getElementById('turn-rights-hud');
    if (rightsHudEl) {
      const st = getComputedStyle(rightsHudEl);
      if (st.display !== 'none' && st.visibility !== 'hidden') {
        const r = rightsHudEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) hudRect = r;
      }
    }

    // 盤面(.table)上端の予約領域は「最上段クローム（相手手札・ホーム・ステップバー）」のみ。
    // 左下の #turn-rights-hud は 3D台形の外側ポケットに収めるため全幅の topBound には含めない。
    topBound = 0;
    for (const id of ['opp-hand', 'home-button', 'step-bar']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) topBound = Math.max(topBound, r.bottom);
    }
    if (topBound <= 0) topBound = 46;

    for (const id of ['hand', 'hand-owner']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0) bottomBound = Math.min(bottomBound, r.top);
    }
  } else {
    root.style.setProperty('--left-hud-bottom', '104px');
  }

  // 3D台形（.table 1200x912, rotateX(30deg), perspective 1400, origin 50% 34%）の左上〜左下辺Xを厳密計算し、
  // #turn-rights-hud が台形に食い込む狭いウィンドウ幅でのみ最小限 topBound を下げる安全装置。
  const sceneRect = sceneEl ? sceneEl.getBoundingClientRect() : { top: 0, height: winH, width: playW };
  const sceneW = sceneRect.width > 0 ? sceneRect.width : playW;
  const sceneH = sceneRect.height > 0 ? sceneRect.height : winH;
  const sceneCenterY = (sceneRect.height > 0 ? sceneRect.top + sceneRect.height / 2 : winH / 2);
  const projPersp = 1400;
  const projOriginY = sceneRect.top + sceneH * 0.34;
  const projOriginX = sceneW * 0.5;
  const tiltRad = 30 * Math.PI / 180;
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);
  const projectLeftEdge = (scaleVal, liftVal) => {
    const cy = sceneCenterY + liftVal;
    const pt = (lx, ly) => {
      const x = lx * scaleVal;
      const y = ly * scaleVal * cosTilt;
      const z = ly * scaleVal * sinTilt;
      const p = projPersp / (projPersp - z);
      return { x: projOriginX + x * p, y: projOriginY + (cy + y - projOriginY) * p };
    };
    const tl = pt(-600, -456);
    const bl = pt(-600, 456);
    return {
      tl,
      bl,
      leftAtY(y) {
        if (y <= tl.y) return tl.x;
        if (y >= bl.y) return bl.x;
        return tl.x + (bl.x - tl.x) * ((y - tl.y) / Math.max(1, bl.y - tl.y));
      },
    };
  };

  const gapV = winH <= 820 ? 6 : 8;
  const maxScale = winW >= 1680 ? 1.15 : 1.05;
  const fitForTopBound = (tBound) => {
    const safeTop = tBound + gapV;
    const safeBottom = bottomBound - gapV;
    const availH = Math.max(200, safeBottom - safeTop);
    const targetCenterY = (safeTop + safeBottom) / 2;

    let scale = Math.max(0.32, Math.min(maxScale, availW / 1240, availH / 800));
    let lift = Math.round(targetCenterY - sceneCenterY);
    root.style.setProperty('--board-scale', String(Number(scale.toFixed(4))));
    root.style.setProperty('--board-lift', `${lift}px`);

    if (isActive && tableEl) {
      for (let pass = 0; pass < 5; pass++) {
        let tr = tableEl.getBoundingClientRect();
        if (!(tr.width > 0 && tr.height > 0)) break;
        const fitW = availW / tr.width;
        const fitH = availH / tr.height;
        const factor = Math.min(fitW, fitH);
        if (factor < 0.998 || (factor > 1.004 && scale < maxScale)) {
          scale = Math.max(0.32, Math.min(maxScale, scale * factor * 0.996));
          root.style.setProperty('--board-scale', String(Number(scale.toFixed(4))));
          tr = tableEl.getBoundingClientRect();
        }
        // 相手手札直下（safeTop）へ自然に引き上げ、下部余白は手札オーナーピルのクリアランスに回す
        const deltaTop = safeTop - tr.top;
        if (Math.abs(deltaTop) > 0.5) {
          lift += deltaTop;
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        }
        if (tr.bottom > safeBottom) {
          lift -= (tr.bottom - safeBottom);
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        }
        if (tr.top < safeTop) {
          lift += (safeTop - tr.top);
          root.style.setProperty('--board-lift', `${Math.round(lift)}px`);
          tr = tableEl.getBoundingClientRect();
        }
        if (tr.left >= 4 && tr.right <= playW - 4 && tr.top >= safeTop - 0.5 && tr.bottom <= safeBottom + 0.5 && Math.abs(tr.top - safeTop) <= 2.5) {
          break;
        }
      }
    }
    return { scale, lift, safeTop, safeBottom };
  };

  const res = fitForTopBound(topBound);
  // 極端に狭いPC幅等で台形左辺と #turn-rights-hud が干渉する場合のみ topBound を調整して重なりを回避
  if (isActive && hudRect && hudRect.bottom > res.safeTop) {
    const edge = projectLeftEdge(res.scale, res.lift);
    const minLeftAtHud = Math.min(edge.leftAtY(Math.max(res.safeTop, hudRect.top)), edge.leftAtY(hudRect.bottom));
    if (hudRect.right > minLeftAtHud - 5 && hudRect.bottom < bottomBound - 220) {
      fitForTopBound(hudRect.bottom);
    }
  }
}

// ============ 起動 ============

async function main() {
  try {
    lib = await CardLibrary.load('json_file/card_data.json');
  } catch (e) {
    document.getElementById('setup-error').textContent =
      'カードデータの読み込みに失敗しました。ローカルサーバー経由で開いてください。\n' + e.message;
    return;
  }
  await initSetupScreen();
  setupPreview();
  setupTouchLongPress({ onCancelDrag: () => dnd.cancelDrag() });
  setupModals();
  dnd.setupListeners();
  // 左クリック行動メニューで光った移動先（.click-drop-ok）をクリックして実行する
  document.getElementById('game-screen').addEventListener('click', (e) => {
    if (!selectedClickSrc) return;
    const dropEl = e.target.closest?.('.click-drop-ok');
    if (!dropEl) return;
    const dst = dropEl.dataset?.drop;
    if (!dst) return;
    const pending = engine?.state.pending;
    const matches = executableOptionsForSrc(selectedClickSrc).filter((opt) => {
      const info = optionDnD(pending, opt);
      return info?.dsts?.includes(dst);
    });
    if (matches.length === 0) return;
    e.stopPropagation();
    e.preventDefault();
    closeChooser();
    clearClickSelection();
    if (matches.length === 1) {
      engine?.apply(matches[0].id);
    } else {
      showChooser(e.clientX, e.clientY, matches, '', (id) => engine?.apply(id), {
        onHover: (opt) => highlightActionOption(opt),
        onLeave: () => clearActionLinks(),
        onClose: () => clearActionLinks(),
      });
    }
  }, true);

  // 背景右クリックでインスペクタ・行動メニュー・設定・選択状態をキャンセル
  document.getElementById('game-screen').addEventListener('contextmenu', (e) => {
    if (e.target.closest?.('[data-src], [data-preview], .archive-grid-card, .pregame-card, #chooser, #inspector-content, #choice-content, #settings-panel')) return;
    e.preventDefault();
    hidePreview();
    dnd.cancelDrag();
    closeChooser();
    clearClickSelection();
    document.getElementById('inspector-modal')?.classList.remove('active');
    document.getElementById('settings-panel')?.classList.remove('open');
  });

  // キーボード操作: Esc で各種クローズ/キャンセル、Space で公開・サイコロスキップ / stepPause送り
  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    const isForm = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
    if (e.key === 'Escape') {
      hidePreview();
      if (document.getElementById('app-confirm-modal')?.classList.contains('active')) {
        closeConfirmModal(false);
        return;
      }
      if (dnd.cancelDrag()) return;
      const insp = document.getElementById('inspector-modal');
      if (insp?.classList.contains('active')) {
        insp.classList.remove('active');
        return;
      }
      const chooser = document.getElementById('chooser');
      if (chooser && chooser.style.display !== 'none') {
        closeChooser();
        clearClickSelection();
        return;
      }
      const panel = document.getElementById('settings-panel');
      if (panel?.classList.contains('open')) {
        panel.classList.remove('open');
        return;
      }
      if (selectedClickSrc) {
        clearClickSelection();
      }
    } else if (e.code === 'Space' && !isForm) {
      if (fx.isInterstitialActive()) {
        e.preventDefault();
        fx.skipInterstitial();
        return;
      }
      if (!isReplaying && !online.isOnline && engine?.state.pending?.type === 'stepPause') {
        e.preventDefault();
        if (pauseTimer) {
          clearTimeout(pauseTimer);
          pauseTimer = null;
        }
        engine.apply('ok');
      }
    }
  });
  document.getElementById('undo-button').addEventListener('click', () => {
    if (!undoOneMove()) console.log('↩ これ以上は戻せません');
  });
  document.getElementById('replay-advance').addEventListener('click', () => {
    if (getSettings().stepSpeed === 'manual') replay?.advance();
  });
  setupSettingsPanel();
  setupMobileControls();
  setupReplayUI();
  renderReplayList();
  online.setupUI();
  updateBoardScale();
  const onResize = () => {
    if (engine) renderMobileControls(engine.state);
    updateHandLayout();
    updateBoardScale();
  };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  MOBILE_MQ.addEventListener?.('change', onResize);
  LANDSCAPE_MOBILE_MQ.addEventListener?.('change', onResize);
  const updateBanner = document.getElementById('update-banner');
  document.getElementById('update-banner-reload')?.addEventListener('click', () => location.reload());
  document.getElementById('update-banner-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (updateBanner) {
      updateBanner.hidden = true;
      updateBanner.classList.remove('show');
    }
  });
  document.getElementById('restart-button').addEventListener('click', () => location.reload());
  // 勝敗画面で盤面を確認できるようにする（結果オーバーレイを一時的に隠す→フローティングボタンで戻す）
  document.getElementById('view-board-button').addEventListener('click', () => {
    document.getElementById('result-overlay').classList.remove('active');
    document.getElementById('show-result-button').classList.add('show');
  });
  document.getElementById('show-result-button').addEventListener('click', () => {
    document.getElementById('result-overlay').classList.add('active');
    document.getElementById('show-result-button').classList.remove('show');
  });
  console.log('✅ バトルシミュレーターv2 初期化完了');

  // 開発用: ?ai=1|2|both でAI適用を一時的に上書き（設定には保存しない）
  const params = new URLSearchParams(location.search);
  const aiParam = params.get('ai');
  if (aiParam) {
    aiOverride = [aiParam === '1' || aiParam === 'both', aiParam === '2' || aiParam === 'both'];
  }
  // 難易度指定: ?difficulty=easy|normal|hard|master（設定には保存しない一時上書き）
  const diffParam = normalizeDifficulty(params.get('difficulty'));
  if (diffParam) {
    difficultyOverride = diffParam;
  }
  // 後方互換: ?lookahead=0|none で簡易AI、?lookahead=1|2|both で片側/両側先読み、?lookahead=3 で両側3手先読み
  const laParam = params.get('lookahead');
  if (laParam === '0' || laParam === 'none') {
    lookaheadOverride = [false, false];
  } else if (laParam === '3') {
    lookaheadOverride = [true, true];
    lookaheadTurnsOverride = 3;
  } else if (laParam) {
    lookaheadOverride = [laParam === '1' || laParam === 'both', laParam === '2' || laParam === 'both'];
  }
  // 開発・確認用: ?showeval=1 で「評価値を表示」をONにして起動
  if (params.get('showeval')) saveSettings({ showEval: true });
  // 開発・確認用: ?deep=1|2|3|5 で「先読みの深さ（手数）」を一時上書きして起動
  const deepParam = params.get('deep');
  if (deepParam != null) {
    const t = Number(deepParam);
    lookaheadTurnsOverride = (t === 1 || t === 2 || t === 5) ? t : 3;
  }
  if (aiParam || diffParam || laParam || deepParam != null) refreshSettingsUI(); // URL上書きをUI表示にも反映

  // 更新検知でリロードした場合は、保存しておいた選択でそのままゲームを自動再開する
  let pendingStart = null;
  try { pendingStart = JSON.parse(sessionStorage.getItem('bsv2_pendingStart') || 'null'); } catch { /* 無視 */ }
  // 観戦再生(?applied / ?replay)・autostart 時は、過去の自動再開予約があっても無視する（観戦の起動を妨げない）。
  if (pendingStart && !params.get('autostart') && !params.get('applied') && !params.get('replay')) {
    sessionStorage.removeItem('bsv2_pendingStart');
    const sel1 = document.getElementById('deck-p1');
    const sel2 = document.getElementById('deck-p2');
    if ([...sel1.options].some((o) => o.value === pendingStart.p1)) sel1.value = pendingStart.p1;
    if ([...sel2.options].some((o) => o.value === pendingStart.p2)) sel2.value = pendingStart.p2;
    if (pendingStart.seed) document.getElementById('seed-input').value = pendingStart.seed;
    resumingStart = true; // 再開時は再チェック不要（既に最新を読み込んでいる）
    await startGame();
    resumingStart = false;
  }

  // 開発・スモークテスト用: ?autostart=1&seed=42 で即ゲーム開始
  if (params.get('autostart')) {
    // デッキ未選択（「選択してください」）の時は先頭の実デッキを選ぶ（自動起動用）
    for (const id of ['deck-p1', 'deck-p2']) {
      const sel = document.getElementById(id);
      if (!sel.value) { const real = [...sel.options].find((o) => o.value); if (real) sel.value = real.value; }
    }
    if (params.get('seed')) document.getElementById('seed-input').value = params.get('seed');
    const firstParam = params.get('first');
    const hasExplicitFirst = firstParam === '0' || firstParam === '1';
    await startGame(hasExplicitFirst ? { first: Number(firstParam) } : {});
    const autoplay = Number(params.get('autoplay') || 0);
    for (let i = 0; i < autoplay && engine.state.phase !== 'ended'; i++) {
      const actions = engine.actions();
      if (actions.length === 0) break;
      const active = actions.filter((a) => a.id !== 'done' && a.kind !== 'pass' && a.id !== 'yes');
      engine.apply((active[0] || actions[0]).id);
    }
    console.log('✅ autostart 完了');
  }

  // 観戦再生: ?applied=ID1,ID2,...&a=FUWAMOCO&b=ござる&seed=1&first=0&delay=1100
  //   記録した「全適用手の列(appliedIds)」を本物の盤面でそのまま順に再生する（決定的＝完全再現）。
  if (params.get('applied') != null) {
    const opts = {
      a: params.get('a'), b: params.get('b'),
      seed: params.get('seed') != null ? Number(params.get('seed')) : undefined,
      first: params.get('first') != null ? Number(params.get('first')) : 0,
      applied: params.get('applied'),
      delay: params.get('delay') != null ? Number(params.get('delay')) : undefined, // 無指定なら進行速度設定に連動
    };
    // 重要: アドレスバーから観戦パラメータを除去する。これをしないと「観戦URLのまま」になり、
    // リロードや「もう一度」のたびに勝手に再生が走る（＝トラップ）。除去後はリロードでデッキ選択へ戻る。
    try { history.replaceState(null, '', location.pathname); } catch { /* 非対応環境は無視 */ }
    await startReplay(opts);
  }

  // 観戦再生（ファイル直接指定）: ?replayfile=claude_vs_gozaru.json
  //   replay_data/ のリプレイ（デッキ構成同梱）をそのまま再生。ドロップダウン非依存で必ず記録どおりのデッキになる。
  if (params.get('replayfile')) {
    const fname = params.get('replayfile');
    try { history.replaceState(null, '', location.pathname); } catch { /* 無視 */ }
    try {
      const files = await loadFileReplays();
      const r = files.find((x) => x.file === fname);
      if (r) {
        await startReplay({ a: r.a, b: r.b, deckA: r.deckA, deckB: r.deckB, seed: r.seed, first: r.first, applied: r.applied, delay: params.get('delay') != null ? Number(params.get('delay')) : undefined });
      } else { document.getElementById('setup-error').textContent = `リプレイが見つかりません: ${fname}`; }
    } catch (e) { document.getElementById('setup-error').textContent = 'リプレイ読み込み失敗: ' + e.message; }
  }

  // 開発用: ?fillbacks=1 で両者のバックを5体にする（レイアウト確認用）
  if (params.get('fillbacks') && engine && engine.state.phase === 'playing') {
    const debut = lib.getByNumber('hBP02-042') || lib.getByNumber('hBP04-043');
    for (const p of engine.state.players) {
      p.back = [0, 1, 2, 3, 4].map(() => engine._createHolomem(debut, 1));
    }
    render();
  }

  // 開発用: ?inspecttest=1 で手札1枚目の詳細モーダルを自動で開く（表示確認用）
  if (params.get('inspecttest')) {
    setTimeout(() => {
      const btn = document.querySelector('#hand .card .inspect-btn') || document.querySelector('#hand .card');
      btn?.click();
    }, 300);
  }

  // 開発用: ?dicetest=N でサイコロ表示を静止表示（見た目確認用）
  if (params.get('dicetest')) {
    fx.showDice(Number(params.get('dicetest')) || 6);
    const overlay = document.getElementById('dice-overlay');
    overlay.style.animation = 'none';
    overlay.style.opacity = '1';
    overlay.style.display = 'flex';
  }
}

main();
