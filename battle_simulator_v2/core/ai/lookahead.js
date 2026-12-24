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
import { WIN_PROB_SCALE, buildBeliefThreatSummary } from './evaluate.js';
import { reconstruct, runRollout, finishRollout } from './rollout.js';
import { determinizeEngine, buildBeliefForViewer, hashInts } from './determinize.js';
import {
  scoreOptions,
  isDevelopSupport,
  isFreePlaySupport,
  isNonLimitedLookSearchSupport,
  isRefreshSupport,
  evaluateRefreshSupport,
  isHandDiscardAmmoForReadyArt,
  scorePlaceDebut,
  isOshiSkillSkipped,
  findHandLimitLockoutIds,
  findHandLimitLockoutMap,
} from './score.js';
import { gamePlanOf } from './gameplan.js';
import { createRng } from '../rng.js';
import { limitedCap } from '../rules/actions.js';

// 期待勝率が「ほぼ互角」とみなす差（この範囲内のみ極小 prior タイブレークを使う）
const WIN_PROB_TIE_EPS = 0.006;
// リソース消費行動（oshiSkill / baton）が pass を上回るために必要な最小勝率改善幅
const PASS_SAFETY_MARGIN = 0.005;
// コラボ（次ターンお休み＋2面被弾リスク）が pass を上回るために必要な最小勝率改善幅
const COLLAB_SAFETY_MARGIN = 0.015;
// 生スコアベース比較用の互換定数
const ROLLOUT_TIE_EPS = 30;
// 通常系モードの微小ノイズ時、最善から大きく劣る手は避ける幅
const NOISE_BAND_WIN_PROB = 0.12;
// ブラウザ応答性確保のための既定時計取得
const MAX_TREE_BRANCH_MAIN = 6;
const MAX_TREE_BRANCH_EFFECT = 4;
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
    treeSearch: false,
    lookaheadEffectChoice: false,
    lookaheadLifeCheer: false,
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
    treeSearch: false,
    lookaheadEffectChoice: false,
    lookaheadLifeCheer: false,
    noiseTemperature: 0.03,
    maxTimeMs: 500,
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
    treeSearch: true,
    lookaheadEffectChoice: true,
    lookaheadLifeCheer: true,
    noiseTemperature: 0,
    maxTimeMs: 1000,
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
    treeSearch: true,
    lookaheadEffectChoice: true,
    lookaheadLifeCheer: true,
    noiseTemperature: 0,
    maxTimeMs: 1400,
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

/** リソース消費・不可逆系行動か（pass と勝率ほぼ同等なら pass を優先） */
function isResourceCostOpt(opt) {
  return !!opt && (opt.kind === 'oshiSkill' || opt.kind === 'baton' || opt.kind === 'collab');
}

/** 統計配列から最善候補を選定（winProb 平均最優先 → リソース消費の pass 優先 → 極小 prior タイブレーク） */
function pickBestEntry(entries, useWinProb = true) {
  if (entries.length === 0) return null;
  if (!useWinProb) {
    const maxM = Math.max(...entries.map((e) => e.score));
    if (!Number.isFinite(maxM)) return null;
    let best = null;
    for (const e of entries) {
      if (e.score < maxM - ROLLOUT_TIE_EPS) continue;
      if (!best || e.prior > best.prior || (e.prior === best.prior && e.score > best.score)) best = e;
    }
    return best;
  }

  const maxWP = Math.max(...entries.map((e) => e.winProb));
  if (!Number.isFinite(maxWP)) return null;

  const passEntry = entries.find((e) => e.opt?.kind === 'pass' || e.id === 'pass');
  // pass に対して実質勝率改善が無いリソース消費行動（oshiSkill/baton/collab）を抑制
  const eligible = passEntry
    ? entries.filter((e) => {
      if (e === passEntry) return true;
      if (e.opt?.kind === 'collab') {
        const margin = (Number.isFinite(e.prior) && e.prior < 0)
          ? COLLAB_SAFETY_MARGIN
          : (Number.isFinite(e.prior) && e.prior >= 35
            ? -WIN_PROB_TIE_EPS
            : (Number.isFinite(e.prior) && e.prior >= 20 ? 0 : PASS_SAFETY_MARGIN));
        if (margin > 0 ? e.winProb <= passEntry.winProb + margin : e.winProb < passEntry.winProb + margin) return false;
      } else if ((e.opt?.kind === 'baton' || e.opt?.kind === 'oshiSkill') && Number.isFinite(e.prior) && e.prior >= 20) {
        // 高評価の攻めバトン／キーサーチ推しスキルは微差勝率のpassに潰されないようにする
        if (e.winProb < passEntry.winProb) return false;
      } else if (isResourceCostOpt(e.opt) && e.winProb <= passEntry.winProb + PASS_SAFETY_MARGIN) {
        return false;
      }
      return true;
    })
    : entries;
  const pool = eligible.length > 0 ? eligible : entries;
  const poolMaxWP = Math.max(...pool.map((e) => e.winProb));
  const tied = pool.filter((e) => e.winProb >= poolMaxWP - WIN_PROB_TIE_EPS);

  let best = null;
  let bestKey = -Infinity;
  for (const e of tied) {
    const priorTie = Math.tanh((Number.isFinite(e.prior) ? e.prior : 0) / 80) * 0.006;
    const key = e.winProb + priorTie;
    if (!best || key > bestKey || (key === bestKey && e.score > best.score)) {
      best = e;
      bestKey = key;
    }
  }
  return best;
}

/**
 * 同一メインステップ内の厳密なプレイ順序ショートカット（完全フェア・自情報のみ）:
 *   1. 山札圧縮・展開サポート（isDevelopSupport: ふつうのパソコン, フレンドリーパソコン 等）
 *   2. 安全な Debut place（先頭固定ではなく scorePlaceDebut が最大の Debut を優先）
 *   3. 非LIMITEDの山札上確認・サーチ（サブパソコン 等 — 純ドローより先に当たりを抜く）
 *   4. 純ドロー系サポート（isFreePlaySupport: 春先のどか 等 — 圧縮後に引く）
 */
function findGreedyMainShortcut(engine, playerIdx, cands) {
  const me = engine.state.players[playerIdx];
  if (!me || !Array.isArray(cands) || cands.length === 0) return null;
  const stageCount = engine._stageCount(me);

  // 高価値ハンデス・リカバリー時のリフレッシュ（evaluateRefreshSupport >= 70）がある場合は
  // 展開/place/純ドローのショートカットで不当にスキップしない
  const hasHighValueRefresh = cands.some((o) => {
    if (o.kind !== 'support') return false;
    const c = me.hand[o.handIndex];
    if (!c || !isRefreshSupport(c)) return false;
    return evaluateRefreshSupport(engine, playerIdx, c) >= 70;
  });
  if (hasHighValueRefresh) return null;

  // 1) 山札圧縮・展開サポート（前衛アーツの手札破棄弾薬として温存すべき札はショートカットしない）
  const devCands = cands.filter((o) => {
    if (o.kind !== 'support') return false;
    const c = me.hand[o.handIndex];
    if (!c || !isDevelopSupport(engine, c)) return false;
    if (me.deck.length <= 4 || stageCount >= 6) return false;
    // 手札戻しを伴う展開札（フレンドリーパソコン等）は手札が2枚以下の時に切り札を誤破棄しないよう通常探索へ
    if (/デッキの下に戻/.test(c.supportText || '') && me.hand.length <= 2) return false;
    if (isHandDiscardAmmoForReadyArt(engine, playerIdx, c)) return false;
    return true;
  });
  if (devCands.length > 0) {
    if (devCands.length === 1) return devCands[0].id;
    let sc = {};
    try { sc = scoreOptions(engine, playerIdx, { type: 'main', options: devCands }) || {}; } catch { sc = {}; }
    devCands.sort((a, b) => (sc[b.id] ?? 0) - (sc[a.id] ?? 0));
    return devCands[0].id;
  }

  // 2) 安全な Debut place（scorePlaceDebut 最大のものから配置）
  //    ただし非LIMITEDの手札Debut交換サーチ（カスタムパソコン等）が使用可能で、
  //    先に置くと手札の余剰Debutが無くなる場合は通常探索/スコアリングへ委ねる
  const hasDebutSwapSupport = stageCount >= 1 && cands.some((o) => {
    if (o.kind !== 'support') return false;
    const c = me.hand[o.handIndex];
    if (!c || c.limited) return false;
    const txt = c.supportText || '';
    if (!/手札のDebut/.test(txt) || !/デッキから/.test(txt)) return false;
    let sc = {};
    try { sc = scoreOptions(engine, playerIdx, { type: 'main', player: playerIdx, options: [o] }) || {}; } catch { sc = {}; }
    return (sc[o.id] ?? 0) >= 30;
  });
  const placeCands = cands.filter((o) => o.kind === 'place');
  if (placeCands.length > 0 && stageCount < 6 && !hasDebutSwapSupport) {
    let bestOpt = placeCands[0];
    let bestSc = scorePlaceDebut(engine, playerIdx, me.hand[bestOpt.handIndex]);
    for (let i = 1; i < placeCands.length; i++) {
      const s = scorePlaceDebut(engine, playerIdx, me.hand[placeCands[i].handIndex]);
      if (s > bestSc) { bestSc = s; bestOpt = placeCands[i]; }
    }
    return bestOpt.id;
  }

  // 3) 非LIMITEDの山札上確認・サーチ系（サブパソコン等）
  if (me.deck.length > 8) {
    const lookCands = cands.filter((o) => {
      if (o.kind !== 'support') return false;
      const c = me.hand[o.handIndex];
      if (!c || !isNonLimitedLookSearchSupport(engine, c)) return false;
      if (isHandDiscardAmmoForReadyArt(engine, playerIdx, c)) return false;
      return true;
    });
    if (lookCands.length > 0) {
      let sc = {};
      try { sc = scoreOptions(engine, playerIdx, { type: 'main', options: lookCands }) || {}; } catch { sc = {}; }
      const good = lookCands.filter((o) => (sc[o.id] ?? 0) > 6);
      if (good.length > 0) {
        good.sort((a, b) => (sc[b.id] ?? 0) - (sc[a.id] ?? 0));
        return good[0].id;
      }
    }

    // 4) 純ドロー系サポート（春先のどか等 — 圧縮・確認後に引く。
    //    手札上限条件付きサポートをロックアウトする手・他LIMITED戦術札がある場合は先読み/スコアリングへ委ねる）
    const lockoutDrawIds = findHandLimitLockoutIds(engine, playerIdx, cands);
    const hasTacticalLimited = cands.some((o) => o.kind === 'support' && me.hand[o.handIndex]?.limited
      && !isFreePlaySupport(engine, me.hand[o.handIndex]));
    const freeDrawCands = cands.filter((o) => {
      if (o.kind !== 'support') return false;
      if (lockoutDrawIds.has(o.id)) return false;
      const c = me.hand[o.handIndex];
      if (!c || !isFreePlaySupport(engine, c)) return false;
      if (c.limited && hasTacticalLimited) return false;
      return true;
    });
    if (freeDrawCands.length > 0) {
      let sc = {};
      try { sc = scoreOptions(engine, playerIdx, { type: 'main', options: freeDrawCands }) || {}; } catch { sc = {}; }
      const good = freeDrawCands.filter((o) => (sc[o.id] ?? 0) > 6);
      if (good.length > 0) {
        good.sort((a, b) => (sc[b.id] ?? 0) - (sc[a.id] ?? 0));
        return good[0].id;
      }
    }
  }
  return null;
}

/** 勝敗を左右する effectChoice か（実質1択・同種カードのみなら 0ms 即決スキップ） */
function shouldLookaheadEffectChoice(pending) {
  const req = pending?.request || {};
  const opts = pending?.options || [];
  if (opts.length < 2) return false;
  if (req.kind === 'chooseHolomem') {
    const distinct = new Set();
    for (const o of opts) {
      if (!o.value) { distinct.add('__skip__'); continue; }
      const h = o.value.holomem;
      const pos = o.value.pos;
      distinct.add(`${o.side || 'self'}:${pos?.zone || ''}:${pos?.index ?? ''}:${h?.stack?.[0]?.number || ''}`);
    }
    return distinct.size >= 2;
  }
  if (req.kind === 'chooseCard' || req.kind === 'chooseCards') {
    if (req.kind === 'chooseCards' && (pending.multiSelect?.selected?.length || 0) > 0) return false;
    const distinctNums = new Set();
    for (const o of opts) {
      if (o.confirm || o.id === 'skip' || (!o.card && !o.value)) continue;
      const num = o.card?.number || o.value?.number;
      if (num) distinctNums.add(num);
    }
    return distinctNums.size >= 2;
  }
  return false;
}

/** chooseCard / chooseCards の同種カード番号を最高スコア1枚へ重複排除 */
function dedupeChoiceOptions(pending, hscores) {
  const req = pending?.request || {};
  const opts = pending?.options || [];
  if (req.kind !== 'chooseCard' && req.kind !== 'chooseCards') return opts;
  const bestByNum = new Map();
  const out = [];
  for (const o of opts) {
    if (o.confirm) continue;
    if (o.id === 'skip' || (!o.card && !o.value)) {
      if (Number.isFinite(hscores[o.id])) out.push(o);
      continue;
    }
    if (!Number.isFinite(hscores[o.id]) || hscores[o.id] < -1e6) continue;
    const num = o.card?.number || o.value?.number || o.id;
    const prev = bestByNum.get(num);
    if (!prev || (hscores[o.id] ?? 0) > (hscores[prev.id] ?? 0)) {
      bestByNum.set(num, o);
    }
  }
  return [...bestByNum.values(), ...out];
}

/** 決定ノードの候補を事前評価で枝刈り（pass/done と非スキップ oshiSkill はなるべく残す） */
function filterAndCapOptions(engine, playerIdx, pending, hscores, maxBranch) {
  const cands = pending.options || [];
  let filtered = cands;
  if (pending.type === 'main') {
    const s = engine.state;
    const me = s.players[playerIdx];
    const hasPass = cands.some((o) => o.kind === 'pass' || o.id === 'pass');
    const hasNonNegAlt = hasPass || cands.some((o) => (hscores[o.id] ?? -Infinity) >= 0);
    const hasBetterBeforeRefresh = cands.some((o) => o.kind !== 'pass' && o.kind !== 'support'
      ? (o.kind === 'supportAttach' && (hscores[o.id] ?? 0) > 0)
      : (o.kind === 'support' && !isRefreshSupport(me.hand[o.handIndex]) && (hscores[o.id] ?? 0) > 0));
    const lockoutMap = findHandLimitLockoutMap(engine, playerIdx, cands);
    const limCap = limitedCap(engine, playerIdx);
    const canPlayBothSup = (o) => {
      const threatenedIds = lockoutMap.get(o.id);
      if (!threatenedIds || threatenedIds.size === 0) return false;
      const dc = me.hand[o.handIndex];
      if (!dc) return false;
      return cands.some((so) => {
        if (!threatenedIds.has(so.id)) return false;
        const scCard = me.hand[so.handIndex];
        if (!scCard) return false;
        const limNeed = (dc.limited ? 1 : 0) + (scCard.limited ? 1 : 0);
        return limNeed <= 1 || (me.limitedPlayedThisTurn || 0) + limNeed <= limCap;
      });
    };
    filtered = cands.filter((o) => {
      if (o.kind === 'baton' && (hscores[o.id] ?? 0) < 0) return false;
      // aiSkip 済み、または SP 温存等で負スコアを付けられた通常推しスキルを枝刈り（pass 等の0以上の手がある場合）
      if (hasNonNegAlt && o.kind === 'oshiSkill' && (isOshiSkillSkipped(engine, playerIdx, o.skillIndex) || (hscores[o.id] ?? 0) < 0)) return false;
      // 危険・無価値コラボとしてヒューリスティックが明確に拒否した手を枝刈り（pass 等の0以上の手がある場合）
      if (hasNonNegAlt && o.kind === 'collab' && (hscores[o.id] ?? 0) <= -10) return false;
      // 即敗北リスク等で大幅な負評価（<= -50）を受けた進化（終盤低ライフの危険なBuzz Bloom等）を枝刈り
      if (hasNonNegAlt && o.kind === 'bloom' && (hscores[o.id] ?? 0) <= -50) return false;
      // 瀕死前衛への無駄貼り／条件付きコラボを自爆不発にする装備手貼りを枝刈り（pass 等の0以上の手がある場合）
      if (hasNonNegAlt && o.kind === 'supportAttach' && (hscores[o.id] ?? 0) < 0) return false;
      // 弾薬温存・反応型推しHP閾値割れ・空撃ち等で明確に負評価を受けたサポートを枝刈り（pass 等の0以上の手がある場合）
      if (hasNonNegAlt && o.kind === 'support' && !isRefreshSupport(me.hand[o.handIndex]) && (hscores[o.id] ?? 0) < 0) return false;
      // 手札上限条件付きサポートをロックアウトする純増ドローサポートを、両方撃てる局面では枝刈りして厳密に後回し
      if (lockoutMap.has(o.id) && canPlayBothSup(o)) return false;
      // 評価負値（<= -5）のリフレッシュ誤爆、または先に使える展開/装着札がある間のリフレッシュ後回しを枝刈り
      if (o.kind === 'support' && isRefreshSupport(me.hand[o.handIndex])) {
        const hs = hscores[o.id] ?? 0;
        if (hasNonNegAlt && hs <= -5) return false;
        if (hasBetterBeforeRefresh && hs < 0) return false;
      }
      return true;
    });
    if (filtered.length === 0) filtered = cands;
  } else if (pending.type === 'attachCheer') {
    const noCheer = gamePlanOf(engine, playerIdx).profile?.noCheerNames;
    if (noCheer?.length) {
      const me = engine.state.players[playerIdx];
      const f = cands.filter((o) => {
        const h = o.pos ? engine._holomemAt(me, o.pos) : null;
        return !h || !noCheer.includes(h.stack[0].name);
      });
      if (f.length > 0) filtered = f;
    }
  } else if (pending.type === 'effectChoice') {
    filtered = dedupeChoiceOptions(pending, hscores);
    // 安全な選択肢（スコア >= 0: no/pass/お休みバック等）がある時は明白な悪手（< -5）を先読み候補から除外
    if (filtered.some((o) => Number.isFinite(hscores[o.id]) && hscores[o.id] >= 0)) {
      const safe = filtered.filter((o) => (hscores[o.id] ?? 0) >= -5);
      if (safe.length > 0) filtered = safe;
    }
    if (filtered.length === 0) filtered = cands;
  }

  if (maxBranch <= 0 || filtered.length <= maxBranch) return filtered;

  const mustKeep = [];
  const rest = [];
  for (const o of filtered) {
    if (o.kind === 'pass' || o.id === 'pass' || o.id === 'done') mustKeep.push(o);
    else rest.push(o);
  }
  rest.sort((a, b) => (hscores[b.id] ?? -Infinity) - (hscores[a.id] ?? -Infinity));
  const room = Math.max(1, maxBranch - mustKeep.length);
  return [...rest.slice(0, room), ...mustKeep];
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
    this.treeSearch = opts.treeSearch != null
      ? !!opts.treeSearch
      : (preset ? !!preset.treeSearch : false);
    this.lookaheadEffectChoice = opts.lookaheadEffectChoice != null
      ? !!opts.lookaheadEffectChoice
      : (preset ? !!preset.lookaheadEffectChoice : false);
    this.lookaheadLifeCheer = opts.lookaheadLifeCheer != null
      ? !!opts.lookaheadLifeCheer
      : (preset ? !!preset.lookaheadLifeCheer : false);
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
    const typeTag = pending.type === 'main' ? 1
      : pending.type === 'performance' ? 2
        : pending.type === 'attachCheer' ? 3
          : pending.type === 'attachLifeCheer' ? 4 : 5;
    return hashInts(
      this.baseSeed,
      this.playerIdx,
      s.turn || 0,
      s.appliedIds?.length || 0,
      typeTag,
      pending.options?.length || 0,
    );
  }

  /**
   * 同期ワールド CRN 多段木探索（hard / master）。
   *   - 根(depth=0)は全候補を同一決定化ワールド群(CRN)で厳密に平均比較（ワールド偏りゼロ）
   *   - 自ターンの後続手(depth=1: 効果選択・次メイン手・アーツ選択)は上位2〜3候補を枝分かれさせ、
   *     自分の選択なので「平均」ではなく「最大値(Max)」をバックアップする（弱候補探索による希釈を防止）
   *   - ジェネレータ中断中の sim は決して clone() せず、baseWorld.clone() から短い手列を再生する
   */
  _chooseWithTreeSearch(engine, pending, pool, hscores, belief, lib, evalOpts, decisionSeed, startMs) {
    const isMaster = this.difficulty === 'master';
    const maxWorlds = Math.min(this.samples, isMaster ? 12 : 8);
    const subBranchCap = isMaster ? 3 : 2;
    const rolloutMoveCap = Math.min(this.maxRolloutMoves, isMaster ? 60 : 55);
    const useHalving = this.sequentialHalving && pool.length >= 4 && maxWorlds >= 6;
    const stage1Worlds = useHalving ? Math.max(3, Math.floor(maxWorlds / 2)) : maxWorlds;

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

    const advancePrefix = (sim, optId, maxAuto = 6) => {
      let prevTP = sim.state.turnPlayer;
      let transitions = 0;
      try { sim.apply(optId); } catch { return null; }
      let autoSteps = 0;
      while (sim.state.phase !== 'ended' && sim.state.pending && autoSteps < maxAuto) {
        if (sim.state.turnPlayer !== prevTP) {
          prevTP = sim.state.turnPlayer;
          transitions++;
          break;
        }
        const pd = sim.state.pending;
        if (pd.player == null || pd.options.length === 1) {
          try { sim.apply(pd.options[0].id); } catch { break; }
          autoSteps++;
          continue;
        }
        if (pd.player !== this.playerIdx) break;
        if (pd.type === 'main') {
          const scId = findGreedyMainShortcut(sim, this.playerIdx, pd.options);
          if (scId != null) {
            try { sim.apply(scId); } catch { break; }
            autoSteps++;
            continue;
          }
        }
        break;
      }
      return { prevTP, transitions };
    };

    const isSubBranchable = (pd) => {
      if (!pd || pd.player !== this.playerIdx || pd.options.length <= 1) return false;
      if (pd.type === 'effectChoice') return this.lookaheadEffectChoice && shouldLookaheadEffectChoice(pd);
      return pd.type === 'main' || pd.type === 'performance' || pd.type === 'attachCheer';
    };

    const evaluateRootInWorld = (baseWorld, wIdx, optId) => {
      const simSeed = hashInts(decisionSeed, wIdx, 0xc2b2ae35);

      const probe = baseWorld.clone();
      probe.rng = createRng(simSeed);
      probe._replayInfo = null;
      const st = advancePrefix(probe, optId);
      if (!st) return { winProb: -Infinity, score: -Infinity };

      const pd = probe.state.pending;
      const canBranchSub = probe.state.phase !== 'ended'
        && probe.state.turnPlayer === this.playerIdx
        && st.transitions === 0
        && isSubBranchable(pd);

      if (!canBranchSub) {
        return finishRollout(probe, this.playerIdx, {
          turns: this.turns,
          initialTransitions: st.transitions,
          prevTurnPlayer: st.prevTP,
          maxRolloutMoves: rolloutMoveCap,
          rng: null,
          winProbScale: this.winProbScale,
          evalOpts,
        });
      }

      let subScores = {};
      try { subScores = scoreOptions(probe, this.playerIdx, pd) || {}; } catch { subScores = {}; }
      const subOpts = filterAndCapOptions(probe, this.playerIdx, pd, subScores, subBranchCap);
      if (subOpts.length <= 1) {
        if (subOpts.length === 1) {
          try { probe.apply(subOpts[0].id); } catch { /* fall through */ }
        }
        return finishRollout(probe, this.playerIdx, {
          turns: this.turns,
          initialTransitions: st.transitions,
          prevTurnPlayer: st.prevTP,
          maxRolloutMoves: rolloutMoveCap,
          rng: null,
          winProbScale: this.winProbScale,
          evalOpts,
        });
      }

      // 自ターン後続手は上位 subBranchCap 候補を同一ベースワールドから再構築して比較し MAX を採る
      let bestRes = { winProb: -Infinity, score: -Infinity };
      for (const sub of subOpts) {
        const subSim = baseWorld.clone();
        subSim.rng = createRng(simSeed);
        subSim._replayInfo = null;
        const subSt = advancePrefix(subSim, optId);
        if (!subSt || !subSim.state.pending?.options?.some((o) => o.id === sub.id)) continue;
        let subPrevTP = subSt.prevTP;
        let subTrans = subSt.transitions;
        try { subSim.apply(sub.id); } catch { continue; }
        if (subSim.state.turnPlayer !== subPrevTP) {
          subPrevTP = subSim.state.turnPlayer;
          subTrans++;
        }
        const r = finishRollout(subSim, this.playerIdx, {
          turns: this.turns,
          initialTransitions: subTrans,
          prevTurnPlayer: subPrevTP,
          maxRolloutMoves: rolloutMoveCap,
          rng: null,
          winProbScale: this.winProbScale,
          evalOpts,
        });
        if (Number.isFinite(r.winProb) && (
          r.winProb > bestRes.winProb
          || (r.winProb === bestRes.winProb && r.score > bestRes.score)
        )) {
          bestRes = r;
        }
      }
      return bestRes;
    };

    const runRound = (list, wIdx) => {
      const worldSeed = hashInts(decisionSeed, wIdx, 0x9e3779b9);
      const baseWorld = determinizeEngine(engine, this.playerIdx, {
        belief,
        cardLibrary: lib,
        rng: createRng(worldSeed),
        useKnowledge: this.useKnowledge,
      });
      for (const st of list) {
        const r = evaluateRootInWorld(baseWorld, wIdx, st.id);
        if (Number.isFinite(r.winProb) && Number.isFinite(r.score)) {
          st.winProbSum += r.winProb;
          st.scoreSum += r.score;
          st.count += 1;
        }
      }
    };

    const toEntries = (list) => list.map((st) => ({
      opt: st.opt,
      id: st.id,
      prior: st.prior,
      count: st.count,
      winProb: st.count > 0 ? st.winProbSum / st.count : -Infinity,
      score: st.count > 0 ? st.scoreSum / st.count : -Infinity,
    }));

    let activeList = pool.map((o) => stats.get(o.id));
    let completed = 0;
    for (let w = 0; w < stage1Worlds; w++) {
      if (w > 0 && this.maxTimeMs > 0 && (nowMs() - startMs) >= this.maxTimeMs) break;
      runRound(activeList, w);
      completed = w + 1;
    }

    if (useHalving && completed >= stage1Worlds && completed < maxWorlds) {
      const ranked = toEntries(activeList).sort((a, b) => (b.winProb - a.winProb) || (b.prior - a.prior));
      const keepCount = Math.max(2, Math.ceil(activeList.length / 2));
      const keepIds = new Set(ranked.slice(0, keepCount).map((e) => e.id));
      // 安全マージン比較のため pass があれば残す
      for (const st of activeList) {
        if (st.opt?.kind === 'pass' || st.id === 'pass') keepIds.add(st.id);
      }
      activeList = activeList.filter((st) => keepIds.has(st.id));

      for (let w = completed; w < maxWorlds; w++) {
        if (this.maxTimeMs > 0 && (nowMs() - startMs) >= this.maxTimeMs) break;
        runRound(activeList, w);
      }
    }

    const entries = toEntries(activeList).filter((e) => e.count > 0);
    if (entries.length === 0) return this.fallback.choose(engine);

    if (this.noiseTemperature > 0 && this.useWinProb) {
      const passEntry = entries.find((e) => e.opt?.kind === 'pass' || e.id === 'pass');
      const hasBetter = passEntry && entries.some((e) => e !== passEntry
        && Number.isFinite(e.prior) && e.prior >= 40 && e.winProb >= passEntry.winProb);
      const noisePool = hasBetter ? entries.filter((e) => e !== passEntry) : entries;
      const maxWP = Math.max(...noisePool.map((e) => e.winProb));
      if (Number.isFinite(maxWP)) {
        const noiseRng = createRng(hashInts(decisionSeed, 0x27d4eb2d));
        const picked = softmaxSelectWinProb(noisePool, maxWP, this.noiseTemperature, noiseRng);
        if (picked != null) return picked;
      }
    }

    const best = pickBestEntry(entries, this.useWinProb);
    return (best && pool.some((o) => o.id === best.id)) ? best.id : this.fallback.choose(engine);
  }

  choose(engine) {
    const s = engine.state;
    const pending = s.pending;
    if (!pending) return null;
    if (this._easyOnly) return this.fallback.choose(engine);

    const isCoreStep = pending.type === 'main' || pending.type === 'performance' || pending.type === 'attachCheer';
    const isLifeCheerStep = pending.type === 'attachLifeCheer' && this.lookaheadLifeCheer;
    const isEffectChoiceStep = pending.type === 'effectChoice' && this.lookaheadEffectChoice && shouldLookaheadEffectChoice(pending);
    const isLookaheadStep = (isCoreStep || isLifeCheerStep || isEffectChoiceStep) && pending.player === this.playerIdx;
    if (!isLookaheadStep) {
      return this.fallback.choose(engine);
    }

    const cands = pending.options;
    if (!cands || cands.length === 0) return null;
    if (cands.length === 1) return cands[0].id;

    // 厳密なプレイ順序の無条件発展手（完全フェア・自情報のみ）
    if (pending.type === 'main') {
      const shortcutId = findGreedyMainShortcut(engine, this.playerIdx, cands);
      if (shortcutId != null) return shortcutId;
    }

    // 事前評価 prior（フェア版 scoreOptions）
    let hscores = {};
    try { hscores = scoreOptions(engine, this.playerIdx, pending) || {}; } catch { hscores = {}; }

    const isResumeStep = isLifeCheerStep || isEffectChoiceStep || !!pending.resume;
    const cap = isEffectChoiceStep || isLifeCheerStep
      ? (this.difficulty === 'master' ? 4 : 3)
      : (this.treeSearch ? (this.difficulty === 'master' ? 10 : 8) : 0);
    const pool = filterAndCapOptions(engine, this.playerIdx, pending, hscores, cap);
    if (pool.length === 0) return this.fallback.choose(engine);
    if (pool.length === 1) return pool[0].id;

    // 決定化用 BeliefState と軽量相手脅威サマリを決定ポイント先頭で1回だけ同期・前計算
    const belief = this.determinize ? this._resolveBelief(engine) : null;
    const lib = this.cardLibrary || engine.cardLibrary || null;
    const beliefSummary = (this.useBelief && (belief || lib))
      ? buildBeliefThreatSummary(engine, 1 - this.playerIdx, { belief, cardLibrary: lib, useBelief: this.useBelief })
      : null;
    const evalOpts = { belief, beliefSummary, cardLibrary: lib, useBelief: this.useBelief };
    const decisionSeed = this._decisionSeed(engine, pending);
    const startMs = this.maxTimeMs > 0 ? nowMs() : 0;

    // hard / master: 多段単一観測者 ISMCTS (PUCT) で連続手・効果選択・アーツを深掘り
    if (this.treeSearch && this.determinize && !isResumeStep && isCoreStep) {
      const picked = this._chooseWithTreeSearch(engine, pending, pool, hscores, belief, lib, evalOpts, decisionSeed, startMs);
      return cands.some((o) => o.id === picked) ? picked : this.fallback.choose(engine);
    }

    // attachLifeCheer / effectChoice 用の軽量サブバジェット
    const effSamples = isResumeStep
      ? Math.min(this.samples, this.difficulty === 'master' ? 5 : 3)
      : this.samples;
    const effTurns = isResumeStep ? Math.min(this.turns, 2) : this.turns;
    const effMaxTimeMs = isResumeStep && this.maxTimeMs > 0
      ? Math.min(this.maxTimeMs, this.difficulty === 'master' ? 400 : 250)
      : this.maxTimeMs;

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

    const useHalving = this.sequentialHalving && !isResumeStep && pool.length >= 3 && effSamples >= 4;
    const stage1Samples = useHalving ? Math.max(2, Math.floor(effSamples / 2)) : effSamples;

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
      const useStochasticRollout = effSamples > 1 && k > 0;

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
          turns: effTurns,
          maxRolloutMoves: this.maxRolloutMoves,
          rng: (!this.determinize && useStochasticRollout) ? createRng(rolloutSeedBase) : null,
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
      opt: st.opt,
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
      if (k > 0 && effMaxTimeMs > 0 && (nowMs() - startMs) >= effMaxTimeMs) break;
      runSampleRound(activeList, k);
      completedK = k + 1;
    }

    // Stage 2 (Sequential Halving): 上位半数の候補へ残りの標本を集中投下
    if (useHalving && completedK >= stage1Samples && completedK < effSamples) {
      const stage1Ranked = toEntries(activeList).sort((a, b) => (
        (this.useWinProb ? (b.winProb - a.winProb) : (b.score - a.score))
        || (b.prior - a.prior)
        || (b.score - a.score)
      ));
      const keepCount = Math.max(2, Math.ceil(activeList.length / 2));
      const keepIds = new Set(stage1Ranked.slice(0, keepCount).map((e) => e.id));
      activeList = activeList.filter((st) => keepIds.has(st.id));

      for (let k = completedK; k < effSamples; k++) {
        if (effMaxTimeMs > 0 && (nowMs() - startMs) >= effMaxTimeMs) break;
        runSampleRound(activeList, k);
      }
    }

    const entries = toEntries(activeList).filter((e) => e.count > 0);
    if (entries.length === 0) return this.fallback.choose(engine);

    if (this.noiseTemperature > 0 && this.useWinProb) {
      const passEntry = entries.find((e) => e.opt?.kind === 'pass' || e.id === 'pass');
      const hasBetter = passEntry && entries.some((e) => e !== passEntry
        && Number.isFinite(e.prior) && e.prior >= 40 && e.winProb >= passEntry.winProb);
      const noisePool = hasBetter ? entries.filter((e) => e !== passEntry) : entries;
      const maxWP = Math.max(...noisePool.map((e) => e.winProb));
      if (Number.isFinite(maxWP)) {
        const noiseRng = createRng(hashInts(decisionSeed, 0x27d4eb2d));
        const picked = softmaxSelectWinProb(noisePool, maxWP, this.noiseTemperature, noiseRng);
        if (picked != null) return picked;
      }
    }

    const best = pickBestEntry(entries, this.useWinProb);
    return (best && pool.some((o) => o.id === best.id)) ? best.id : this.fallback.choose(engine);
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
