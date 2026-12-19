/**
 * 先読み（ロールアウト）基盤 — スナップショット不要の「再生(replay)」方式。
 *
 * エンジンは完全に決定的（乱数はシード付きRNGのみ・Math.random/Date 不使用）なので、
 * 「現在の状態」は (初期デッキ構成 + シード + 適用した決定列) から一意に再現できる。
 * よって生状態のコピー（スナップショット/クローン）は不要で、まっさらなエンジンで
 * 決定列を最初から再生すれば同じ状態が手に入る。
 *
 * クローンと違い、ターン修正のクロージャ（ホロメンを参照で掴む）も再生時に新エンジン上の
 * 正しいオブジェクトを掴んで再構築されるため壊れない。
 *
 * 公平性: 先読みは「自分のターンの候補→結果盤面」を、公開情報のみの evaluateState で評価する用途。
 */

import { Engine, cloneGameDeck } from '../engine.js';
import { HeuristicAI } from './heuristic.js';
import { evaluateState, scoreToWinProb, WIN_PROB_SCALE } from './evaluate.js';
import { scoreOptions, bestOptionId } from './score.js';

const ROLLOUT_RANDOM_MARGIN = 15; // 最善スコアからこの範囲内の手を「ほぼ同等」とみなしランダムに選ぶ（質は保つ）

/**
 * engine の現在状態を、独立した新エンジンで再生して再現する（engine 自身は一切変更しない）。
 * @returns {Engine} 同じ盤面・同じ決定ポイントまで進めた新しいエンジン
 */
export function reconstruct(engine) {
  const ri = engine._replayInfo;
  const fresh = new Engine({
    decks: ri.decks.map(cloneGameDeck), // 毎回独立コピー（相互汚染を防ぐ）
    seed: ri.seed,
    firstPlayer: ri.firstPlayer,
    names: ri.names,
    registry: engine.registry, // 効果定義は不変なので共有してよい
    // 再生時に決定ポイントの構造を一致させるため、挙動に関わる設定は元エンジンに合わせる
    stepPauses: engine.stepPauses,
    confirmOptionalEffects: engine.confirmOptionalEffects,
    cardLibrary: engine.cardLibrary, // 相手ブルーム脅威見積り用（先読み内でも使う）
    onChange: () => {},
  });
  fresh.start();
  for (const id of engine.state.appliedIds) {
    if (fresh.state.phase === 'ended' || !fresh.state.pending) break;
    try { fresh.apply(id); } catch { break; }
  }
  return fresh;
}

/**
 * 現在の決定ポイントで候補 candidateId を適用した「直後の状態」を、再生で得て評価する。
 * 元エンジンは変更しない。評価は idx 視点の公開情報評価（evaluateState）。
 * @returns {number|null} 候補適用後の盤面評価値（候補が不正なら null）
 */
export function evaluateCandidate(engine, idx, candidateId, evaluateState) {
  const sim = reconstruct(engine);
  if (!sim.state.pending) return null;
  if (!sim.state.pending.options.some((o) => o.id === candidateId)) return null;
  try { sim.apply(candidateId); } catch { return null; }
  return evaluateState(sim, idx).total;
}

/**
 * ロールアウト用の確率的方策。主要決定(main/performance)では「最善スコアから margin 以内、かつ
 * パス基準以上」の手をシード付き rng でランダムに1つ選ぶ。それ以外の決定は決定的に最善。
 */
export function stochasticChoose(engine, idx, rng, margin = ROLLOUT_RANDOM_MARGIN) {
  const pending = engine.state.pending;
  if (!pending) return null;
  if (pending.type !== 'main' && pending.type !== 'performance') return bestOptionId(engine, idx);
  let scores = {};
  try { scores = scoreOptions(engine, idx, pending) || {}; } catch { return bestOptionId(engine, idx); }
  const opts = pending.options;
  const baseline = opts.find((o) => o.kind === 'pass' || o.id === 'done');
  const baseScore = baseline ? (scores[baseline.id] ?? 0) : -Infinity;
  let bestScore = -Infinity;
  for (const o of opts) {
    const sc = scores[o.id];
    if (Number.isFinite(sc) && sc > bestScore) bestScore = sc;
  }
  if (!Number.isFinite(bestScore)) return baseline ? baseline.id : opts[0].id;
  const near = opts.filter((o) => {
    const sc = scores[o.id] ?? -Infinity;
    if (sc < bestScore - margin) return false;
    // パス相当(baseScore)と同値(例: aiSkip=0のSP空撃ち)は確率選択で誤発動させない
    if (baseline && o.id === baseline.id) return sc >= baseScore;
    return sc > baseScore;
  });
  if (near.length <= 1) return near.length === 1 ? near[0].id : (baseline ? baseline.id : opts[0].id);
  return near[Math.floor(rng() * near.length) % near.length].id;
}

/**
 * 候補適用済みシミュレーション盤面 sim から残り turns ターン分をロールアウトして
 * 期待勝率 winProb ∈ [0, 1] と生スコアを返す（ISMCTS葉ノード評価と共用）。
 */
export function finishRollout(sim, viewerIdx, opts = {}) {
  const turns = Math.max(1, opts.turns || 1);
  const maxRolloutMoves = Math.max(10, opts.maxRolloutMoves || 80);
  const rng = typeof opts.rng === 'function' ? opts.rng : null;
  const winProbScale = opts.winProbScale ?? WIN_PROB_SCALE;
  const evalOpts = opts.evalOpts || {};
  let prev = opts.prevTurnPlayer != null ? opts.prevTurnPlayer : sim.state.turnPlayer;
  let transitions = opts.initialTransitions || 0;

  const ais = [new HeuristicAI(0), new HeuristicAI(1)];
  const cap = maxRolloutMoves * turns;
  let moves = 0;

  while (sim.state.phase !== 'ended' && sim.state.pending && moves < cap) {
    if (sim.state.turnPlayer !== prev) {
      prev = sim.state.turnPlayer;
      if (++transitions >= turns) break;
    }
    const pd = sim.state.pending;
    let id;
    if (pd.player == null) id = pd.options[0].id;
    else if (rng) id = stochasticChoose(sim, pd.player, rng, opts.randomMargin ?? ROLLOUT_RANDOM_MARGIN);
    else id = ais[pd.player].choose(sim);
    if (id == null) break;
    try { sim.apply(id); } catch { break; }
    moves++;
  }

  if (sim.state.phase === 'ended') {
    const winner = sim.state.winner;
    const isDraw = winner == null || winner === 'draw';
    const winProb = winner === viewerIdx ? 1.0 : isDraw ? 0.5 : 0.0;
    const score = winner === viewerIdx ? 10000 : isDraw ? 0 : -10000;
    return { winProb, score, ended: true, winner, moves };
  }

  const score = evaluateState(sim, viewerIdx, evalOpts).total;
  return {
    winProb: scoreToWinProb(score, winProbScale),
    score,
    ended: false,
    winner: null,
    moves,
  };
}

/**
 * 決定化済み（または再生済み）シミュレーション盤面 sim 上で candidateId を適用し、
 * turns ターン分のロールアウトを実行して期待勝率 winProb ∈ [0, 1] と生スコアを返す。
 *
 * 終端局面: 勝ち=1.0 / 引き分け=0.5 / 負け=0.0
 * 未決着局面: evaluateState(sim, viewerIdx) のスコアをシグモイド変換（WIN_PROB_SCALE 整合）
 */
export function runRollout(sim, viewerIdx, candidateId, opts = {}) {
  if (!sim?.state?.pending || !sim.state.pending.options.some((o) => o.id === candidateId)) {
    return { winProb: -Infinity, score: -Infinity, ended: false, winner: null, moves: 0 };
  }

  // 基準ターンプレイヤーは候補適用前に取得（ターン終了手の地平線バイアス防止）
  const prev = sim.state.turnPlayer;
  try {
    sim.apply(candidateId);
  } catch {
    return { winProb: -Infinity, score: -Infinity, ended: false, winner: null, moves: 0 };
  }
  return finishRollout(sim, viewerIdx, { ...opts, prevTurnPlayer: prev, initialTransitions: 0 });
}
