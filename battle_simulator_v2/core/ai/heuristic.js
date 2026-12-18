/**
 * ヒューリスティックAI
 *
 * すべての判断は「選択肢スコアラ（core/ai/score.js）」に一本化されている。
 * CPU はその数値が最大の選択肢を選ぶだけ。人間向けの「評価値表示」も同じスコアラを使うため、
 * CPU と人間が完全に同じ物差しで行動できる。
 *
 * 公平性の設計原則: AIは「そのプレイヤーから見える情報」だけを使う（score.js / evaluate.js で自制）。
 *
 * TODO(将来): 相手の次ターンの増強を見込んだ脅威見積り、限定的な擬似先読み。
 */

import { evaluateState } from './evaluate.js';
import { bestOptionId, scoreOptions } from './score.js';
import { createRng } from '../rng.js';

const MAIN_ACTION_CAP = 25; // 1メインステップの行動上限（無限ループ保険）

/** 決定論的シード付きソフトマックス選択（Easy 難易度のノイズ選択用・Math.random 不使用） */
function softmaxSelect(options, scores, temperature, rng) {
  const valid = options.filter((o) => Number.isFinite(scores[o.id]));
  if (valid.length === 0) return options[0]?.id ?? null;
  if (valid.length === 1) return valid[0].id;
  let maxS = -Infinity;
  for (const o of valid) {
    if (scores[o.id] > maxS) maxS = scores[o.id];
  }
  const exps = valid.map((o) => Math.exp(Math.max(-30, (scores[o.id] - maxS) / temperature)));
  const sum = exps.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return valid[0].id;
  let r = rng() * sum;
  for (let i = 0; i < valid.length; i++) {
    r -= exps[i];
    if (r <= 0) return valid[i].id;
  }
  return valid[valid.length - 1].id;
}

export class HeuristicAI {
  constructor(playerIdx, opts = {}) {
    this.playerIdx = playerIdx;
    this.mainActionsThisTurn = 0;
    this.lastTurnSeen = 0;
    this.noiseTemperature = Math.max(0, Number(opts.noiseTemperature) || 0);
    this.baseSeed = opts.seed != null ? (opts.seed >>> 0) : 0x51a7f31d;
    this.rng = typeof opts.rng === 'function' ? opts.rng : null;
  }

  _pickOption(engine, pending) {
    if (!pending || !pending.options || pending.options.length === 0) return null;
    if (pending.options.length === 1) return pending.options[0].id;
    if (this.noiseTemperature <= 0) {
      return bestOptionId(engine, this.playerIdx, pending);
    }
    const scores = scoreOptions(engine, this.playerIdx, pending);
    const rng = this.rng || createRng((this.baseSeed ^ ((engine.state.turn || 0) * 2654435761) ^ ((engine.state.appliedIds?.length || 0) * 40503)) >>> 0);
    return softmaxSelect(pending.options, scores, this.noiseTemperature, rng);
  }

  /** 現在の決定ポイントに対する選択肢IDを返す */
  choose(engine) {
    const s = engine.state;
    const pending = s.pending;
    if (!pending) return null;

    if (s.turn !== this.lastTurnSeen) {
      this.lastTurnSeen = s.turn;
      this.mainActionsThisTurn = 0;
    }

    if (pending.type === 'stepPause') return 'ok';

    if (pending.type === 'main') {
      if (this.mainActionsThisTurn >= MAIN_ACTION_CAP) {
        this.mainActionsThisTurn = 0;
        return 'pass';
      }
      const id = this._pickOption(engine, pending);
      if (id === 'pass') this.mainActionsThisTurn = 0;
      else this.mainActionsThisTurn++;
      return id;
    }

    return this._pickOption(engine, pending);
  }

  /** エール送付の選択（テスト用に残す薄いラッパ。実体はスコアラ） */
  _chooseCheerTarget(engine, pending) {
    return bestOptionId(engine, this.playerIdx, pending);
  }

  /** 現在の盤面評価（idx 視点）。診断・調整用 */
  _stateValue(engine) {
    return evaluateState(engine, this.playerIdx).total;
  }
}
