/**
 * 不完全情報決定化・勝率予測モンテカルロ先読みAI（Phase 5-AIコア / 設計書 第4章 §4.4–§4.6）
 *
 * 刷新内容:
 *   1. 完全フェア決定化（determinizeEngine）を既定化（opts.determinize !== false）。
 *      相手の非公開手札・山札・ホロパワー・ライフ・エール山・未来RNGを一切覗かず、
 *      KnowledgeTracker（既知固定）＋ BeliefState（残りデッキ予測サンプリング）から
 *      独立シミュレーションワールドを生成して先読みを行う。
 *   2. 終端評価を期待勝率 winProb ∈ [0, 1]（勝=1.0 / 引分=0.5 / 負=0.0、未決着は
 *      evaluateState のシグモイド変換）で統一。
 *   3. 2段階逐次絞り込み（Sequential Halving）: 候補が多い局面で前半標本で全候補を評価し、
 *      上位半数に後半標本を集中投下する（Master 既定 ON）。
 *   4. Common Random Numbers (CRN): 標本 k ごとに決定化ベースワールドを1回だけ生成して
 *      全候補へ複製共有（比較分散の低減 ＋ 計算量大幅削減）。
 *   5. 難易度4段階プリセット（AI_DIFFICULTIES / createAIForDifficulty）を提供。
 *
 * 後方互換:
 *   - new LookaheadAI(playerIdx, opts) / choose(engine) のシグネチャは100%維持。
 *   - opts.determinize === false を明示した場合のみ旧 reconstruct() 再生経路を利用可能。
 */

import { HeuristicAI } from './heuristic.js';
import { WIN_PROB_SCALE } from './evaluate.js';
import { reconstruct, runRollout } from './rollout.js';
import { determinizeEngine, buildBeliefForViewer, hashInts } from './determinize.js';
import { scoreOptions, isDevelopSupport, isFreePlaySupport } from './score.js';
import { gamePlanOf } from './gameplan.js';
import { createRng } from '../rng.js';

// 期待勝率が「ほぼ互角」とみなす差（この範囲内の候補はヒューリスティック事前評価で優劣を割る）
const WIN_PROB_TIE_EPS = 0.025;
// 生スコアベース比較用の互換定数
const ROLLOUT_TIE_EPS = 30;
// 通常系モードの微小ノイズ時、最善から大きく劣る手は避ける幅
const NOISE_BAND_WIN_PROB = 0.12;
// ブラウザ応答性確保のための既定時計取得
const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function'
  ? performance.now()
  : Date.now());

/** 難易度4段階プリセット（設計書 §4.6） */
export const AI_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    id: 'easy',
    label: '初級（Easy）',
    mode: 'heuristic',
    determinize: false,
    useKnowledge: false,
    useBelief: false,
    samples: 0,
    turns: 0,
    sequentialHalving: false,
    noiseTemperature: 22,
    maxTimeMs: 0,
  }),
  normal: Object.freeze({
    id: 'normal',
    label: '中級（Normal）',
    mode: 'lookahead',
    determinize: true,
    useKnowledge: true,
    useBelief: true,
    samples: 4,
    turns: 2,
    sequentialHalving: false,
    noiseTemperature: 0.03,
    maxTimeMs: 800,
  }),
  hard: Object.freeze({
    id: 'hard',
    label: '上級（Hard）',
    mode: 'lookahead',
    determinize: true,
    useKnowledge: true,
    useBelief: true,
    samples: 10,
    turns: 2,
    sequentialHalving: false,
    noiseTemperature: 0,
    maxTimeMs: 1200,
  }),
  master: Object.freeze({
    id: 'master',
    label: '最強（Master）',
    mode: 'lookahead',
    determinize: true,
    useKnowledge: true,
    useBelief: true,
    samples: 20,
    turns: 3,
    sequentialHalving: true,
    noiseTemperature: 0,
    maxTimeMs: 1500,
  }),
});

/** 難易度文字列を正規化してプリセットを返す */
function resolvePreset(difficulty) {
  if (!difficulty) return null;
  const key = String(difficulty).trim().toLowerCase();
  return AI_DIFFICULTIES[key] || null;
}

/**
 * 指定難易度の AI インスタンスを生成するファクトリ（§4.6）。
 * @param {number} playerIdx
 * @param {'easy'|'normal'|'hard'|'master'} [difficulty='normal']
 * @param {object} [opts] プリセットの上書きオプション（seed, maxTimeMs, belief, cardLibrary 等）
 */
export function createAIForDifficulty(playerIdx, difficulty = 'normal', opts = {}) {
  const preset = resolvePreset(difficulty) || AI_DIFFICULTIES.normal;
  if (preset.mode === 'heuristic') {
    return new HeuristicAI(playerIdx, {
      noiseTemperature: opts.noiseTemperature != null ? opts.noiseTemperature : preset.noiseTemperature,
      seed: opts.seed,
      rng: opts.rng,
    });
  }
  return new LookaheadAI(playerIdx, { ...opts, difficulty: preset.id });
}

/** 候補群からソフトマックス選択（Normal モード等の微小ノイズ用・シード付き決定論） */
function softmaxSelectWinProb(candidates, maxWinProb, temperature, rng) {
  const band = candidates.filter((c) => c.winProb >= maxWinProb - NOISE_BAND_WIN_PROB);
  const pool = band.length > 0 ? band : candidates;
  if (pool.length <= 1) return pool[0]?.id ?? null;
  const exps = pool.map((c) => Math.exp(Math.max(-30, (c.winProb - maxWinProb) / temperature)));
  const sum = exps.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return pool[0].id;
  let r = rng() * sum;
  for (let i = 0; i < pool.length; i++) {
    r -= exps[i];
    if (r <= 0) return pool[i].id;
  }
  return pool[pool.length - 1].id;
}

/** 統計配列から最善候補を選定（期待勝率優先 → 近接時は事前評価 prior → 生スコア） */
function pickBestEntry(entries, useWinProb = true) {
  if (entries.length === 0) return null;
  const eps = useWinProb ? WIN_PROB_TIE_EPS : ROLLOUT_TIE_EPS;
  const metric = (e) => (useWinProb ? e.winProb : e.score);
  const maxM = Math.max(...entries.map(metric));
  if (!Number.isFinite(maxM)) return null;
  let best = null;
  for (const e of entries) {
    if (metric(e) < maxM - eps) continue;
    if (
      !best
      || e.prior > best.prior
      || (e.prior === best.prior && metric(e) > metric(best))
      || (e.prior === best.prior && metric(e) === metric(best) && e.score > best.score)
    ) {
      best = e;
    }
  }
  return best;
}

export class LookaheadAI {
  constructor(playerIdx, opts = {}) {
    this.playerIdx = playerIdx;
    const preset = resolvePreset(opts.difficulty);
    this.difficulty = preset ? preset.id : (opts.difficulty || null);

    const isEasyHeuristic = preset?.mode === 'heuristic';
    this.fallback = new HeuristicAI(playerIdx, isEasyHeuristic
      ? { noiseTemperature: opts.noiseTemperature ?? preset.noiseTemperature, seed: opts.seed }
      : {});
    this._easyOnly = isEasyHeuristic;

    this.maxRolloutMoves = opts.maxRolloutMoves || 80;
    this.turns = Math.max(1, opts.turns ?? opts.depth ?? (preset ? preset.turns : 1));
    const defaultSamples = preset ? preset.samples : (this.turns >= 2 ? 5 : 1);
    this.samples = Math.max(1, opts.samples != null ? opts.samples : defaultSamples);

    this.determinize = opts.determinize != null ? !!opts.determinize : (preset ? preset.determinize : true);
    this.useKnowledge = opts.useKnowledge != null ? !!opts.useKnowledge : (preset ? preset.useKnowledge : true);
    this.useBelief = opts.useBelief != null ? !!opts.useBelief : (preset ? preset.useBelief : true);
    this.sequentialHalving = opts.sequentialHalving != null
      ? !!opts.sequentialHalving
      : (preset ? preset.sequentialHalving : false);
    this.noiseTemperature = Math.max(0, Number(opts.noiseTemperature ?? (preset ? preset.noiseTemperature : 0)) || 0);
    this.maxTimeMs = Math.max(0, Number(opts.maxTimeMs ?? (preset ? preset.maxTimeMs : 0)) || 0);
    this.winProbScale = opts.winProbScale ?? WIN_PROB_SCALE;
    this.useWinProb = opts.useWinProb !== false;
    this.baseSeed = opts.seed != null ? (opts.seed >>> 0) : 0x5f3759df;
    this.cardLibrary = opts.cardLibrary || null;
    this.belief = opts.belief || null;

    this._cachedBelief = null;
    this._cachedBeliefLib = null;
  }

  /** 公開情報と knowledge だけから BeliefState を再利用取得（外部 belief 指定時は尊重） */
  _resolveBelief(engine) {
    if (!this.useBelief) return null;
    if (this.belief) {
      buildBeliefForViewer(engine, this.playerIdx, {
        belief: this.belief,
        useKnowledge: this.useKnowledge,
        syncBelief: true,
      });
      return this.belief;
    }
    const lib = this.cardLibrary || engine.cardLibrary || null;
    if (!lib) return null;
    if (this._cachedBelief && this._cachedBeliefLib === lib) {
      buildBeliefForViewer(engine, this.playerIdx, {
        belief: this._cachedBelief,
        useKnowledge: this.useKnowledge,
        syncBelief: true,
      });
      return this._cachedBelief;
    }
    this._cachedBelief = buildBeliefForViewer(engine, this.playerIdx, {
      cardLibrary: lib,
      useKnowledge: this.useKnowledge,
    });
    this._cachedBeliefLib = lib;
    return this._cachedBelief;
  }

  /** 決定ポイント固有の決定論シード（engine.rng に一切依存しない） */
  _decisionSeed(engine, pending) {
    const s = engine.state;
    const typeTag = pending.type === 'main' ? 1 : pending.type === 'performance' ? 2 : 3;
    return hashInts(
      this.baseSeed,
      this.playerIdx,
      s.turn || 0,
      s.appliedIds?.length || 0,
      typeTag,
      pending.options?.length || 0,
    );
  }

  choose(engine) {
    const s = engine.state;
    const pending = s.pending;
    if (!pending) return null;
    if (this._easyOnly) return this.fallback.choose(engine);

    const isLookaheadStep = (pending.type === 'main' || pending.type === 'performance' || pending.type === 'attachCheer')
      && pending.player === this.playerIdx;
    if (!isLookaheadStep) {
      return this.fallback.choose(engine);
    }

    const cands = pending.options;
    if (!cands || cands.length === 0) return null;
    if (cands.length === 1) return cands[0].id;

    // 無条件で正しい発展手（自分の手札・山札枚数のみ参照＝完全フェア）
    if (pending.type === 'main') {
      const me = s.players[this.playerIdx];
      const hasTacticalLimited = cands.some((o) => o.kind === 'support' && me.hand[o.handIndex]?.limited
        && !isFreePlaySupport(engine, me.hand[o.handIndex]));
      const freeDraw = cands.find((o) => {
        if (o.kind !== 'support') return false;
        const c = me.hand[o.handIndex];
        if (!c || !isFreePlaySupport(engine, c)) return false;
        if (c.limited && hasTacticalLimited) return false;
        return true;
      });
      if (freeDraw && me.deck.length > 8) return freeDraw.id;
      const devSup = cands.find((o) => o.kind === 'support' && me.hand[o.handIndex] && isDevelopSupport(engine, me.hand[o.handIndex]));
      if (devSup) return devSup.id;
      const place = cands.find((o) => o.kind === 'place');
      if (place) return place.id;
    }

    // 事前評価 prior（フェア版 scoreOptions）
    let hscores = {};
    try { hscores = scoreOptions(engine, this.playerIdx, pending) || {}; } catch { hscores = {}; }

    let pool = cands;
    if (pending.type === 'main') {
      const filtered = cands.filter((o) => !(o.kind === 'baton' && (hscores[o.id] ?? 0) < 0));
      if (filtered.length > 0) pool = filtered;
    }
    if (pending.type === 'attachCheer') {
      const noCheer = gamePlanOf(engine, this.playerIdx).profile?.noCheerNames;
      if (noCheer?.length) {
        const me = s.players[this.playerIdx];
        const filtered = cands.filter((o) => {
          const h = o.pos ? engine._holomemAt(me, o.pos) : null;
          return !h || !noCheer.includes(h.stack[0].name);
        });
        if (filtered.length > 0) pool = filtered;
      }
    }
    if (pool.length === 1) return pool[0].id;

    // 決定化用 BeliefState を決定ポイント先頭で1回だけ同期
    const belief = this.determinize ? this._resolveBelief(engine) : null;
    const lib = this.cardLibrary || engine.cardLibrary || null;
    const evalOpts = { belief, cardLibrary: lib, useBelief: this.useBelief };
    const decisionSeed = this._decisionSeed(engine, pending);
    const startMs = this.maxTimeMs > 0 ? nowMs() : 0;

    // 各候補の集計器
    const stats = new Map();
    for (const opt of pool) {
      stats.set(opt.id, {
        opt,
        id: opt.id,
        prior: Number.isFinite(hscores[opt.id]) ? hscores[opt.id] : 0,
        winProbSum: 0,
        scoreSum: 0,
        count: 0,
      });
    }

    const useHalving = this.sequentialHalving && pool.length >= 3 && this.samples >= 4;
    const stage1Samples = useHalving ? Math.max(2, Math.floor(this.samples / 2)) : this.samples;

    // 1標本 k を指定候補リスト全件に同一ベースワールド（CRN）で実行
    const runSampleRound = (targetList, k) => {
      const worldSeed = hashInts(decisionSeed, k, 0x9e3779b9);
      let baseWorld = null;
      const canShareBaseWorld = this.determinize && !engine.state.pending?.resume;
      if (canShareBaseWorld) {
        baseWorld = determinizeEngine(engine, this.playerIdx, {
          belief,
          cardLibrary: lib,
          rng: createRng(worldSeed),
          useKnowledge: this.useKnowledge,
        });
      }
      const rolloutSeedBase = hashInts(decisionSeed, k, 0x85ebca6b);
      const simRngSeed = hashInts(decisionSeed, k, 0xc2b2ae35);
      const useStochasticRollout = this.samples > 1 && k > 0;

      for (const st of targetList) {
        let sim;
        if (baseWorld) {
          sim = baseWorld.clone();
          sim.rng = createRng(simRngSeed);
          sim._replayInfo = null;
        } else if (this.determinize) {
          sim = determinizeEngine(engine, this.playerIdx, {
            belief,
            cardLibrary: lib,
            rng: createRng(worldSeed),
            useKnowledge: this.useKnowledge,
          });
        } else {
          sim = reconstruct(engine);
        }

        const res = runRollout(sim, this.playerIdx, st.id, {
          turns: this.turns,
          maxRolloutMoves: this.maxRolloutMoves,
          rng: useStochasticRollout ? createRng(rolloutSeedBase) : null,
          winProbScale: this.winProbScale,
          evalOpts,
        });

        if (Number.isFinite(res.winProb) && Number.isFinite(res.score)) {
          st.winProbSum += res.winProb;
          st.scoreSum += res.score;
          st.count += 1;
        }
      }
    };

    const toEntries = (list) => list.map((st) => ({
      id: st.id,
      prior: st.prior,
      count: st.count,
      winProb: st.count > 0 ? st.winProbSum / st.count : -Infinity,
      score: st.count > 0 ? st.scoreSum / st.count : -Infinity,
    }));

    // Stage 1: 全候補へ均等に CRN 標本を投下（時間上限チェックは1標本以上完了後のラウンド境界のみ）
    let activeList = pool.map((o) => stats.get(o.id));
    let completedK = 0;
    for (let k = 0; k < stage1Samples; k++) {
      if (k > 0 && this.maxTimeMs > 0 && (nowMs() - startMs) >= this.maxTimeMs) break;
      runSampleRound(activeList, k);
      completedK = k + 1;
    }

    // Stage 2 (Sequential Halving): 上位半数の候補へ残りの標本を集中投下
    if (useHalving && completedK >= stage1Samples && completedK < this.samples) {
      const stage1Ranked = toEntries(activeList).sort((a, b) => (
        (this.useWinProb ? (b.winProb - a.winProb) : (b.score - a.score))
        || (b.prior - a.prior)
        || (b.score - a.score)
      ));
      const keepCount = Math.max(2, Math.ceil(activeList.length / 2));
      const keepIds = new Set(stage1Ranked.slice(0, keepCount).map((e) => e.id));
      activeList = activeList.filter((st) => keepIds.has(st.id));

      for (let k = completedK; k < this.samples; k++) {
        if (this.maxTimeMs > 0 && (nowMs() - startMs) >= this.maxTimeMs) break;
        runSampleRound(activeList, k);
      }
    }

    const entries = toEntries(activeList).filter((e) => e.count > 0);
    if (entries.length === 0) return this.fallback.choose(engine);

    if (this.noiseTemperature > 0 && this.useWinProb) {
      const maxWP = Math.max(...entries.map((e) => e.winProb));
      if (Number.isFinite(maxWP)) {
        const noiseRng = createRng(hashInts(decisionSeed, 0x27d4eb2d));
        const picked = softmaxSelectWinProb(entries, maxWP, this.noiseTemperature, noiseRng);
        if (picked != null) return picked;
      }
    }

    const best = pickBestEntry(entries, this.useWinProb);
    return best ? best.id : this.fallback.choose(engine);
  }

  /**
   * 単一候補のロールアウト評価（診断・後方互換用）。
   * determinize === true の場合は完全フェア決定化盤面で実行する。
   */
  _rolloutValue(engine, candidateId, rng = null) {
    let sim;
    let belief = null;
    const lib = this.cardLibrary || engine.cardLibrary || null;
    if (this.determinize) {
      belief = this._resolveBelief(engine);
      const wSeed = rng ? hashInts(this.baseSeed, Math.floor(rng() * 0x7fffffff)) : this.baseSeed;
      sim = determinizeEngine(engine, this.playerIdx, {
        belief,
        cardLibrary: lib,
        rng: createRng(wSeed),
        useKnowledge: this.useKnowledge,
      });
    } else {
      sim = reconstruct(engine);
    }
    const res = runRollout(sim, this.playerIdx, candidateId, {
      turns: this.turns,
      maxRolloutMoves: this.maxRolloutMoves,
      rng,
      winProbScale: this.winProbScale,
      evalOpts: { belief, cardLibrary: lib, useBelief: this.useBelief },
    });
    return this.useWinProb ? res.winProb : res.score;
  }
}
