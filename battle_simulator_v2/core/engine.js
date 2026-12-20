/**
 * ゲームエンジン ファサード (Phase 3-B / 設計書 §3.2)
 *
 * 各責務は以下のモジュールへ分割されている:
 *   - core/rules/setup.js        : 6.2 準備・マリガン・配置・card.uid/holomem.uid
 *   - core/rules/turns.js        : 7.2–7.7 ステップ境界・再ループ・追加ターンLIFO・14.1ガード
 *   - core/rules/actions.js      : 8.2–8.7 メイン行動・Bloom統一・13.5領域限定・ロールバック連携
 *   - core/rules/performance.js  : 9 / 12.3 パフォーマンス・再アーツ・置換調停・11.3.1.1メタ記録
 *   - core/rules/check-timing.js : 10.6.3 統合CT・pendingTriggers・ダウン処理(TP優先)・不正処理・勝敗
 *   - core/rules/costs.js        : 10.4 / 10.5 エールコスト全探索・エイリアス・価値倍率
 *   - core/effects/runner.js     : ジェネレータランナー・同時誘発解決順・ロールバック復元
 *   - core/effects/layers.js     : 10.10.1 継続効果4層レイヤー (system.js から再公開)
 *   - core/effects/replacements.js : 10.11 置換効果調停 (与える→受ける・1回制限・順序選択)
 */

import { LOSS_REASONS } from './constants.js';
import { createRng, shuffle, rollDie } from './rng.js';
import { createKnowledgeState } from './knowledge.js';
import { removeRevealed } from './zones.js';
import { KnowledgeTracker } from './knowledge.js';
import { EffectContext } from './effects/context.js';
import { EffectSystem } from './effects/layers.js';
import { EffectRegistry } from './effects/registry.js';
import { runEffect, applyMultiSelect, stepEffect, runOrderedTriggers } from './effects/runner.js';
import {
  createHolomem,
  createPlayerState,
  startGame,
  buildSetupQueue,
  advanceSetup,
  makePenaltyPending,
  makePlacementBackPending,
  runMulligan,
  finishSetup,
  runGameStartAbilities,
  executeSetupAction,
} from './rules/setup.js';
import {
  startTurn,
  pause,
  resolvePauseSpec,
  dispatchStepBoundary,
  resetStep,
  queueCenterRefill,
  drawStep,
  cheerStep,
  afterCheerAttach,
  endStep,
  endStepAfterStart,
  queueExtraTurn,
  runEndOfTurnEffects,
  offerEndOfTurnOshiSkill,
} from './rules/turns.js';
import {
  mainStep,
  queueMainPending,
  mainActions,
  executeMainAction,
  canBloom,
  bloomNameMatches,
  canBloomIgnoreName,
  holomemSkipsRestOnReset,
  oshiSkillCap,
  limitedCap,
  isFirstTurnGoingFirst,
  canPlaySupportCard,
  canAttachSupport,
} from './rules/actions.js';
import {
  performanceStep,
  queuePerformancePending,
  performanceActions,
  executePerformanceAction,
  artEffectiveDamage,
  higherFormArts,
  artDamageNotReduced,
} from './rules/performance.js';
import {
  enqueueTrigger,
  enqueueOnArchivedFromHoloPower,
  enqueueSupportArchived,
  checkTiming,
  processDown,
  dispatchOshiSkillUsed,
  offerTimingOshiSkills,
  collectDamageResponders,
  offerDamageOshiSkill,
  cheerArchiveBatchGen,
  replaceAttachArchiveGen,
  notifySourceDown,
  setWinner,
} from './rules/check-timing.js';
import {
  effectiveOshiCost,
  effectiveArtCost,
  effectiveBatonCost,
  applyCostReduction,
  artCostAllColorless,
  artCheerPool,
  cheerEffectiveColors,
  cheerCountValue,
  canPayCheers,
  canPayArtCost,
} from './rules/costs.js';

/** カードデータ（関数を含まないプレーンデータ）の複製。先読み再生用の独立デッキ生成に使う。 */
function _cloneCard(c) {
  if (!c) return c;
  try { return (typeof structuredClone === 'function') ? structuredClone(c) : JSON.parse(JSON.stringify(c)); }
  catch { return { ...c }; }
}

/** gameDeck（buildGameDeck の戻り値）を独立コピーする（カードは別オブジェクトにして相互汚染を防ぐ） */
export function cloneGameDeck(d) {
  return {
    oshi: _cloneCard(d.oshi),
    deck: (d.deck || []).map(_cloneCard),
    cheerDeck: (d.cheerDeck || []).map(_cloneCard),
    errors: [],
  };
}

/** 関数・循環参照を含む可能性がある state 用のグラフ保存クローン（clone() フォールバック） */
function _cloneStateGraph(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (value instanceof Set) {
    const out = new Set();
    seen.set(value, out);
    for (const v of value) out.add(_cloneStateGraph(v, seen));
    return out;
  }
  if (value instanceof Map) {
    const out = new Map();
    seen.set(value, out);
    for (const [k, v] of value.entries()) out.set(_cloneStateGraph(k, seen), _cloneStateGraph(v, seen));
    return out;
  }
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (let i = 0; i < value.length; i++) out[i] = _cloneStateGraph(value[i], seen);
    return out;
  }
  const out = {};
  seen.set(value, out);
  for (const key of Object.keys(value)) {
    out[key] = _cloneStateGraph(value[key], seen);
  }
  return out;
}

/** ステージ全ホロメンの uid → 元ホロメン参照マップを構築（レガシー closure match 互換用） */
function _indexHolomemsByUid(state) {
  const map = new Map();
  for (const p of state?.players || []) {
    for (const h of [p.center, p.collab, ...(p.back || [])]) {
      if (h && h.uid != null) map.set(h.uid, h);
    }
  }
  return map;
}

/** state を完全独立コピーする（プレーン状態は高速 structuredClone、レガシー関数入りはグラフ保存クローン） */
function _cloneState(state) {
  try {
    return structuredClone(state);
  } catch {
    const cloned = _cloneStateGraph(state);
    const origByUid = _indexHolomemsByUid(state);
    // レガシーカードが modifier.match = (h) => h === chosen を保持している場合でも、
    // uid 経由でクローン上の対応ホロメンに一致するようラップする
    if (Array.isArray(cloned.modifiers)) {
      cloned.modifiers = cloned.modifiers.map((m) => {
        if (typeof m?.match !== 'function' || m.targetUid != null || m.targetUids) return m;
        const origMatch = m.match;
        return {
          ...m,
          match(h, zone, kind) {
            if (origMatch(h, zone, kind)) return true;
            if (h?.uid != null && origByUid.has(h.uid)) {
              return !!origMatch(origByUid.get(h.uid), zone, kind);
            }
            return false;
          },
        };
      });
    }
    return cloned;
  }
}

export class Engine {
  /**
   * @param {object} opts { decks: [gameDeck0, gameDeck1], seed, names, firstPlayer }
   */
  constructor(opts) {
    this.rng = createRng(opts.seed ?? 1);
    this.onChange = opts.onChange || (() => {});
    this.stepPauses = opts.stepPauses !== false;
    this.confirmOptionalEffects = opts.confirmOptionalEffects !== false;
    this.detailLog = opts.detailLog === true;
    this.cardLibrary = opts.cardLibrary || null;
    this.registry = opts.registry || new EffectRegistry();
    this.effects = new EffectSystem(this, this.registry);
    const names = opts.names || ['プレイヤー1', 'プレイヤー2'];
    const seenUids = new Set();
    this.state = {
      phase: 'setup',          // 'setup' | 'playing' | 'ended'
      players: [
        createPlayerState(names[0], opts.decks[0], 0, seenUids),
        createPlayerState(names[1], opts.decks[1], 1, seenUids),
      ],
      firstPlayer: opts.firstPlayer ?? null,
      turnPlayer: 0,
      turn: 0,
      step: null,
      pending: null,
      winner: null,
      lossReason: null,
      logs: [],
      detailLogs: [],
      modifiers: [],
      revealed: [],                 // 4.16 共有解決領域
      pendingTriggers: [],          // 10.6.3 統合自動能力待機キュー
      delayedTriggers: [],          // 10.8.5 時限誘発 (nextSelfPerfStart / nextOppPerfStart 等)
      extraTurnQueue: [],           // 5.26.2 追加ターン LIFO スタック
      lastReveal: null,
      fxEvents: [],
      _fxSeq: 0,
      perfUsed: { center: false, collab: false },
      perfUsedBy: { center: null, collab: null },
      pendingGameStartTriggers: [],
      knowledge: createKnowledgeState(),
      appliedIds: [],
      _nextHolomemUid: 1,
      _nextTriggerId: 1,
      _nextModTimestamp: 0,
    };
    this._setupQueue = [];
    this._revealSeq = 0;
    this._attackSeq = 0;
    this._fxSeq = 0;
    this._replayInfo = {
      seed: opts.seed ?? 1,
      firstPlayer: opts.firstPlayer ?? null,
      names,
      decks: (opts.decks || []).map(cloneGameDeck),
    };
  }

  // ============ 公開API ============

  flashReveal(card) {
    this.state.lastReveal = { card, seq: ++this._revealSeq };
  }

  /**
   * UI演出用イベントをリングバッファ（直近32件）に記録する。
   * payload は structuredClone 安全なプレーン値のみ渡すこと。
   */
  pushFxEvent(type, payload = {}) {
    const s = this.state;
    const seq = Math.max(this._fxSeq || 0, s._fxSeq || 0) + 1;
    this._fxSeq = seq;
    s._fxSeq = seq;
    const list = (s.fxEvents ||= []);
    const event = {
      seq,
      type,
      turn: s.turn,
      step: s.step,
      ...payload,
    };
    list.push(event);
    if (list.length > 32) list.splice(0, list.length - 32);
    return event;
  }

  log(msg) {
    this.state.logs.push(msg);
    if (this.detailLog) this.state.detailLogs.push(msg);
  }

  actions() {
    return this.state.pending ? this.state.pending.options : [];
  }

  start() { startGame(this); }

  apply(actionId) {
    const s = this.state;
    if (!s.pending) throw new Error('決定ポイントがありません');
    // 後方・一括互換: multiSelect 中に ID 配列が渡されたらまとめてトグル→確定する
    if (s.pending.multiSelect && Array.isArray(actionId)) {
      const pending = s.pending;
      const ms = pending.multiSelect;
      ms.selected = [];
      for (const id of actionId) {
        const opt = pending.options.find((o) => o.id === id && !o.confirm && o.id !== 'skip');
        if (!opt) continue;
        if (!ms.selected.includes(id) && ms.selected.length < ms.max) {
          this._applyMultiSelect(pending, opt);
        }
      }
      const confirmOpt = pending.options.find((o) => o.confirm || o.id === 'confirm');
      if (!confirmOpt) throw new Error('確定オプションがありません');
      s.appliedIds.push(...ms.selected, 'confirm');
      s.pending = null;
      this._execute(pending, confirmOpt);
      this._autoResolve();
      this.onChange();
      return;
    }
    const action = s.pending.options.find((o) => o.id === actionId)
      || (s.pending.type === 'chooseFirstPlayer' && actionId === 'random'
        ? { id: 'random', label: 'ランダム' }
        : null);
    if (!action) throw new Error(`不正なアクション: ${actionId}`);
    s.appliedIds.push(actionId);
    const pending = s.pending;
    s.pending = null;
    this._execute(pending, action);
    this._autoResolve();
    this.onChange();
  }

  concede(player) {
    this._setWinner(1 - player, LOSS_REASONS.CONCEDE, player);
    this.onChange();
  }

  /**
   * 独立したエンジン複製を返す (§4.4)。
   * - 非ジェネレータ決定ポイント（main / performance / attachCheer 等）は structuredClone ベースで高速複製
   * - ジェネレータ中断中（effectChoice かつ resume あり）は _replayInfo + appliedIds から安全に再構築
   * - RNG 内部状態も完全分離されるため、clone 後の操作は元エンジンを一切汚染しない
   */
  clone() {
    const s = this.state;
    if (s.pending?.resume && this._replayInfo?.decks?.length === 2) {
      const sim = new Engine({
        decks: this._replayInfo.decks.map(cloneGameDeck),
        seed: this._replayInfo.seed,
        names: this._replayInfo.names,
        firstPlayer: this._replayInfo.firstPlayer,
        registry: this.registry,
        cardLibrary: this.cardLibrary,
        stepPauses: this.stepPauses,
        confirmOptionalEffects: this.confirmOptionalEffects,
        detailLog: false,
        onChange: () => {},
      });
      sim.start();
      for (const id of s.appliedIds || []) {
        if (!sim.state.pending) break;
        sim.apply(id);
      }
      return sim;
    }

    const cloned = Object.create(Engine.prototype);
    cloned.state = _cloneState(s);
    cloned.rng = typeof this.rng?.clone === 'function'
      ? this.rng.clone()
      : createRng(this._replayInfo?.seed ?? 1);
    cloned.onChange = () => {};
    cloned.stepPauses = this.stepPauses;
    cloned.confirmOptionalEffects = this.confirmOptionalEffects;
    cloned.detailLog = false;
    cloned.cardLibrary = this.cardLibrary;
    cloned.registry = this.registry;
    cloned.effects = new EffectSystem(cloned, cloned.registry);
    cloned._setupQueue = _cloneState(this._setupQueue || []);
    cloned._revealSeq = this._revealSeq;
    cloned._attackSeq = this._attackSeq;
    cloned._fxSeq = this._fxSeq;
    cloned._replayInfo = this._replayInfo;
    return cloned;
  }

  /** 10.4.2.2 コスト不能ロールバック用スナップショット取得 */
  _captureCostSnapshot() {
    return {
      state: _cloneState(this.state),
      rngState: typeof this.rng?.getState === 'function' ? this.rng.getState() : null,
      rngClone: typeof this.rng?.clone === 'function' ? this.rng.clone() : null,
      setupQueue: _cloneState(this._setupQueue || []),
      revealSeq: this._revealSeq,
      attackSeq: this._attackSeq,
      fxSeq: this._fxSeq,
    };
  }

  /** 10.4.2.2 コスト不能ロールバック復元 */
  _restoreCostSnapshot(snap) {
    if (!snap) return;
    this.state = _cloneState(snap.state);
    if (snap.rngState != null && typeof this.rng?.setState === 'function') {
      this.rng.setState(snap.rngState);
    } else if (snap.rngClone) {
      this.rng = snap.rngClone.clone();
    }
    this._setupQueue = _cloneState(snap.setupQueue || []);
    this._revealSeq = snap.revealSeq;
    this._attackSeq = snap.attackSeq;
    this._fxSeq = snap.fxSeq ?? 0;
  }

  effectiveHp(holomem) {
    const ownerIdx = this.state.players.findIndex((p) => this._stageHolomems(p).includes(holomem));
    return (holomem.stack[0].hp ?? 0) + this.effects.hpBonus(holomem, ownerIdx);
  }

  queueExtraTurn(playerIdx) { queueExtraTurn(this, playerIdx); }

  // ============ 詳細ログ ============

  _detailSnapshot() {
    if (!this.detailLog) return;
    const s = this.state;
    const out = s.detailLogs;
    out.push(`──── 詳細状態（ターン${s.turn} / 手番:${s.players[s.turnPlayer]?.name}） ────`);
    for (const p of s.players) {
      const handTag = (c) => {
        if (c.kind === 'holomen') return `${c.name}〔${c.bloomLevel}〕`;
        if (c.kind === 'support') return `${c.name}〔${c.supportType || 'サポート'}${c.limited ? '/LIMITED' : ''}〕`;
        if (c.kind === 'cheer') return `${c.name}〔エール〕`;
        return `${c.name}〔${c.kind}〕`;
      };
      const hand = p.hand.map(handTag).join(', ') || '-';
      out.push(`[${p.name}] ライフ${p.life.length} 手札${p.hand.length}[${hand}] 山${p.deck.length} アーカイブ${p.archive.length} ホロパワー${p.holoPower.length} エール山${p.cheerDeck.length} 推し:${p.oshi?.name || '-'}`);
      for (const pos of this._stagePositions(p)) {
        const h = this._holomemAt(p, pos);
        const top = h.stack[0];
        const zone = pos.zone === 'center' ? 'センター' : pos.zone === 'collab' ? 'コラボ' : `バック${pos.index}`;
        const cheers = h.cheers.map((c) => c.color).join('') || '-';
        const att = h.attachments.map((a) => a.name).join(',') || '-';
        const eff = this.effectiveHp(h);
        out.push(`    ${zone}: ${top.name}〔${top.bloomLevel}〕HP${eff - h.damage}/${eff}(被${h.damage}) エール[${cheers}] 装着[${att}]${h.rested ? ' お休み' : ''}`);
      }
    }
    if (s.modifiers.length) out.push(`  継続効果: ${s.modifiers.map((m) => m.description || m.kind).join(' / ')}`);
  }

  // ============ 決定ポイント実行ディスパッチ ============

  _execute(pending, action) {
    if (executeSetupAction(this, pending, action)) return;
    const s = this.state;
    switch (pending.type) {
      case 'chooseCenter': {
        const p = s.players[pending.player];
        const h = p.back.splice(action.backIndex, 1)[0];
        p.center = h;
        this.log(`${p.name}: ${h.stack[0].name} をセンターへ移動`);
        if (pending.nextSpec) resolvePauseSpec(this, pending.nextSpec);
        else pending.next?.();
        break;
      }
      case 'attachCheer': {
        const p = s.players[pending.player];
        const h = this._holomemAt(p, action.pos);
        removeRevealed(s, p, pending.cheer);
        h.cheers.push(pending.cheer);
        this.log(`${p.name}: ${h.stack[0].name} に ${pending.cheer.name} を付けた`);
        this._dispatchCheerAttached(h);
        afterCheerAttach(this);
        break;
      }
      case 'attachLifeCheer': {
        const p = s.players[pending.player];
        const h = this._holomemAt(p, action.pos);
        removeRevealed(s, p, pending.cheer);
        h.cheers.push(pending.cheer);
        this._dispatchCheerAttached(h);
        p.lifeDamage--;
        this.log(`${p.name}: ライフ ${pending.cheer.name} を ${h.stack[0].name} に送った（残りライフ${p.life.length}）`);
        this._checkTiming(pending.resume);
        break;
      }
      case 'stepPause':
        if (pending.nextSpec) resolvePauseSpec(this, pending.nextSpec);
        else pending.next?.();
        break;
      case 'endOfTurnOshiSkill':
        pending.next?.(action.value);
        break;
      case 'effectChoice':
        if (pending.multiSelect) this._applyMultiSelect(pending, action);
        else pending.resume(action.value);
        break;
      case 'main':
        this._executeMainAction(action);
        break;
      case 'performance':
        this._executePerformanceAction(action);
        break;
      default:
        throw new Error(`未知の決定タイプ: ${pending.type}`);
    }
  }

  // ============ 状態照会・属性判定ヘルパー ============

  _targetHolomem(playerObj, target) {
    if (!target) return null;
    if (target.zone === 'back') return playerObj.back[target.index] || null;
    return playerObj[target.zone] || null;
  }

  _zoneOf(holomem) {
    for (const p of this.state.players) {
      if (p.center === holomem) return 'center';
      if (p.collab === holomem) return 'collab';
      if (p.back.includes(holomem)) return 'back';
    }
    return null;
  }

  _isTreatedAllColors(holomem) { return this.effects.isTreatedAllColors(holomem); }
  _hasBloomLevel(cardOrHolomem, lv) { return this.effects.hasBloomLevel(cardOrHolomem, lv); }
  _nameIs(card, name) { return !!card && (card.name === name || (card.nameAliases || []).includes(name)); }
  _hasColorCard(card, color) {
    const c = card?.color || '';
    if (color === '無色') return c.includes('無色');
    return c.includes(color);
  }
  _hasColor(holomem, color) {
    const c = holomem.stack[0].color || '';
    if (color === '無色') return c.includes('無色');
    return this._isTreatedAllColors(holomem) || c.includes(color);
  }

  _oshiStage(ownerIdx) {
    const oshi = this.state.players[ownerIdx]?.oshi;
    return oshi ? this.registry.get(oshi.number)?.oshiStageSkill || null : null;
  }

  _rollDieFor(ownerIdx, batchSize = undefined, { applyFixed = true, sourceCard = null, sourceHolomem = null } = {}) {
    const value = rollDie(this.rng);
    return applyFixed ? this._applyDiceFixed(ownerIdx, value, batchSize, { sourceCard, sourceHolomem }) : value;
  }

  _applyDiceFixed(ownerIdx, value, batchSize = undefined, { sourceCard = null, sourceHolomem = null } = {}) {
    const rollerCard = sourceCard || (sourceHolomem && sourceHolomem.stack?.[0]) || null;
    const fixed = this.state.modifiers.find(
      (m) => m.kind === 'diceFixed' && m.ownerIdx === ownerIdx && !m.used
        && (m.fromTurn == null || this.state.turn >= m.fromTurn)
        && (m.batchOf == null || m.batchOf === batchSize)
        && (!m.match || m.match(rollerCard, sourceHolomem, this)));
    if (fixed) {
      value = fixed.value;
      if (fixed.once) fixed.used = true;
    }
    return value;
  }

  _dispatchCheerAttached(holomem) {
    for (const att of [...holomem.attachments]) {
      const fn = this.registry.get(att.number)?.attached?.onCheerAttached;
      if (fn) fn(holomem, this, att);
    }
  }

  _markSpOshiSkillUsed(p, text = '') {
    p.usedSpOshiSkillThisGame = true;
    p.spOshiSkillUsedInfo = { turn: this.state.turn, oshiNumber: p.oshi?.number || null, text };
  }

  _dispatchDamageReceivedForced(target, meta = {}) {
    const ownerIdx = this.state.players.findIndex((p) => this._stageHolomems(p).includes(target));
    if (ownerIdx < 0 || ownerIdx === this.state.turnPlayer) return;
    for (const att of [...target.attachments]) {
      const adef = this.registry.get(att.number);
      const fn = adef?.attached?.onDamageReceivedForced;
      if (fn) fn(target, this, att, ownerIdx);
      if (meta.kind === 'arts') {
        const artDmgTrig = adef?.triggers?.onArtsDamageReceived || adef?.attached?.onArtsDamageReceived;
        if (artDmgTrig) {
          enqueueTrigger(this, {
            ownerIdx,
            run: (ctx) => artDmgTrig(ctx, meta),
            label: `${att.name}: onArtsDamageReceived`,
            opts: { playerIdx: ownerIdx, sourceCard: att, sourceHolomem: target, effectCategory: 'attach', effectTitle: 'アーツダメージを受けた時' },
          });
        }
      }
    }
    const selfDef = this.registry.get(target.stack[0].number);
    if (selfDef?.onDamageReceivedForced) selfDef.onDamageReceivedForced(target, this, ownerIdx);
    if (meta.kind === 'arts' && selfDef?.triggers?.onArtsDamageReceived) {
      enqueueTrigger(this, {
        ownerIdx,
        run: (ctx) => selfDef.triggers.onArtsDamageReceived(ctx, meta),
        label: `${target.stack[0].name}: onArtsDamageReceived`,
        opts: { playerIdx: ownerIdx, sourceCard: target.stack[0], sourceHolomem: target, effectCategory: 'gift', effectTitle: 'アーツダメージを受けた時' },
      });
    }
  }

  /**
   * 受け手の「ダメージ免疫・単発閾値・軽減/増加」を適用した最終ダメージ。
   */
  _applyDamageReceived(targetHolomem, dmg, kind = 'arts', attacker = null, opts = {}) {
    const zone = this._zoneOf(targetHolomem);
    const ignoreReduction = !!opts.ignoreReduction;

    // Layer 2: 正式化されたダメージ免疫 (damageImmune)
    const imm = this.effects.damageImmuneInfo(targetHolomem, zone, kind, attacker);
    if (imm.immune && !(ignoreReduction && imm.ignoreByNoReduce)) {
      this.effects.consumeOnceDamageReceivedMods(targetHolomem, zone, kind);
      this.log(`ダメージ無効: ${dmg} → 0（${imm.reason}）`);
      return 0;
    }

    // 単発ダメージ閾値無効化 (hBP09-088 / hBP10-010)
    const thr = this.effects.isBlockedBySingleHitThreshold(targetHolomem, dmg, zone, kind, attacker);
    if (thr.blocked && !ignoreReduction) {
      this.effects.consumeOnceDamageReceivedMods(targetHolomem, zone, kind);
      this.log(`単発ダメージ無効: ${dmg} → 0（${thr.reason}）`);
      return 0;
    }

    // Layer 4: 受けるダメージ修正 (damageReceivedDelta)
    let delta = this.effects.damageReceivedDelta(targetHolomem, zone, kind, attacker);
    this.effects.consumeOnceDamageReceivedMods(targetHolomem, zone, kind);
    if (ignoreReduction && delta < 0) delta = 0;
    if (delta === 0) return dmg;
    const adjusted = Math.max(0, dmg + delta);
    if (adjusted !== dmg) {
      this.log(`受けるダメージ修正: ${dmg} → ${adjusted}（${delta > 0 ? '+' : ''}${delta}）`);
    }
    return adjusted;
  }

  _createHolomem(card, turn) { return createHolomem(card, turn, this.state); }
  _effectContext(playerIdx, opts = {}) { return new EffectContext(this, playerIdx, opts); }
  _shuffle(arr) { shuffle(arr, this.rng); }

  _autoResolve() {
    while (this.state.pending && this.state.pending.auto && this.state.pending.options.length === 1) {
      const pending = this.state.pending;
      this.state.pending = null;
      this._execute(pending, pending.options[0]);
    }
  }

  _drawCards(p, n) {
    const drawn = [];
    for (let i = 0; i < n && p.deck.length > 0; i++) {
      const card = p.deck.shift();
      p.hand.push(card);
      drawn.push(card);
    }
    if (drawn.length > 0 && this.state.knowledge) {
      const ownerIdx = this.state.players.indexOf(p);
      if (ownerIdx >= 0) {
        KnowledgeTracker.notifyDraw(this.state.knowledge, {
          ownerIdx,
          cards: drawn,
          fromBottom: false,
          oppHandLength: p.hand.length,
        });
      }
    }
    return drawn;
  }

  _stageHolomems(p) { return [p.center, p.collab, ...p.back].filter(Boolean); }
  _stageCount(p) { return this._stageHolomems(p).length; }
  _stagePositions(p) {
    const out = [];
    if (p.center) out.push({ zone: 'center', index: 0 });
    if (p.collab) out.push({ zone: 'collab', index: 0 });
    p.back.forEach((_, i) => out.push({ zone: 'back', index: i }));
    return out;
  }
  _holomemAt(p, pos) {
    if (pos.zone === 'center') return p.center;
    if (pos.zone === 'collab') return p.collab;
    return p.back[pos.index];
  }
  _removeHolomem(p, pos) {
    if (pos.zone === 'center') p.center = null;
    else if (pos.zone === 'collab') p.collab = null;
    else p.back.splice(pos.index, 1);
  }

  // ============ 分割モジュールへの委譲 ============

  _buildSetupQueue(first) { return buildSetupQueue(first); }
  _advanceSetup() { return advanceSetup(this); }
  _makePenaltyPending(playerIdx, remaining) { return makePenaltyPending(this, playerIdx, remaining); }
  _makePlacementBackPending(playerIdx) { return makePlacementBackPending(this, playerIdx); }
  _runMulligan() { return runMulligan(this); }
  _finishSetup() { return finishSetup(this); }
  _runGameStartAbilities(done) { return runGameStartAbilities(this, done); }

  _startTurn(playerIdx) { return startTurn(this, playerIdx); }
  _pause(next) { return pause(this, next); }
  _resetStep() { return resetStep(this); }
  _queueCenterRefill(p, next) { return queueCenterRefill(this, p, next); }
  _drawStep() { return drawStep(this); }
  _cheerStep() { return cheerStep(this); }
  _dispatchStepStart(key, after) { return dispatchStepBoundary(this, key, after); }
  _dispatchStepBoundary(key, after, extraCtx) { return dispatchStepBoundary(this, key, after, extraCtx); }
  _endStep() { return endStep(this); }
  _endStepAfterStart(p) { return endStepAfterStart(this, p); }
  _runEndOfTurnEffects(done) { return runEndOfTurnEffects(this, done); }
  _offerEndOfTurnOshiSkill(done) { return offerEndOfTurnOshiSkill(this, done); }

  _mainStep() { return mainStep(this); }
  _queueMainPending() { return queueMainPending(this); }
  _mainActions() { return mainActions(this); }
  _executeMainAction(action) { return executeMainAction(this, action); }
  _canBloom(h, card, opts) { return canBloom(this, h, card, opts); }
  _bloomNameMatches(baseTop, card) { return bloomNameMatches(baseTop, card); }
  _canBloomIgnoreName(h, card, opts) { return canBloomIgnoreName(this, h, card, opts); }
  _holomemSkipsRestOnReset(h, ownerIdx) { return holomemSkipsRestOnReset(this, h, ownerIdx); }
  _oshiSkillCap(ownerIdx) { return oshiSkillCap(this, ownerIdx); }
  _limitedCap(ownerIdx) { return limitedCap(this, ownerIdx); }
  _isFirstTurnGoingFirst(playerIdx) { return isFirstTurnGoingFirst(this, playerIdx); }
  _canPlaySupportCard(playerIdx, card, opts) { return canPlaySupportCard(this, playerIdx, card, opts); }
  _canAttachSupport(h, card) { return canAttachSupport(this, h, card); }

  _performanceStep() { return performanceStep(this); }
  _queuePerformancePending() { return queuePerformancePending(this); }
  _performanceActions() { return performanceActions(this); }
  _executePerformanceAction(action) { return executePerformanceAction(this, action); }
  _higherFormArts(card) { return higherFormArts(this, card); }
  _artEffectiveDamage(h, art, ownerIdx, defenderColor, targetHolomem) { return artEffectiveDamage(this, h, art, ownerIdx, defenderColor, targetHolomem); }
  _artDamageNotReduced(h, artDef, runCtx, target) { return artDamageNotReduced(this, h, artDef, runCtx, target); }

  _enqueueTrigger(entry) { return enqueueTrigger(this, entry); }
  _enqueueOnArchivedFromHoloPower(ownerIdx, cards) { return enqueueOnArchivedFromHoloPower(this, ownerIdx, cards); }
  _enqueueSupportArchived(ownerIdx, card) { return enqueueSupportArchived(this, ownerIdx, card); }
  _checkTiming(resume) { return checkTiming(this, resume); }
  _processDown(p, pos, next) { return processDown(this, p, pos, next); }
  _dispatchOshiSkillUsed(ownerIdx, skill, after) { return dispatchOshiSkillUsed(this, ownerIdx, skill, after); }
  _offerTimingOshiSkills(skillKey, ownerIdx, attackInfo, after) { return offerTimingOshiSkills(this, skillKey, ownerIdx, attackInfo, after); }
  _collectDamageResponders(target, kind, defIdx) { return collectDamageResponders(this, target, kind, defIdx); }
  _offerDamageOshiSkill(target, dmg, after, kind, opts) { return offerDamageOshiSkill(this, target, dmg, after, kind, opts); }
  *_cheerArchiveBatchGen(runCtx) { return yield* cheerArchiveBatchGen(this, runCtx); }
  *_replaceAttachArchiveGen(p, h, pos) { return yield* replaceAttachArchiveGen(this, p, h, pos); }
  _notifySourceDown(sourceHolomem, ownerIdx, downedList) { return notifySourceDown(this, sourceHolomem, ownerIdx, downedList); }
  _setWinner(winnerIdx, reason, loserIdx) { return setWinner(this, winnerIdx, reason, loserIdx); }

  _effectiveOshiCost(skill, ownerIdx) { return effectiveOshiCost(this, skill, ownerIdx); }
  _effectiveArtCost(holomem, cost, ownerIdx) { return effectiveArtCost(this, holomem, cost, ownerIdx); }
  _effectiveBatonCost(holomem, cost, ownerIdx) { return effectiveBatonCost(this, holomem, cost, ownerIdx); }
  _applyCostReduction(out, red) { return applyCostReduction(out, red); }
  _artCostAllColorless(holomem, ownerIdx) { return artCostAllColorless(this, holomem, ownerIdx); }
  _artCheerPool(h) { return artCheerPool(this, h); }
  _cheerEffectiveColors(h, cheer, ownerIdx) { return cheerEffectiveColors(this, h, cheer, ownerIdx); }
  _cheerCountValue(h, ownerIdx) { return cheerCountValue(this, h, ownerIdx); }
  _canPayCheers(cheers, cost, holomem, ownerIdx) { return canPayCheers(this, cheers, cost, holomem, ownerIdx); }
  _canPayArtCost(h, cost, ownerIdx) { return canPayArtCost(this, h, cost, ownerIdx); }

  _runEffect(effectDef, ctxOpts, after) { return runEffect(this, effectDef, ctxOpts, after); }
  _applyMultiSelect(pending, action) { return applyMultiSelect(this, pending, action); }
  _stepEffect(gen, input, after) { return stepEffect(this, gen, input, after); }
  _runOrderedTriggers(runners, ownerIdx, after) { return runOrderedTriggers(this, runners, ownerIdx, after); }
}
