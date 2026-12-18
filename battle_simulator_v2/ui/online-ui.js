/**
 * オンライン対戦UI・セッション同期・視点/情報マスク制御
 */

import { CardLibrary } from '../core/cards.js';
import { isFirebaseConfigured } from '../online/firebase-config.js';

/** 現在の決定ポイントを「手ログに書く責任者」のプレイヤー番号。online-test と同じ規則。 */
export function responsibleIdx(state) {
  const pd = state.pending;
  if (!pd) return null;
  if (pd.player != null) return pd.player;
  return state.turnPlayer != null ? state.turnPlayer : 0; // stepPause等は手番側、未確定はホスト
}

/**
 * オンライン対戦コントローラを生成する。
 * @param {object} deps
 * @param {(key: string) => Promise<object>} deps.resolveDeckMap
 * @param {(opts: object) => Promise<void>} deps.startGame
 * @param {() => object|null} deps.getEngine
 * @param {() => void} deps.render
 * @param {() => void} deps.onBeforeStart  AI無効化など対局開始前の準備
 */
export function createOnlineController({ resolveDeckMap, startGame, getEngine, render, onBeforeStart }) {
  let isOnline = false;       // オンライン対戦中か
  let isSpectator = false;    // オンラインで観戦者か
  let onlineSession = null;   // OnlineSession インスタンス
  let myOnlineIdx = null;     // オンラインでの自分のプレイヤー番号(0/1)。観戦はnull
  let onlineRealApply = null; // オンライン用エンジンの素のapply（手ログ適用用）
  let onlineDriveTimer = null; // ステップ自動送り（責任者）用タイマー
  let onlineRenderTimer = null; // 連続適用（途中入室の追いつき等）で描画を間引くためのタイマー
  let lobbyBusy = false; // ロビー操作中の二重送信防止フラグ

  function setStatusText(text) {
    const el = document.getElementById('online-status');
    if (el) el.textContent = text;
  }

  function setLobbyButtonsDisabled(disabled) {
    for (const id of ['online-create', 'online-join', 'online-spectate']) {
      const b = document.getElementById(id);
      if (b) b.disabled = disabled;
    }
  }

  async function runLobbyAction(busyLabel, fn) {
    if (lobbyBusy) return false;
    if (!ensureFirebaseReady()) return false;
    lobbyBusy = true;
    setLobbyButtonsDisabled(true);
    if (busyLabel) setStatusText(busyLabel);
    try {
      await fn();
      return true;
    } catch (e) {
      setStatusText(`⚠ ${e?.message || e}`);
      return false;
    } finally {
      lobbyBusy = false;
      setLobbyButtonsDisabled(!isFirebaseConfigured());
    }
  }

  function ensureFirebaseReady() {
    if (!isFirebaseConfigured()) {
      setStatusText('⚠ オンライン対戦は未設定です（online/firebase-config.js に Firebase 設定を入れてください）');
      return false;
    }
    return true;
  }

  function selectedOnlineDeck() {
    // デッキ選択画面のプレイヤー1のドロップダウンを「自分のデッキ」として使う
    return document.getElementById('deck-p1').value;
  }

  /** OnlineSession を作って hooks を配線する（Firebase/loopback 共通）。 */
  async function makeOnlineSession() {
    const { createNet } = await import('../online/net.js');
    const { OnlineSession } = await import('../online/online.js');
    const net = await createNet('firebase');
    const setStatus = (t) => { const el = document.getElementById('online-status'); if (el) el.textContent = t; };
    const sess = new OnlineSession(net, {
      onStart: (cfg) => startOnline(cfg),
      onMove: (seq, id) => applyOnlineMove(id),
      onMeta: (meta) => {
        if (meta.status === 'waiting') setStatus(`ルーム ${onlineSession?.code}：相手の参加を待っています…`);
        else if (meta.status === 'playing') setStatus('対局中');
      },
      onStatus: setStatus,
      onError: (m) => setStatus('⚠ ' + m),
    });
    onlineSession = sess;
    return sess;
  }

  /** ステップ境界(stepPause)など「自動で進める手」を、責任者だけが少し間を置いて手ログに書く。 */
  function scheduleOnlineAutoDrive() {
    if (onlineDriveTimer) { clearTimeout(onlineDriveTimer); onlineDriveTimer = null; }
    const engine = getEngine();
    if (!isOnline || isSpectator || !engine || engine.state.phase === 'ended') return;
    const st = engine.state;
    const pd = st.pending;
    if (!pd) return;
    if (responsibleIdx(st) !== myOnlineIdx) return; // 自分が責任者の時だけ
    // 自動で進める対象 = ステップ境界(stepPause)。※stepPauseには player(turnPlayer) が付くので、
    //   「player!=null なら対話的」と判定すると毎回「▶次へ」待ちになる（このバグを修正）。
    //   手番非依存(player==null)の自動決定があればそれも進める。対話的決定(main/performance/attachCheer/効果選択)はUIクリック。
    const isAuto = pd.type === 'stepPause' || pd.player == null;
    if (!isAuto) return;
    const id = pd.type === 'stepPause' ? 'ok' : pd.options[0]?.id;
    if (id == null) return;
    onlineDriveTimer = setTimeout(() => {
      onlineDriveTimer = null;
      const cur = getEngine();
      if (cur && cur.state.pending === pd) onlineSession?.writeMove(id);
    }, 400);
  }

  /** 手ログから受信した手を実際に適用する（素のapplyを使う＝再書き込みしない）。 */
  function applyOnlineMove(id) {
    const engine = getEngine();
    if (!engine || !onlineRealApply) return;
    try {
      if (typeof id === 'string' && id.startsWith('__concede:')) engine.concede(Number(id.split(':')[1]));
      else onlineRealApply(id);
    } catch (e) { console.warn('オンライン手の適用に失敗', id, e.message); }
    // 連続適用（途中入室の追いつきで過去手を一気に適用する等）では描画・自動送りを1tickにまとめて間引く。
    // 通常のライブ進行は手と手の間が空くので、実質1手ごとに描画される。
    if (onlineRenderTimer) clearTimeout(onlineRenderTimer);
    onlineRenderTimer = setTimeout(() => { onlineRenderTimer = null; render(); scheduleOnlineAutoDrive(); }, 0);
  }

  /** OnlineSession から status=playing 通知が来たら、設定どおりにエンジンを構築して対局開始。 */
  async function startOnline(config) {
    isOnline = true;
    isSpectator = !!config.spectator;
    myOnlineIdx = config.myIdx;
    onBeforeStart?.(); // オンラインはAIを動かさない（手ログだけ適用）
    await startGame({
      map1: config.deckA || undefined, map2: config.deckB || undefined,
      key1: config.a, key2: config.b,
      seed: config.seed, first: config.first,
      online: true, // AI/自動送りを止める＋ビルド更新リロード/前回デッキ保存をスキップ
    });
    const engine = getEngine();
    if (!engine) { document.getElementById('setup-error').textContent = 'オンライン対局の開始に失敗しました'; return; }
    // エンジンの apply をネット経由に差し替える（UIの全クリックが手ログ追記になる）。
    onlineRealApply = engine.apply.bind(engine);
    engine.apply = (id) => {
      if (isSpectator) return; // 観戦者は操作しない
      const cur = getEngine();
      if (cur && responsibleIdx(cur.state) === myOnlineIdx) onlineSession?.writeMove(id);
      // 自分の決定でない手（相手の番）は無視。実際の適用は手ログ受信時(onlineRealApply)に行う。
    };
    render();
    scheduleOnlineAutoDrive();
  }

  /** ロビー操作: ルーム作成 / 参加 / 観戦（二重押し防止・エラー表示付き）。 */
  async function onlineCreateRoom() {
    return runLobbyAction('ルームを作成しています…', async () => {
      const name = document.getElementById('online-name')?.value.trim() || 'プレイヤー';
      const key = selectedOnlineDeck();
      if (!key) { setStatusText('⚠ 自分のデッキ（プレイヤー1）を選んでください'); return; }
      const map = CardLibrary.normalizeDeckMap(await resolveDeckMap(key));
      const sess = await makeOnlineSession();
      const code = await sess.host({ name, deckKey: key, deckMap: map });
      const codeEl = document.getElementById('online-code-display');
      if (codeEl) codeEl.textContent = `あなたのルームコード: ${code}（相手に伝えてください）`;
    });
  }

  async function onlineJoinRoom() {
    return runLobbyAction('ルームに参加しています…', async () => {
      const name = document.getElementById('online-name')?.value.trim() || 'プレイヤー';
      const code = (document.getElementById('online-join-code')?.value || '').trim().toUpperCase();
      if (!code) { setStatusText('⚠ ルームコードを入力してください'); return; }
      const key = selectedOnlineDeck();
      if (!key) { setStatusText('⚠ 自分のデッキ（プレイヤー1）を選んでください'); return; }
      const map = CardLibrary.normalizeDeckMap(await resolveDeckMap(key));
      const sess = await makeOnlineSession();
      await sess.join(code, { name, deckKey: key, deckMap: map });
    });
  }

  async function onlineSpectate() {
    return runLobbyAction('観戦に接続しています…', async () => {
      const name = document.getElementById('online-name')?.value.trim() || '観戦者';
      const code = (document.getElementById('online-join-code')?.value || '').trim().toUpperCase();
      if (!code) { setStatusText('⚠ ルームコードを入力してください'); return; }
      const sess = await makeOnlineSession();
      await sess.spectate(code, { name });
    });
  }

  /** デッキ選択画面のオンライン対戦UI（ルーム作成/参加/観戦）を配線する。 */
  function setupUI() {
    const panel = document.getElementById('online-panel');
    if (!panel) return;
    if (!isFirebaseConfigured()) {
      document.getElementById('online-status').textContent = '⚠ 未設定: online/firebase-config.js に Firebase の設定を入れると有効になります';
      for (const id of ['online-create', 'online-join', 'online-spectate']) {
        const b = document.getElementById(id); if (b) b.disabled = true;
      }
    }
    document.getElementById('online-create')?.addEventListener('click', () => onlineCreateRoom());
    document.getElementById('online-join')?.addEventListener('click', () => onlineJoinRoom());
    document.getElementById('online-spectate')?.addEventListener('click', () => onlineSpectate());
  }

  /**
   * オンライン対戦者（観戦者でない）から見て、相手の決定（=自分のものでない pending）かどうか。
   * 真なら、その効果選択・カード選択・エール送り等を自分の画面に出さない＝相手の手札/デッキの中身が漏れない。
   * 観戦者は全情報可視なので対象外（隠さない）。
   */
  function hideOpponentChoice(s) {
    if (!isOnline || !s.pending) return false;
    if (isSpectator) return true; // 観戦者は対話的な選択UI（効果選択・カード選択・エール送り）を出さない＝盤面と両手札・結果だけ見る
    return s.pending.player != null && s.pending.player !== myOnlineIdx;
  }

  /** オンライン退室＝デッキ選択画面へ戻る（リロードで状態を完全リセット）。 */
  function leave() {
    try { onlineSession?.leave(); } catch { /* noop */ }
    location.reload();
  }

  return {
    get isOnline() { return isOnline; },
    get isSpectator() { return isSpectator; },
    get myIdx() { return myOnlineIdx; },
    setOnline(active) { isOnline = !!active; },
    setupUI,
    hideOpponentChoice,
    responsibleIdx,
    concede() { onlineSession?.concede(); },
    leave,
  };
}
