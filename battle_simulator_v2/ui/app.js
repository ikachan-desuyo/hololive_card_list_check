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
import { AI_DIFFICULTIES, createAIForDifficulty } from '../core/ai/lookahead.js';
import { scoreOptions, bestOptionId } from '../core/ai/score.js';
import { STEP_NAMES } from '../core/constants.js';
import { renderSide, renderHand, renderOppHand } from './board.js';
import {
  loadCacheReplays, loadFileReplays, saveReplayToCache, deleteCacheReplay,
  exportCacheReplaysText, importReplaysText, replayLabel, buildReplayFromEngine,
} from './replays.js';
import { collectBuildStamps, buildChangedAndStore } from './build-watch.js';
import { loadDeckSources, resolveDeckMap } from './deck-loader.js';
import { createOnlineController } from './online-ui.js';
import { optionDnD, createDnDController } from './pointer-dnd.js';
import {
  escapeText, showInspector, showArchive, showChooser, setupModals, setupPreview,
} from './inspector.js';
import { createFxController } from './fx-overlay.js';

let lib = null;
let engine = null;
let currentDeckMaps = null; // 直近に開始した対局の [map1, map2]（デッキ構成）。リプレイ保存で自己完結データにする。
let currentDeckKeys = null; // 直近の [key1, key2]（デッキ名・表示用）
let showAllActions = false;
let resumingStart = false; // リロード後の自動再開中はビルド更新チェックを行わない

let replayTimer = null; // 再生中のタイマー（中断用）
let isReplaying = false; // 観戦再生中か（設定UIの出し分けに使う）
let boardViewIdx = 0; // 盤面で「手前(下=side-player)」に描くプレイヤー番号。オンラインP2は1（自分の盤面を手前に）。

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
});

const dnd = createDnDController({
  getEngine: () => engine,
  onChoose: (x, y, opts) => showChooser(x, y, opts, '', (id) => engine?.apply(id)),
});

// ============ デッキ選択画面 ============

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
  }
  document.getElementById('start-button').addEventListener('click', startGame);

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
 *   - seed/first … シードと先攻
 *   - isReplay … 再生用フラグ（前回デッキの保存・ビルド更新リロードをスキップ）
 */
async function startGame(opts = {}) {
  const errBox = document.getElementById('setup-error');
  errBox.textContent = '';
  try {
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
    // 最新コードの反映: 主要スクリプト＋このデッキで使うカード定義が更新されていたら、
    // リロードして最新コードで自動再開する（autostart・リプレイ再生・リロード後の再開中はスキップ）。
    const isAutostart = opts.isReplay || opts.online || new URLSearchParams(location.search).has('autostart')
      || new URLSearchParams(location.search).has('replay') || new URLSearchParams(location.search).has('applied');
    if (!isAutostart && !resumingStart) {
      const deckNumbers = [...Object.keys(map1), ...Object.keys(map2)]
        .map((id) => lib.get(id)?.number)
        .filter(Boolean);
      const stamps = await collectBuildStamps(deckNumbers);
      if (buildChangedAndStore(stamps)) {
        sessionStorage.setItem('bsv2_pendingStart', JSON.stringify({
          p1: key1, p2: key2, seed: document.getElementById('seed-input').value,
        }));
        location.reload();
        return;
      }
    }
    // 正常に組めたデッキを「前回使用」として記憶（次回の初期選択に使う）。リプレイ再生では記憶しない（設定を汚さない）。
    if (!opts.isReplay && !opts.online && key1 && key2) saveSettings({ lastDeckP1: key1, lastDeckP2: key2 });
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
    engine = new Engine({
      decks: [deck1, deck2],
      seed,
      firstPlayer: opts.first != null ? opts.first : undefined, // リプレイ/観戦の先攻は opts.first で指定する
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
    fx.resetForNewGame(); // 対戦開始の先攻/後攻アナウンスを新規対局ごとに出し直す
    updateModeUI(); // モード（ソロ/観戦再生/オンライン）に応じて設定UIを出し分ける
    engine.start();
    // 詳細ログ用: 各プレイヤーが「人間 / CPU(難易度・探索方式)」のどれかを記録
    for (let i = 0; i < 2; i++) {
      engine.state.detailLogs.push(`[プレイヤー${i + 1}] = ${describePlayerMode(i)}`);
    }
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
const REPLAY_DELAYS = { fast: 350, normal: 1100, slow: 2200, manual: 1100 };
function replayDelayMs() { return REPLAY_DELAYS[getSettings().stepSpeed] ?? 1100; }

/**
 * モード（ソロ/観戦再生/オンライン対戦）に応じて設定UIを出し分ける。
 *   - 観戦再生: AI/先読み/任意効果/評価値/投了/保存 を隠す（残すは 再生速度・リセット）。進行速度を「再生速度」に。
 *   - オンライン: AI/先読み/進行速度/評価値/リセット/保存 を隠す（残すは 任意効果確認・投了・退室）。
 *   - ソロ: 全部表示。
 */
function updateModeUI() {
  const mode = online.isOnline ? 'online' : isReplaying ? 'replay' : 'solo';
  const setSec = (id, show) => { const sec = document.getElementById(id)?.closest('.settings-section'); if (sec) sec.style.display = show ? '' : 'none'; };
  const setBtn = (id, show) => { const b = document.getElementById(id); if (b) b.style.display = show ? '' : 'none'; };
  // セクション可視性
  setSec('ai-buttons', mode === 'solo');
  setSec('difficulty-buttons', mode === 'solo');
  setSec('lookahead-turns-buttons', mode === 'solo');
  setSec('show-eval-buttons', mode === 'solo');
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
}

// ============ リプレイ（観戦再生） ============

/**
 * リプレイ(applied列)を本物の盤面で再生する。エンジンは記録と同条件で構築し、AIは動かさず記録手だけを順に適用。
 * URL(?applied=) からも、デッキ選択画面の一覧からも、この関数を呼ぶ。
 * 重要: デッキはドロップダウンの選択ではなく「リプレイのデッキ構成(deckA/deckB)」を最優先で使う＝
 *       現在選択中のデッキや、登録されていないデッキに影響されず、必ず記録どおりのデッキで再生する。
 */
async function startReplay({ a, b, deckA, deckB, seed, first, applied, delay = undefined }) {
  if (replayTimer) { clearTimeout(replayTimer); replayTimer = null; }
  if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; } // ステップ自動送りの予約を解除（競合防止）
  aiOverride = [false, false]; // 再生中はAIを動かさない（記録列だけ適用）
  aiAgents[0] = aiAgents[1] = null;
  await startGame({
    map1: deckA || undefined, // 自己完結データ（最優先）
    map2: deckB || undefined,
    key1: a, key2: b,          // 無い時のフォールバック＋表示名
    seed,
    first: first != null ? Number(first) : 0,
    isReplay: true,
  });
  if (!engine || engine.state.phase === 'ended' || !engine.state.pending) {
    // デッキ解決に失敗（登録外＆自己完結データ無し等）。startGame が setup-error に理由を表示済み。
    console.warn('リプレイ再生: 対局を開始できませんでした');
    return;
  }
  const seq = Array.isArray(applied) ? applied : String(applied || '').split(',').map((x) => x.trim()).filter(Boolean);
  let idx = 0;
  // 1手の間隔: URL等で明示指定(delay)があればそれ、無ければ「進行速度」設定に連動（再生中に変更が即効く）。
  const stepDelay = () => (delay != null ? delay : replayDelayMs());
  const applyOne = () => {
    const pd = engine.state.pending;
    const id = seq[idx++];
    const valid = pd.options.some((o) => o.id === id) || (pd.multiSelect && id === 'confirm');
    try { engine.apply(valid ? id : pd.options[0].id); }
    catch (e) { console.warn('観戦再生: 適用失敗', id, e.message); }
    if (!valid) console.warn('観戦再生: 記録とズレ', id, '→ 自動', pd.options[0]?.id);
  };
  const drive = () => {
    replayTimer = null;
    if (!engine || engine.state.phase === 'ended' || idx >= seq.length) { console.log('▶ 観戦再生 終了'); return; }
    let pd = engine.state.pending;
    if (!pd) return;
    // 複数選択(chooseCards)は「トグル列＋確定」を1ステップで一気に適用する。
    // 1枚ずつ遅延を挟むとモーダルが毎回再描画され、選択枚数表示がチラついて「1→2→1のループ」に見えるため。
    if (pd.multiSelect) {
      let guard = 0;
      while (pd && pd.multiSelect && idx < seq.length && guard++ < 200) {
        const wasConfirm = seq[idx] === 'confirm';
        applyOne();
        pd = engine.state.pending;
        if (wasConfirm) break; // 確定で複数選択は終了
      }
      replayTimer = setTimeout(drive, stepDelay());
      return;
    }
    const trivial = pd.type === 'stepPause' || pd.options.length === 1;
    applyOne();
    replayTimer = setTimeout(drive, trivial ? 220 : stepDelay());
  };
  replayTimer = setTimeout(drive, 900);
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
  aiBusy = false;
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
    const id = saveReplayToCache(replay);
    btn.textContent = id ? '✅ 保存しました' : '⚠ 保存失敗';
    setTimeout(() => { btn.textContent = '💾 リプレイを保存'; }, 1800);
  });
}

// ============ 描画フック・進行管理 ============

/** メインステップ中に発動可能な推しスキルのアクション一覧 */
function oshiSkillActions(sideIdx) {
  const s = engine?.state;
  if (!s?.pending || s.pending.type !== 'main' || s.pending.player !== sideIdx) return [];
  if (aiEnabled(sideIdx)) return [];
  return s.pending.options.filter((o) => o.kind === 'oshiSkill');
}

const hooks = {
  onInspect: (data) => showInspector(data),
  onArchive: (sideIdx) => showArchive(engine.state.players[sideIdx]),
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
      { label: '📄 カード詳細を見る', run: () => showInspector(detail) },
    ], info, (id) => engine?.apply(id));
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

function render() {
  if (!engine) return;
  const s = engine.state;

  // 視点: オンライン対戦者は自分の盤面を手前(下)にする。観戦/ソロはP1が手前。
  boardViewIdx = (online.isOnline && !online.isSpectator && online.myIdx != null) ? online.myIdx : 0;
  renderSide(document.getElementById('side-player'), s.players[boardViewIdx], boardViewIdx, hooks);
  renderSide(document.getElementById('side-opponent'), s.players[1 - boardViewIdx], 1 - boardViewIdx, hooks);
  fx.notifyTurnChange(s);
  fx.renderStepBar(s);
  fx.enqueueStepToasts(s);
  fx.handleCardReveal(s);
  fx.handleAttack(s);

  // 手札表示。
  //   オンライン対戦者: 常に自分の手札を下に、相手は裏向き。
  //   観戦者: 常にP1を下・P2を上に固定し、両方とも表向き（手番で入れ替わらず見やすい）。
  //   ソロ: 人間が1人ならその人、ホットシートは手番側。
  const humans = [0, 1].filter((i) => !aiEnabled(i));
  const handPlayer = (online.isOnline && online.isSpectator)
    ? 0
    : (online.isOnline && !online.isSpectator && online.myIdx != null)
      ? online.myIdx
      : (humans.length === 1 ? humans[0] : (s.pending && s.pending.player != null ? s.pending.player : s.turnPlayer));
  renderHand(document.getElementById('hand'), s.players[handPlayer].hand, handPlayer, hooks);
  renderOppHand(document.getElementById('opp-hand'), s.players[1 - handPlayer].hand, online.isSpectator);

  // 下の手札が誰のものかを明示（ホットシートの切替に気づける）＋先攻/後攻を常時表示（対局中いつでも確認できる）。
  const ownerTag = document.getElementById('hand-owner');
  const fpTag = s.firstPlayer != null ? `　<span class="fp-badge">${s.firstPlayer === handPlayer ? '先攻' : '後攻'}</span>` : '';
  ownerTag.innerHTML = `🖐 ${escapeText(s.players[handPlayer].name)} の手札（${s.players[handPlayer].hand.length}枚）${fpTag}`;
  ownerTag.className = handPlayer === 0 ? 'p1' : 'p2';

  dnd.wire();
  renderStatus(s, handPlayer);
  renderMobileControls(s);
  renderPregameModal(s);
  renderActions(s);
  renderEvalOverlay(s);
  renderEffectChoiceModal(s);
  renderLog(s);
  renderResult(s);
  updateUndoButton(s);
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

  // --- エール送り（ライフめくり / エールステップ）も盤面クリックで送り先を選ぶ ---
  // 公開されたエールがどのホロメンに行くかを分かりやすくするため、送り先を金色に光らせる
  const isCheerSend = s.pending?.type === 'attachCheer' || s.pending?.type === 'attachLifeCheer';
  if (isCheerSend && !aiEnabled(s.pending.player)) {
    modal.classList.remove('active');
    for (const opt of s.pending.options) {
      if (!opt.pos) continue;
      const el = document.querySelector(`[data-drop="${s.pending.player}:mem:${opt.pos.zone}:${opt.pos.index}"]`);
      if (el) {
        el.classList.add('choice-target');
        el.dataset.choiceId = opt.id;
      }
    }
    bar.innerHTML = '';
    const label = document.createElement('span');
    const cheerName = s.pending.cheer?.name || 'エール';
    const src = s.pending.type === 'attachLifeCheer' ? 'ライフの ' : '';
    label.textContent = `🩷 ${src}${cheerName} を送るホロメンを選択（光っているカードをクリック）`;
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
        el.dataset.choiceId = opt.id;
      }
    }
    bar.innerHTML = '';
    const label = document.createElement('span');
    label.textContent = `👆 ${s.pending.request.title || 'ホロメンを選択'}（光っているカードをクリック）`;
    bar.appendChild(label);
    for (const opt of skipOptions) {
      const btn = document.createElement('button');
      btn.textContent = opt.label;
      btn.addEventListener('click', () => engine.apply(opt.id));
      bar.appendChild(btn);
    }
    bar.classList.add('active');
    return;
  }
  bar.classList.remove('active');

  // --- モーダル（chooseCard / confirm 等） ---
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
  // 複数選択（chooseCards）: トグルで複数選んで確定。選択状態はエンジン側 pending.multiSelect が保持。
  const ms = s.pending.multiSelect || null;
  const countHint = ms ? `（${ms.selected.length}/${ms.min === ms.max ? ms.max : `${ms.min}〜${ms.max}`}枚選択）` : '';
  document.getElementById('choice-title').textContent =
    `${s.players[s.pending.player].name}: ${s.pending.request.title || '選択してください'}${countHint}`;
  const grid = document.getElementById('choice-grid');
  grid.innerHTML = '';
  const footer = document.getElementById('choice-footer');
  footer.innerHTML = '';

  // 確定ボタン。単一選択: カードを選んでから確定。複数選択: 枚数条件を満たしたら確定可。
  const confirmBtn = document.createElement('button');
  confirmBtn.id = 'choice-confirm';
  if (ms) {
    const okCount = ms.selected.length >= ms.min && ms.selected.length <= ms.max;
    confirmBtn.textContent = `✔ 確定 (${ms.selected.length})`;
    confirmBtn.disabled = !okCount;
    confirmBtn.addEventListener('click', () => engine.apply('confirm'));
  } else {
    confirmBtn.textContent = '✔ 確定';
    confirmBtn.disabled = selectedChoiceId == null;
    confirmBtn.addEventListener('click', () => {
      if (selectedChoiceId != null) engine.apply(selectedChoiceId);
    });
  }

  const hasCards = s.pending.options.some((o) => o.card);
  const displayCards = s.pending.request.displayCards || [];
  const isDeckSearch = !!s.pending.request.deckSearch;

  // --- 上段: 選択可能なカード枠（カード以外の選択肢はフッターのボタンへ） ---
  for (const opt of s.pending.options) {
    if (opt.confirm) continue; // 複数選択の確定は専用ボタンで出す
    if (opt.card) {
      const selected = ms ? ms.selected.includes(opt.id) : (selectedChoiceId === opt.id);
      const c = document.createElement('div');
      c.className = 'archive-grid-card selectable' + (selected ? ' selected' : '');
      c.innerHTML = `<img src="${opt.card.imageUrl || ''}" alt="${escapeText(opt.card.name)}" loading="lazy"><div>${escapeText(opt.card.name)}</div>`;
      c.addEventListener('click', () => {
        if (ms) {
          engine.apply(opt.id); // トグル（エンジンが選択状態を保持→再描画）
        } else {
          selectedChoiceId = opt.id;
          for (const el of grid.querySelectorAll('.selected')) el.classList.remove('selected');
          c.classList.add('selected');
          confirmBtn.disabled = false;
        }
      });
      grid.appendChild(c);
    } else {
      const btn = document.createElement('button');
      btn.textContent = opt.label;
      btn.addEventListener('click', () => engine.apply(opt.id));
      footer.appendChild(btn);
    }
  }
  if (ms || hasCards) footer.appendChild(confirmBtn);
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
      c.innerHTML = `<img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy"><div>${escapeText(card.name)}</div>`;
      grid.appendChild(c);
    }
  }
}

function renderStatus(s, handPlayer) {
  const status = document.getElementById('status');
  const stepName = s.step ? STEP_NAMES[s.step] : 'セットアップ';
  const pendingName = s.pending && s.pending.player != null ? s.players[s.pending.player].name : '';
  status.innerHTML = `
    <div class="turn-banner">ターン${s.turn || '-'} ・ ${stepName}</div>
    <div>ターンプレイヤー: ${s.players[s.turnPlayer]?.name || '-'}</div>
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
  // ラベルは「次のステップへ進む」に統一（パス/完了等の名称は分かりづらいため）
  const LABEL = '▶ 次ステップ';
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
    const pendingName = s.pending && s.pending.player != null ? s.players[s.pending.player].name : '';
    ms.innerHTML =
      `<span class="ms-turn">T${s.turn || '-'}・${escapeText(stepName)}</span> `
      + `<span>${escapeText(s.players[s.turnPlayer]?.name || '-')}</span>`
      + (pendingName ? ` <span class="ms-pending">🎯${escapeText(pendingName)}</span>` : '');
  }

  const advBtn = document.getElementById('mobile-advance');
  if (advBtn) {
    const adv = primaryAdvanceOption(s);
    advBtn.hidden = !adv;
    if (adv) { advBtn.textContent = adv.label; advBtn.dataset.applyId = adv.id; }
    else { advBtn.dataset.applyId = ''; }
  }

  const toggle = document.getElementById('panel-toggle-button');
  if (toggle) {
    const hasActions = !!(s.pending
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
  const isPregame = !!pending && (pending.type === 'chooseFirstPlayer' || pending.type === 'redraw');
  // 引き直しがAIの手番なら自動処理（handleAI）に任せ、モーダルは出さない
  if (isPregame && pending.type === 'redraw' && aiEnabled(pending.player)) { modal.classList.remove('active'); return; }
  if (!isPregame) { modal.classList.remove('active'); return; }
  // オンライン: 自分の引き直しでない（相手の番/観戦）ならモーダルを出さず待機する
  if (online.isOnline && (online.isSpectator || pending.player !== online.myIdx)) { modal.classList.remove('active'); return; }

  const title = document.getElementById('pregame-title');
  const body = document.getElementById('pregame-body');
  const actions = document.getElementById('pregame-actions');
  body.innerHTML = '';
  actions.innerHTML = '';

  if (pending.type === 'chooseFirstPlayer') {
    // 両者AI（人間の操作者がいない）の場合は自動でランダム決定
    if (aiEnabled(0) && aiEnabled(1)) { engine.apply('random'); return; }
    title.textContent = '⚔️ 先攻・後攻を決める';
    body.innerHTML = '<div class="pregame-note">先攻プレイヤーを決定します。ランダムで決めるか、手動で指定できます。</div>';
    for (const opt of pending.options) {
      const btn = document.createElement('button');
      btn.className = 'pregame-btn' + (opt.id === 'random' ? ' primary' : '');
      btn.textContent = opt.label;
      btn.addEventListener('click', () => engine.apply(opt.id));
      actions.appendChild(btn);
    }
  } else { // redraw
    const p = s.players[pending.player];
    title.textContent = `🃏 ${p.name}：最初の手札`;
    body.innerHTML = '<div class="pregame-note">この手札で対戦を始めますか？「引き直す」を選ぶと、手札を全てデッキに戻してシャッフルし、引き直します（このターンに1回だけ）。</div>';
    const hand = document.createElement('div');
    hand.className = 'pregame-hand';
    for (const c of p.hand) {
      const img = document.createElement('img');
      img.src = c.imageUrl || '';
      img.alt = c.name;
      img.loading = 'lazy';
      hand.appendChild(img);
    }
    body.appendChild(hand);
    for (const opt of pending.options) {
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
  if (!s.pending) return;
  // オンライン: 自分の決定でない局面では操作を出さず待機表示（観戦者は常に操作不可）。
  // ※安全のためエンジンのapplyも非責任者のクリックを無視するが、UI上も明示する。
  if (online.isOnline && (online.isSpectator || online.responsibleIdx(s) !== online.myIdx)) {
    const w = document.createElement('div');
    w.className = 'actions-title';
    w.textContent = online.isSpectator ? '👀 観戦中（両者の手札が見えます）' : '⏳ 相手の番です（待機中）';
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

  // D&D で操作できない選択肢（パス・引き直し・推しスキル等）はボタンで出す
  const buttonOptions = s.pending.options.filter((opt) => !optionDnD(s.pending, opt));
  for (const opt of buttonOptions) {
    const btn = document.createElement('button');
    btn.textContent = opt.label;
    if (opt.kind === 'pass' || opt.id === 'done' || opt.id === 'no') btn.classList.add('pass-btn');
    appendEval(btn, opt);
    btn.addEventListener('click', () => engine.apply(opt.id));
    box.appendChild(btn);
  }

  // フォールバック: 全選択肢をボタンで表示するトグル（D&Dが効かない環境用）
  const dndCount = s.pending.options.length - buttonOptions.length;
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
      for (const opt of s.pending.options) {
        if (!optionDnD(s.pending, opt)) continue;
        const btn = document.createElement('button');
        btn.textContent = opt.label;
        appendEval(btn, opt);
        btn.addEventListener('click', () => engine.apply(opt.id));
        box.appendChild(btn);
      }
    }
  }
}

function renderLog(s) {
  const box = document.getElementById('log');
  const lines = s.logs.slice(-60);
  box.innerHTML = '';
  for (const line of lines) {
    const div = document.createElement('div');
    if (line.startsWith('――')) div.className = 'turn-line';
    if (line.startsWith('TODO')) div.className = 'todo-line';
    div.textContent = line;
    box.appendChild(div);
  }
  box.scrollTop = box.scrollHeight;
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
let aiOverride = null; // URLパラメータによる一時上書き（保存しない）
let difficultyOverride = null; // ?difficulty=easy|normal|hard|master による一時上書き（保存しない）
let lookaheadOverride = null; // ?lookahead=0|1|2|3|both で先読みAIを使うプレイヤー（後方互換・実験用）
let lookaheadTurnsOverride = null; // ?deep= / ?lookahead=3 による一時上書き（保存しない）
let aiTimer = null;
let aiBusy = false; // AI処理中フラグ。apply中の再入render→handleAIが古いpending向けタイマーを予約するのを防ぐ
// CPUの「1手ごと」の進行間隔。設定パネルの速度（stepSpeed）に連動させる＝速い/普通/ゆっくりでCPUの指す速さも変わる。
// 「手動」はステップ境界だけ手動送りにするモードで、CPUの各決定（配置/ブルーム/攻撃など）はステップ境界ではないため
// 自動で進む必要がある→0にはせず普通速度にする（CPUが止まらないように）。
const AI_DELAYS = { fast: 150, normal: 600, slow: 1200, manual: 600 };
function aiDelayMs() { return AI_DELAYS[getSettings().stepSpeed] ?? 600; }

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
  if (aiOverride) return aiOverride[idx];
  return !!(getSettings().aiPlayers || [false, false])[idx];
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
  if (aiTimer || aiBusy) return; // 既に予約済み／処理中なら何もしない（再入で古いタイマーを増やさない）
  const pendingRef = s.pending;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (!engine || engine.state.pending !== pendingRef) {
      // pending が既に進んでいた場合でも、現局面でAIを再起動して停止を防ぐ（タイマー空振りで止まらないように）
      if (engine && engine.state.pending && engine.state.phase !== 'ended') handleAI(engine.state);
      return;
    }
    aiBusy = true; // この間の apply→render→handleAI 再入はタイマーを予約しない（古いpending向けタイマーを作らない）
    try {
      const id = getAgent(idx).choose(engine);
      if (id != null) engine.apply(id);
      // 複数選択(chooseCards)はトグル＋確定を一気に解決する（1トグルごとに待つと遅いため）。
      let guard = 0;
      while (engine.state.pending?.type === 'effectChoice' && engine.state.pending.multiSelect
        && aiEnabled(engine.state.pending.player) && guard++ < 60) {
        const nid = getAgent(engine.state.pending.player).choose(engine);
        if (nid == null) break;
        engine.apply(nid);
      }
    } catch (e) {
      console.error('AIの手の適用に失敗:', e);
    } finally {
      aiBusy = false;
    }
    // 最終局面でAIの手番が続くなら、ここで次の1手を予約する（再入renderには予約させない）
    if (engine && engine.state.pending && engine.state.phase !== 'ended') handleAI(engine.state);
  }, aiDelayMs());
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

  // AI適用（CPUが操作するプレイヤーの切り替え）
  document.getElementById('ai-buttons').addEventListener('click', (e) => {
    const idx = e.target.dataset?.ai;
    if (idx == null) return;
    const current = getSettings().aiPlayers || [false, false];
    current[Number(idx)] = !current[Number(idx)];
    aiOverride = null; // 手動変更したらURL上書きは解除
    saveSettings({ aiPlayers: current });
    refreshSettingsUI();
    if (engine) render(); // AIループを起動
  });

  // 投了
  const doConcede = (idx) => {
    if (!engine) return;
    if (!confirm(`プレイヤー${idx + 1}が投了します。よろしいですか？`)) return;
    if (online.isOnline) online.concede(); // オンラインは手ログ経由で全員に同期
    else engine.concede(idx);
    document.getElementById('settings-panel').classList.remove('open');
  };
  document.getElementById('concede-p1-button').addEventListener('click', () => doConcede(0));
  document.getElementById('concede-p2-button').addEventListener('click', () => doConcede(1));
  document.getElementById('online-leave-button')?.addEventListener('click', () => online.leave());

  // ゲームリセット
  document.getElementById('reset-game-button').addEventListener('click', () => {
    if (confirm('ゲームをリセットしてデッキ選択に戻ります。よろしいですか？')) {
      location.reload();
    }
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
const MOBILE_MQ = window.matchMedia('(max-width: 768px)');
function isMobileLayout() { return MOBILE_MQ.matches; }

function updateBoardScale() {
  let sceneW, sceneH, divW, divH;
  if (isMobileLayout()) {
    // スマホ: 盤面は全幅。上の概要バー(約44px)と下の手札(約120px)ぶんを縦に確保する。
    // テーブルはモバイル用に 664×720 へ詰めてあるので、その投影footprintで割る。
    sceneW = window.innerWidth - 8;
    sceneH = window.innerHeight - 44 - 116;
    divW = 690;            // 664 + 余白
    divH = 660;            // 720 * 投影0.83 + 余白
  } else {
    sceneW = window.innerWidth - 320 - 16; // サイドパネルと余白を除く
    sceneH = window.innerHeight - 16;
    divW = 1100;
    divH = 760;            // rotateX(34deg) 投影後の高さは約 0.83 倍 + はみ出し分
  }
  const scale = Math.min(1, sceneW / divW, sceneH / divH);
  document.documentElement.style.setProperty('--board-scale', String(scale));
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
  setupModals();
  dnd.setupListeners();
  document.getElementById('undo-button').addEventListener('click', () => {
    if (!undoOneMove()) console.log('↩ これ以上は戻せません');
  });
  setupSettingsPanel();
  setupMobileControls();
  setupReplayUI();
  renderReplayList();
  online.setupUI();
  updateBoardScale();
  window.addEventListener('resize', updateBoardScale);
  MOBILE_MQ.addEventListener?.('change', updateBoardScale);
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
    await startGame();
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
    setTimeout(() => document.querySelector('#hand .card')?.click(), 300);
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
