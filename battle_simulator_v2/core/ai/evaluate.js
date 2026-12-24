/**
 * AI 共通評価関数（Phase 1: 評価関数の整備）
 *
 * 盤面を「あるプレイヤー idx から見た優劣」のスカラーに変換する。各決定ポイントの
 * ヒューリスティックは、ここで定義する部品（盤面火力・生存力・リーサル脅威 等）を
 * 共通の物差しとして使う（個別の決定ロジックは別ファイルで段階的にこの評価へ寄せる）。
 *
 * 公平性の原則（heuristic.js と共通）: 原則公開情報のみを使う。
 *   使ってよい: 自分の手札・両者のステージ/アーカイブ/ライフ枚数/山札枚数/ホロパワー枚数・
 *              相手の手札「枚数」・盤上ホロメンのHP/ダメージ/エール/アーツ（公開情報）・
 *              state.knowledge（合法的に判明した既知手札/観測カード）・BeliefState（推定分布）
 *   使ってはいけない: 相手の手札の中身・山札やエールデッキの中身と順序
 *
 * （Phase 5-AIコア: 旧例外【全情報許可】の相手非公開手札覗き見を完全廃止し、
 *   state.knowledge + BeliefState によるフェアな期待値見積りへ刷新済み。）
 *
 * すべての重みは WEIGHTS にまとめ、調整しやすくしている。値は「ライフ1枚 ≒ 120点」を
 * 基準に、盤面火力・生存力などを相対化している。
 */

import { COLORLESS } from '../constants.js';
import { isFrontlineMoveBlocked } from '../zones.js';
import { BeliefState } from './belief.js';
import { detectProfile, detectPairNames } from './deck-profiles.js';

/** 期待勝率変換（シグモイド）の標準スケール（ライフ1枚 = 120点整合） */
export const WIN_PROB_SCALE = 120;

/** 相手非公開手札1枚あたりの期待エール加速量・Belief脅威サマリキャッシュ */
const _libCheerExpCache = new WeakMap();
const _beliefCheerExpCache = new WeakMap();
const _libBeliefRawCache = new WeakMap();
const _beliefRawCache = new WeakMap();
const CHEER_EXP_CACHE_MAX = 48;

const FORCE_SWAP_RE = /相手の.*(?:センター|バック|ホロメン).*交代/;

function makeObsKey(vk, oshiNumber = '') {
  if (!vk) return `${oshiNumber || ''}|none`;
  const cKeys = Object.keys(vk.observedOppCards || {}).sort()
    .map((k) => `${k}:${vk.observedOppCards[k]}`).join(',');
  const yKeys = Object.keys(vk.observedOppCheers || {}).sort()
    .map((k) => `${k}:${vk.observedOppCheers[k]}`).join(',');
  return `${oshiNumber || ''}|c:${cKeys}|y:${yKeys}`;
}

/** カードの未公開領域での推定採用情報から、非公開手札H枚に少なくとも1枚ある近似確率を返す */
function probInUnknownHand(expectedCopies, totalUnknownMain, unknownHandCount) {
  if (expectedCopies <= 0 || totalUnknownMain <= 0 || unknownHandCount <= 0) return 0;
  const pOne = Math.min(0.99, expectedCopies / Math.max(1, totalUnknownMain));
  return Math.max(0, Math.min(1, 1 - Math.pow(1 - pOne, unknownHandCount)));
}

/** BeliefState の予測分布から軽量な相手脅威サマリの生データを算出（1回前計算用） */
function computeRawBeliefSummary(belief, engine, opp) {
  const empty = {
    expectedCheerPerUnknown: 0,
    totalUnknownMain: 0,
    secondEvoByName: new Map(), // name -> { expectedCopies, bestDmg }
    forceSwapExpectedCopies: 0,
    tokkouByDefColor: new Map(), // defColor -> expectedCopies of unseen holomem with tokkou vs defColor
    cheerProbs: {},
  };
  if (!belief) return empty;
  try {
    const pred = belief.predictCardProbabilities({ topN: 0 });
    const denom = pred?.totalUnknownMain || 0;
    if (denom <= 0) return empty;
    let cheerWeighted = 0;
    let forceSwapExpectedCopies = 0;
    const secondEvoByName = new Map();
    const tokkouByDefColor = new Map();
    const byNumber = pred.byNumber || {};
    for (const num of Object.keys(byNumber)) {
      const entry = byNumber[num];
      if (!entry || !(entry.expectedCopies > 0)) continue;
      const card = belief.lib?.getByNumber?.(num);
      if (!card) continue;
      if (entry.kind === 'support') {
        const def = engine.registry?.get?.(num);
        if (def && !def.support) continue;
        const cg = def?.ai?.cheerGain != null
          ? resolveNum(def.ai.cheerGain, { engine, player: opp, card })
          : cheerGainFromText(card.supportText);
        if (cg > 0) cheerWeighted += entry.expectedCopies * cg;
        if (num === 'hBP01-108' || (card.supportText && FORCE_SWAP_RE.test(card.supportText))) {
          forceSwapExpectedCopies += entry.expectedCopies;
        }
      } else if (entry.kind === 'holomen') {
        for (const a of (card.arts || [])) {
          for (const tk of (a.tokkou || [])) {
            if (tk?.color && tk.color !== COLORLESS) {
              tokkouByDefColor.set(tk.color, (tokkouByDefColor.get(tk.color) || 0) + entry.expectedCopies);
            }
          }
        }
        if (entry.bloomLevel === '2nd' || card.bloomLevel === '2nd') {
          const dmg = maxArtDmg(card);
          const names = [card.name, ...(card.nameAliases || [])].filter(Boolean);
          for (const name of names) {
            const prev = secondEvoByName.get(name);
            if (prev) {
              prev.expectedCopies += entry.expectedCopies;
              if (dmg > prev.bestDmg) prev.bestDmg = dmg;
            } else {
              secondEvoByName.set(name, { expectedCopies: entry.expectedCopies, bestDmg: dmg });
            }
          }
        }
      }
    }
    return {
      expectedCheerPerUnknown: cheerWeighted / denom,
      totalUnknownMain: denom,
      secondEvoByName,
      forceSwapExpectedCopies,
      tokkouByDefColor,
      cheerProbs: pred.cheers?.probs ? { ...pred.cheers.probs } : {},
    };
  } catch {
    return empty;
  }
}

/** 公開情報と BeliefState だけから相手脅威サマリをキャッシュ付きで取得（カンニングゼロ） */
export function buildBeliefThreatSummary(engine, oppIdx, opts = {}) {
  const opp = engine.state?.players?.[oppIdx];
  if (!opp) return null;
  const viewerIdx = 1 - oppIdx;
  const vk = engine.state?.knowledge?.viewers?.[viewerIdx] || null;
  const obsKey = makeObsKey(vk, opp.oshi?.number || '');

  if (opts.belief) {
    let inner = _beliefRawCache.get(opts.belief);
    if (!inner) { inner = new Map(); _beliefRawCache.set(opts.belief, inner); }
    if (inner.has(obsKey)) return inner.get(obsKey);
    const val = computeRawBeliefSummary(opts.belief, engine, opp);
    if (inner.size >= CHEER_EXP_CACHE_MAX) inner.clear();
    inner.set(obsKey, val);
    return val;
  }

  const lib = opts.cardLibrary || engine.cardLibrary || null;
  if (!lib || opts.useBelief === false) return null;
  let inner = _libBeliefRawCache.get(lib);
  if (!inner) { inner = new Map(); _libBeliefRawCache.set(lib, inner); }
  if (inner.has(obsKey)) return inner.get(obsKey);
  const belief = new BeliefState(lib, {
    registry: engine.registry || null,
    oshiCard: opp.oshi || null,
    observedOppCards: vk ? (vk.observedOppCards || {}) : {},
    observedOppCheers: vk ? (vk.observedOppCheers || {}) : {},
  });
  const val = computeRawBeliefSummary(belief, engine, opp);
  if (inner.size >= CHEER_EXP_CACHE_MAX) inner.clear();
  inner.set(obsKey, val);
  return val;
}

/** BeliefState の予測分布から「未公開手札1枚あたりの期待エール付与枚数」を算出 */
function computeExpectedCheerPerUnknownCard(belief, engine, opp) {
  if (!belief) return 0;
  try {
    const pred = belief.predictCardProbabilities({ topN: 40 });
    const denom = pred?.totalUnknownMain || 0;
    if (denom <= 0) return 0;
    let weighted = 0;
    for (const entry of pred.topCandidates || []) {
      if (!entry || entry.kind !== 'support' || entry.expectedCopies <= 0) continue;
      const card = belief.lib?.getByNumber?.(entry.number);
      if (!card) continue;
      const def = engine.registry?.get?.(entry.number);
      if (def && !def.support) continue;
      const cg = def?.ai?.cheerGain != null
        ? resolveNum(def.ai.cheerGain, { engine, player: opp, card })
        : cheerGainFromText(card.supportText);
      if (cg > 0) weighted += entry.expectedCopies * cg;
    }
    return weighted / denom;
  } catch {
    return 0;
  }
}

/** 既知手札エントリのカードオブジェクトを cardLibrary から安全に引く（opp.hand は一切見ない） */
function lookupKnownCard(cardNumber, lib) {
  if (!cardNumber || !lib) return null;
  return lib.getByNumber?.(cardNumber) || lib.get?.(cardNumber) || null;
}

/** 相手非公開手札1枚あたりの期待エール加速量をキャッシュ付きで取得 */
function getExpectedCheerPerUnknown(engine, oppIdx, opts = {}) {
  if (opts.beliefSummary && opts.beliefSummary.expectedCheerPerUnknown != null) {
    return opts.beliefSummary.expectedCheerPerUnknown;
  }
  const opp = engine.state?.players?.[oppIdx];
  if (!opp) return 0;
  const viewerIdx = 1 - oppIdx;
  const vk = engine.state?.knowledge?.viewers?.[viewerIdx] || null;
  const obsKey = makeObsKey(vk, opp.oshi?.number || '');

  if (opts.belief) {
    let inner = _beliefCheerExpCache.get(opts.belief);
    if (!inner) { inner = new Map(); _beliefCheerExpCache.set(opts.belief, inner); }
    if (inner.has(obsKey)) return inner.get(obsKey);
    const val = computeExpectedCheerPerUnknownCard(opts.belief, engine, opp);
    if (inner.size >= CHEER_EXP_CACHE_MAX) inner.clear();
    inner.set(obsKey, val);
    return val;
  }

  const lib = opts.cardLibrary || engine.cardLibrary || null;
  if (!lib || opts.useBelief === false) return 0;
  let inner = _libCheerExpCache.get(lib);
  if (!inner) { inner = new Map(); _libCheerExpCache.set(lib, inner); }
  if (inner.has(obsKey)) return inner.get(obsKey);
  const belief = new BeliefState(lib, {
    registry: engine.registry || null,
    oshiCard: opp.oshi || null,
    observedOppCards: vk ? (vk.observedOppCards || {}) : {},
    observedOppCheers: vk ? (vk.observedOppCheers || {}) : {},
  });
  const val = computeExpectedCheerPerUnknownCard(belief, engine, opp);
  if (inner.size >= CHEER_EXP_CACHE_MAX) inner.clear();
  inner.set(obsKey, val);
  return val;
}

export const WEIGHTS = {
  life: 120, // ライフ1枚差の価値（勝利条件に直結するため最も重い）
  hpRemain: 0.30, // 盤上ホロメンの残りHP1につき（生存力）
  threat: 0.35, // 盤上ホロメンの最大アーツ火力1につき（盤面の脅威）
  ready: 24, // いま支払えるアーツを持つ（即アタッカーになれる）ホロメン1体につき。
  //            攻撃機会＝ライフ奪取の機会そのもの。これを高く評価し「燃料の乗った前衛を維持して毎ターン殴る」
  //            方を、攻撃を捨てる入替（無駄バトン）より優先させる（テンポ＝勝利条件に直結）。
  centerActive: 14, // アクティブな（＝今ターン殴れる）センターがいる。毎ターンの攻撃役を絶やさない価値。
  collabActive: 6, // アクティブなコラボがいる
  handCard: 4, // 手札1枚（リソース。中身は見ない＝枚数のみ）
  holoPower: 2, // ホロパワー1枚（推しスキルの燃料）
  archiveCheer: 1, // アーカイブのエール1枚（回収・再利用の見込み）
  boardCheer: 4, // 盤上ホロメンに付いた「有用な」エール1枚（=将来使える最大アーツのコスト数まで。余剰は数えない）。
  //               1ターン1枚しか増えない貴重な資源。バトンコスト等で捨てると損になる（無駄打ち抑制）。
  archiveCheerRecoverable: 4, // アーカイブのエールでも「回収手段を持つ」プレイヤーにとっては盤面同等に価値がある
  //                            （=回収前提なら捨てても実損が小さい→回収できるデッキの正当なバトンを萎縮させない）
  lethalThreatToMe: -70, // 次の相手ターンに自センターが倒され得る
  lethalChanceToOpp: 55, // 自分が相手センターを倒し得る
  noBoard: -2000, // ステージにホロメンが居ない（実質敗北）
  noCenter: -40, // センターが空（バックから補充が要る／攻撃を受けやすい）
};

/**
 * デッキ残量リスク（デッキ切れレース 7.3.2.1）。手札ステップで引けなければ敗北なので、
 * 山が薄くなるほど加速度的に危険。互いのAIが強くなり試合が長期化するとデッキ切れ敗北が現実になる
 * （2026-07 ゲームプラン導入後のミラー戦で観測）。薄い山では任意ドロー/サーチの価値が下がり、
 * 相手の山が薄ければ長期戦（受け）も選択肢になる、をこの項で表現する。
 */
export function deckOutRisk(deckLen, oppDeckLen = null) {
  if (deckLen <= 0) return -400; // 次の手札ステップで敗北確定
  if (deckLen <= 2) return -150;
  if (deckLen <= 4) return -60;
  // 初期ホロパワー大量積み等により相手山札より大幅に薄い場合のみ、残り10枚以下から緩やかに立ち上げる
  if (oppDeckLen != null && deckLen <= 10) {
    const gap = oppDeckLen - deckLen;
    if (gap >= 5) {
      const depth = 11 - deckLen;
      const gapMult = Math.min(2.0, (gap - 4) / 4);
      return -Math.round(depth * (3 + 4 * gapMult));
    }
  }
  return 0;
}

/** カード（ホロメンカード）の最大アーツ火力（素点。特攻・修正は含まない目安） */
export function maxArtDmg(card) {
  return Math.max(0, ...((card?.arts || []).map((a) => a.dmg || 0)));
}

/** パフォーマンスステップ想定（turnPlayer=ownerIdx）で評価を実行（状態を汚さない try/finally） */
export function withAssumedPerformance(engine, ownerIdx, fn) {
  const s = engine?.state;
  if (!s || ownerIdx == null || ownerIdx < 0) return fn();
  const prevStep = s.step;
  const prevTP = s.turnPlayer;
  if (prevStep === 'performance' && prevTP === ownerIdx) return fn();
  s.step = 'performance';
  s.turnPlayer = ownerIdx;
  try {
    return fn();
  } finally {
    s.step = prevStep;
    s.turnPlayer = prevTP;
  }
}

/** エール1枚の実効倍率（パフォーマンス時オーラ予測対応・cheerCountMultiplier 非重複） */
export function effectiveCheerMult(engine, holomem, ownerIdx, cheer, { assumePerformance = true } = {}) {
  if (!holomem || !engine?.effects?.cheerCountMultiplier) return 1;
  const run = () => engine.effects.cheerCountMultiplier(holomem, ownerIdx, cheer) || 1;
  return assumePerformance ? withAssumedPerformance(engine, ownerIdx, run) : run();
}

/** ホロメンのエール配列に対する実効エール総数（パフォーマンス時オーラ予測対応） */
export function effectiveCheerCount(engine, holomem, ownerIdx, cheers = holomem?.cheers, { assumePerformance = true } = {}) {
  const arr = cheers || [];
  if (!holomem || !engine?.effects?.cheerCountMultiplier) return arr.length;
  const run = () => {
    let total = 0;
    for (const c of arr) total += engine.effects.cheerCountMultiplier(holomem, ownerIdx, c) || 1;
    return total;
  };
  return assumePerformance ? withAssumedPerformance(engine, ownerIdx, run) : run();
}

/** エール支払い可否（holomem/ownerIdx 伝播 ＋ パフォーマンス時エール倍率予測） */
export function canPayCheersPerf(engine, cheers, cost, holomem = null, ownerIdx = undefined, { assumePerformance = true } = {}) {
  if (!holomem || ownerIdx == null || ownerIdx < 0) {
    return engine._canPayCheers(cheers, cost, holomem, ownerIdx);
  }
  return assumePerformance
    ? withAssumedPerformance(engine, ownerIdx, () => engine._canPayCheers(cheers, cost, holomem, ownerIdx))
    : engine._canPayCheers(cheers, cost, holomem, ownerIdx);
}

/** 色指定リストに対する最大マッチ数（小サイズコスト用・厳密探索） */
function maxSpecificMatch(pool, specific) {
  if (specific.length === 0 || pool.length === 0) return 0;
  const used = new Array(pool.length).fill(false);
  let best = 0;
  const dfs = (si, matched) => {
    if (matched > best) best = matched;
    if (si >= specific.length) return;
    if (matched + (specific.length - si) <= best) return;
    const req = specific[si];
    for (let i = 0; i < pool.length; i++) {
      if (used[i] || !pool[i].includes(req)) continue;
      used[i] = true;
      dfs(si + 1, matched + 1);
      used[i] = false;
      if (best === specific.length) return;
    }
    dfs(si + 1, matched);
  };
  dfs(0, 0);
  return best;
}

/** コスト cost に対して cheers で満たせていない要求数（cheerCountMultiplier & 実効色エイリアス考慮） */
export function unmetCostFor(engine, cheers, cost, holomem = null, ownerIdx = undefined, { assumePerformance = true } = {}) {
  if (!holomem || ownerIdx == null || ownerIdx < 0 || !engine?.effects) {
    return unmetCost(cheers || [], cost || []);
  }
  const run = () => {
    const pool = [];
    for (const c of (cheers || [])) {
      const mult = engine.effects.cheerCountMultiplier
        ? (engine.effects.cheerCountMultiplier(holomem, ownerIdx, c) || 1)
        : 1;
      const colors = engine._cheerEffectiveColors
        ? [...engine._cheerEffectiveColors(holomem, c, ownerIdx)]
        : (c?.color ? [c.color] : []);
      for (let k = 0; k < mult; k++) pool.push(colors);
    }
    const list = cost || [];
    const specific = list.filter((c) => c !== COLORLESS);
    const anyCount = list.length - specific.length;
    const matched = maxSpecificMatch(pool, specific);
    const unmetSpec = specific.length - matched;
    const unmetAny = Math.max(0, anyCount - (pool.length - matched));
    return unmetSpec + unmetAny;
  };
  return assumePerformance ? withAssumedPerformance(engine, ownerIdx, run) : run();
}

/**
 * 盤上ホロメン1体の価値（idx 視点・正の値）。
 *   生存力（残りHP）＋ 脅威（今実際に撃てる火力を重視）＋ 即アタッカー度。
 * 脅威は「今のエールで撃てる実効火力」を主に評価する。エールが無くて撃てない大型ホロメンは
 * 火力上限(maxArtDmg)を満額では数えず、潜在ぶんを軽く見るだけ（＝燃料の無い2ndだらけの盤面を過大評価しない）。
 */
export function holomemBoardValue(engine, h, idx, attackWeight = 1) {
  // attackWeight: 「攻撃に使える度合い」。センター=1.0（毎ターン殴れる持続的アタッカー）/ コラボ=0.7（今ターンは
  // 殴れるが次の自ターン開始時にお休み＝攻撃は1回限り）/ バック・お休み=0.4（今は殴れない）。
  // 後方互換: 真偽値も受ける（true=1.0 / false=0.4）。
  const aw = attackWeight === true ? 1 : attackWeight === false ? 0.4 : attackWeight;
  const top = h.stack[0];
  const hpRemain = Math.max(0, engine.effectiveHp(h) - h.damage);
  // 今払えるアーツの火力（payable）と、まだ払えないが「エール投資が進んでいる大技」の到達度つき価値（reaching）。
  // reaching は大技に向けて貯めたエールの価値を表す＝バトン等でこのエールを捨てると評価が下がる（無駄打ちを抑制）。
  let payableDmg = 0;
  let reaching = 0;
  const mirrorGift = hasDamageMirrorGift(top);
  for (const a of (top.arts || [])) {
    const need = a.cost.length || 0;
    const unmet = unmetCostFor(engine, h.cheers, a.cost, h, idx);
    const thrBonus = bestUnmetOrMetCheerBonus(engine, h, a, idx);
    if (unmet === 0) {
      const effBase = (a.dmg || 0) + thrBonus.metDmg + thrBonus.metSpecial;
      payableDmg = Math.max(payableDmg, mirrorGift ? (effBase + Math.max(0, (a.dmg || 0) + thrBonus.metDmg)) : effBase);
      if (thrBonus.bestUnmetReach > 0) reaching = Math.max(reaching, thrBonus.bestUnmetReach);
    } else if (need > 0) {
      // どれだけコストを満たせているか（0..1）。大技に近いほど（=投資が進むほど）価値を認める。
      reaching = Math.max(reaching, (a.dmg || 0) * ((need - unmet) / need));
    }
  }
  if (payableDmg > 0) payableDmg += Math.max(0, engine.effects.artsBonus(h, idx));
  const potential = maxArtDmg(top); // エールを足せば届く火力上限（薄い将来性）
  let threat = payableDmg + reaching * 0.4 + potential * 0.1;
  // 攻撃に使える度合いで割り引く。コラボ(0.7)はセンター(1.0)より低い＝「次ターンも殴れるセンター」に主力を据える盤面を
  // 高く評価する（コラボに置きっぱなしの本命は毎ターン休んで手数が落ちるため）。バック/お休み(0.4)は今は使えない。
  threat *= aw;
  let v = hpRemain * WEIGHTS.hpRemain + threat * WEIGHTS.threat;
  if (payableDmg > 0 && aw >= 0.7) v += WEIGHTS.ready * (aw >= 1 ? 1 : 0.7); // 今すぐ攻撃に使える（センター優位）
  return v;
}

/**
 * 盤上ホロメンに付いた「有用なエール」の総数。各ホロメンで「将来使える最大アーツ（現フォーム＋同名上位フォーム）の
 * コスト枚数」を上限に数える＝アーツに必要な数までは資源として価値があるが、それを超えた余剰エールは無価値とみなす。
 * パフォーマンス時の実効倍率（cheerCountMultiplier）を考慮するため、2枚扱いオーラ込みで充足済みの上へ
 * 過剰付与してもスコアが伸びない。
 */
function usefulBoardCheers(engine, p, idx = undefined, viewerIdx = idx) {
  let n = 0;
  const effIdx = idx != null ? idx : engine.state?.players?.indexOf(p);
  const includeHand = viewerIdx == null || effIdx === viewerIdx;
  for (const h of engine._stageHolomems(p)) {
    const cap = effectiveCheerCapFor(engine, h, effIdx, engine._higherFormArts(h.stack[0]), { includeHand });
    const effCnt = effIdx >= 0 ? effectiveCheerCount(engine, h, effIdx, h.cheers) : (h.cheers || []).length;
    n += Math.min(effCnt, cap);
  }
  return n;
}

// 「アーカイブのエールを盤面ホロメンに戻す/送る」効果テキストの予測パターン（FUWAMOCO推し・フロンティアスピリット等）。
// 「アーカイブ…エール…送る/付け」の順（=回収）にマッチ。「エールをアーカイブ(へ)」（=捨てる）には誤マッチしない。
const RECOVER_CHEER_RE = /アーカイブ[^。]*エール[^。]*(送|付|つけ)/;

/**
 * プレイヤー targetIdx が「アーカイブのエールを盤面に戻す手段」を持っていそうか（フェア判定）。
 *   - 自分（targetIdx === viewerIdx）: 自分の手札・推し・盤面を参照
 *   - 相手（targetIdx !== viewerIdx）: 相手の公開情報（推し・盤面・oppHandKnown）のみ参照し、
 *     非公開手札配列 opp.hand の中身は一切覗かない。
 */
function canRecoverArchiveCheers(engine, targetIdx, viewerIdx = targetIdx, opts = {}) {
  const p = engine.state.players[targetIdx];
  const hit = (t) => !!t && RECOVER_CHEER_RE.test(t);
  if (targetIdx === viewerIdx) {
    for (const c of p.hand || []) {
      if (c.kind === 'support' && engine.registry?.get?.(c.number)?.support && hit(c.supportText)) return true;
    }
  } else {
    const vk = engine.state?.knowledge?.viewers?.[viewerIdx];
    const lib = opts.cardLibrary || opts.belief?.lib || engine.cardLibrary || null;
    for (const entry of vk?.oppHandKnown || []) {
      const c = lookupKnownCard(entry?.cardNumber, lib);
      if (c && c.kind === 'support' && engine.registry?.get?.(c.number)?.support && hit(c.supportText)) return true;
    }
  }
  const oshi = p.oshi;
  if (oshi) {
    if (hit(oshi.oshiStageText)) return true;
    if ((oshi.oshiSkills || []).some((s) => hit(s.text))) return true;
  }
  for (const h of engine._stageHolomems(p)) {
    if ((h.stack[0].keywords || []).some((kw) => hit(kw.text))) return true;
  }
  return false;
}

/** プレイヤー p（idx）の盤面総合力 */
export function boardPower(engine, p, idx) {
  const mems = engine._stageHolomems(p);
  const isTurnOwner = !engine.state || engine.state.turnPlayer === idx;
  let power = 0;
  for (const h of mems) {
    // センター=1.0（毎ターン殴れる）／自ターン中のコラボ=0.7（今ターンのみ・相手ターン中は次リセットでお休みの為0.4）／バック・お休み=0.4。
    const aw = h.rested ? 0.4 : h === p.center ? 1 : (isTurnOwner && h === p.collab) ? 0.7 : 0.4;
    power += holomemBoardValue(engine, h, idx, aw);
  }
  if (p.center && !p.center.rested) power += WEIGHTS.centerActive;
  if (isTurnOwner && p.collab && !p.collab.rested) power += WEIGHTS.collabActive;
  return power;
}

/** ホロメン h の現在の残りHP */
function remainHp(engine, h) {
  return Math.max(0, engine.effectiveHp(h) - h.damage);
}

/** このホロメンを倒した時に所有者が失うライフ枚数（Buzz=2 / 特殊指定 / 軽減 / downLifeAdd / downLifeDelta / ノーライフ） */
export function expectedLifeLossOf(h, engine = null, ownerIdx = undefined) {
  if (!h || h.noLifeOnDown) return 0;
  const card = h.stack[0];
  const base = card.extraLifeLossOnDown ?? (card.buzz ? 2 : 1);
  let adj = 0;
  if (engine?.effects?.downLifeAdjustment) {
    const effOwner = ownerIdx != null
      ? ownerIdx
      : (engine.state?.players?.findIndex((pl) => engine._stageHolomems(pl).includes(h)) ?? -1);
    if (effOwner >= 0) adj = engine.effects.downLifeAdjustment(h, effOwner) || 0;
  }
  return Math.max(0, base - (h.lifeReductionOnDown || 0) + adj);
}

/** 候補カード（Evolution先など）を基準ホロメン上に置いた時のダウン時ライフ喪失枚数 */
export function expectedLifeLossOfCard(card, baseHolomem = null, engine = null, ownerIdx = undefined) {
  if (!card) return 0;
  if (baseHolomem?.noLifeOnDown) return 0;
  const base = card.extraLifeLossOnDown ?? (card.buzz ? 2 : 1);
  let adj = 0;
  if (baseHolomem && engine?.effects?.downLifeAdjustment) {
    const effOwner = ownerIdx != null
      ? ownerIdx
      : (engine.state?.players?.findIndex((pl) => engine._stageHolomems(pl).includes(baseHolomem)) ?? -1);
    if (effOwner >= 0) {
      const savedTop = baseHolomem.stack?.[0];
      try {
        if (baseHolomem.stack) baseHolomem.stack[0] = card;
        adj = engine.effects.downLifeAdjustment(baseHolomem, effOwner) || 0;
      } finally {
        if (baseHolomem.stack) baseHolomem.stack[0] = savedTop;
      }
    }
  }
  return Math.max(0, base - (baseHolomem?.lifeReductionOnDown || 0) + adj);
}

const _cheerThrCache = new Map();
const _CHEER_THR_CACHE_MAX = 256;
const toIntJaEval = (s) => Number(String(s || '').replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 0;

/** アーツテキスト中の「このホロメンのエール枚数条件ボーナス／任意エール破棄ボーナス」を汎用抽出（キャッシュ付き） */
export function parseArtCheerThresholds(art) {
  const text = art?.text || '';
  if (!text || !/エール/.test(text)) return [];
  if (_cheerThrCache.has(text)) return _cheerThrCache.get(text);
  const out = [];
  const oshiM = text.match(/自分の推しホロメンが〈([^〉]+)〉/);
  const oshiName = oshiM ? oshiM[1] : null;
  for (const m of text.matchAll(/このホロメンに(?:([白緑赤青紫黄])|\[([白緑赤青紫黄]+)\])?エールが(?:合計)?\s*([0-9０-９]+)\s*枚以上付いているなら([^。]*)/g)) {
    const minCount = toIntJaEval(m[3]);
    if (minCount <= 0) continue;
    const reqColor = m[1] || null;
    const reqColors = m[2] ? [...m[2]] : null;
    const clause = m[4] || '';
    if (/サイコロ|オーバーしていた|バトンタッチに必要な|ゲーム中に/.test(clause)) continue;
    const bonusM = clause.match(/このアーツ[+＋]\s*([0-9０-９]+)/);
    const spM = clause.match(/特殊ダメージ\s*([0-9０-９]+)/);
    const perArchM = clause.match(/アーカイブのエール1枚につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/);
    const drawM = clause.match(/([0-9０-９]+)\s*枚引/);
    out.push({
      kind: 'threshold',
      minCount,
      reqColor,
      reqColors,
      oshiName,
      bonusDmg: bonusM ? toIntJaEval(bonusM[1]) : 0,
      specialDmg: spM ? toIntJaEval(spM[1]) : 0,
      perArchiveCheer: perArchM ? toIntJaEval(perArchM[1]) : 0,
      drawCards: drawM ? toIntJaEval(drawM[1]) : 0,
    });
  }
  const discM = text.match(/このホロメン(?:に付いている|の)(?:([白緑赤青紫黄]))?エール\s*([0-9０-９]+)\s*枚をアーカイブ(?:できる|してもよい)?[：:]?([^。]*)/);
  if (discM) {
    const minCount = toIntJaEval(discM[2]);
    const clause = discM[3] || '';
    if (minCount > 0 && /アーツ[+＋]|引く|特殊ダメージ/.test(clause)) {
      const bonusM = clause.match(/アーツ[+＋]\s*([0-9０-９]+)/);
      const perTagM = clause.match(/自分のステージの#([^\s、。を持]+)(?:を持つ)?ホロメン1人につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/);
      const drawM = clause.match(/([0-9０-９]+)\s*枚引/);
      const spM = clause.match(/特殊ダメージ\s*([0-9０-９]+)/);
      out.push({
        kind: 'discard',
        minCount,
        reqColor: discM[1] || null,
        reqColors: null,
        oshiName,
        bonusDmg: bonusM && !perTagM ? toIntJaEval(bonusM[1]) : 0,
        perTagName: perTagM ? perTagM[1] : null,
        perTagBonus: perTagM ? toIntJaEval(perTagM[2]) : 0,
        specialDmg: spM ? toIntJaEval(spM[1]) : 0,
        drawCards: drawM ? toIntJaEval(drawM[1]) : 0,
      });
    }
  }
  if (_cheerThrCache.size >= _CHEER_THR_CACHE_MAX) _cheerThrCache.clear();
  _cheerThrCache.set(text, out);
  return out;
}

/** ホロメンが「アーツダメージを与えた時: 受けているダメージと同じ数値の特殊ダメージ」ギフトを持つか */
export function hasDamageMirrorGift(card) {
  return !!(card?.keywords || []).some((k) =>
    /アーツダメージを与えた時/.test(k?.text || '')
    && /受けているダメージと同じ数値の特殊ダメージ/.test(k?.text || ''),
  );
}

/** ホロメン h の指定エール配列が閾値 thr の枚数・色・推し条件を満たすか */
export function countMatchingCheersForThr(engine, holomem, ownerIdx, thr, cheersOverride = null) {
  const cheers = cheersOverride || holomem?.cheers || [];
  if (!thr.reqColor && !thr.reqColors) return cheers.length;
  let cnt = 0;
  for (const c of cheers) {
    const cols = (engine?._cheerEffectiveColors && ownerIdx >= 0)
      ? engine._cheerEffectiveColors(holomem, c, ownerIdx)
      : new Set(c?.color ? [c.color] : []);
    if (thr.reqColor && cols.has(thr.reqColor)) cnt++;
    else if (thr.reqColors && thr.reqColors.some((rc) => cols.has(rc))) cnt++;
  }
  return cnt;
}

/** 推し前提条件のみを満たすか */
export function meetsThresholdOshi(engine, ownerIdx, thr) {
  if (!thr?.oshiName) return true;
  if (!engine || ownerIdx == null || ownerIdx < 0) return true;
  const oshi = engine.state?.players?.[ownerIdx]?.oshi;
  return !!(oshi && engine._nameIs?.(oshi, thr.oshiName));
}

const BLOOM_ORDER_EVAL = { Debut: 0, '1st': 1, '2nd': 2 };

/** 同名上位進化カードか（別名含む） */
function isSameNameHigherForm(baseCard, candCard) {
  if (!baseCard || !candCard || candCard.kind !== 'holomen') return false;
  if (baseCard.bloomLevel === 'Spot' || candCard.bloomLevel === 'Spot') return false;
  const cur = BLOOM_ORDER_EVAL[baseCard.bloomLevel];
  const next = BLOOM_ORDER_EVAL[candCard.bloomLevel];
  if (cur == null || next == null || next <= cur) return false;
  const baseNames = [baseCard.name, ...(baseCard.nameAliases || [])].filter(Boolean);
  const candNames = [candCard.name, ...(candCard.nameAliases || [])].filter(Boolean);
  return baseNames.some((n) => candNames.includes(n));
}

/** 公開・既知領域（自分の hand［includeHand時］ / archive / stage）にある同名上位進化カードのアーツ一覧 */
export function knownHigherFormArtsFor(engine, holomem, ownerIdx, { includeHand = true } = {}) {
  const top = holomem?.stack?.[0];
  if (!top || (top.bloomLevel !== 'Debut' && top.bloomLevel !== '1st')) return [];
  const p = ownerIdx != null && ownerIdx >= 0 ? engine?.state?.players?.[ownerIdx] : null;
  if (!p) return [];
  const out = [];
  const seen = new Set();
  const pushCard = (c) => {
    if (!c || !isSameNameHigherForm(top, c)) return;
    const key = c.number || c.name;
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    out.push(...(c.arts || []));
  };
  if (includeHand) {
    for (const c of (p.hand || [])) pushCard(c);
  }
  for (const c of (p.archive || [])) pushCard(c);
  for (const sh of (engine?._stageHolomems ? engine._stageHolomems(p) : [p.center, p.collab, ...(p.back || [])].filter(Boolean))) {
    for (const sc of (sh.stack || [])) pushCard(sc);
  }
  return out;
}

/** ホロメンの「実際に価値を生む最大エール枚数」（コスト長だけでなく追加エール閾値・任意破棄条件・既知の上位進化先も含む） */
export function effectiveCheerCapFor(engine, holomem, ownerIdx, higherFormArts = null, opts = {}) {
  const top = holomem?.stack?.[0];
  if (!top) return 0;
  const knownArts = knownHigherFormArtsFor(engine, holomem, ownerIdx, { includeHand: opts.includeHand !== false });
  const extraArts = Array.isArray(higherFormArts) ? higherFormArts : [];
  const allArts = [...(top.arts || []), ...knownArts, ...extraArts];
  let cap = 0;
  for (const a of allArts) {
    const cLen = (a.cost || []).length;
    if (cLen > cap) cap = cLen;
    for (const thr of parseArtCheerThresholds(a)) {
      if (!meetsThresholdOshi(engine, ownerIdx, thr)) continue;
      if (thr.minCount > cap) cap = thr.minCount;
    }
  }
  // 非2nd（Debut/1st）の主力育成枠（センターまたは現時点で最多エール保持）は、
  // 上位2ndが未公開でも汎用次段階（3エール）までは即時ハードキャップで潰さない
  if ((top.bloomLevel === 'Debut' || top.bloomLevel === '1st') && cap < 3 && ownerIdx != null && ownerIdx >= 0) {
    const p = engine?.state?.players?.[ownerIdx];
    if (p) {
      const stage = engine?._stageHolomems ? engine._stageHolomems(p) : [p.center, p.collab, ...(p.back || [])].filter(Boolean);
      const isCenter = p.center === holomem;
      const myCnt = (holomem.cheers || []).length;
      const maxCnt = stage.reduce((m, sh) => Math.max(m, (sh?.cheers || []).length), 0);
      if (isCenter || (myCnt > 0 && myCnt >= maxCnt && stage.filter((sh) => (sh?.cheers || []).length === maxCnt).length === 1)) {
        cap = 3;
      }
    }
  }
  return cap;
}

/** 1段階だけ上位のブルームアーツ一覧（次ターン相手脅威見積りで Debut→2nd の非合法2段ジャンプを防ぐ） */
function oneStepHigherFormArts(engine, card) {
  if (!engine?.cardLibrary?.byNumber || !card || card.bloomLevel === 'Spot') return [];
  const cur = BLOOM_ORDER_EVAL[card.bloomLevel];
  if (cur == null || cur >= 2) return [];
  const nextLvl = cur + 1;
  const cache = (engine.cardLibrary._oneStepHigherFormArtsCache ||= new Map());
  if (cache.has(card.number)) return cache.get(card.number);
  const names = [card.name, ...(card.nameAliases || [])].filter(Boolean);
  const arts = [];
  for (const c of engine.cardLibrary.byNumber.values()) {
    if (BLOOM_ORDER_EVAL[c.bloomLevel] !== nextLvl) continue;
    const cn = [c.name, ...(c.nameAliases || [])].filter(Boolean);
    if (names.some((n) => cn.includes(n))) arts.push(...(c.arts || []));
  }
  cache.set(card.number, arts);
  return arts;
}

/** アーツ a のエール閾値達成時／未達成時の期待火力寄与（boardPower 用・dmgBonusと二重計上しないよう注意） */
function bestUnmetOrMetCheerBonus(engine, h, art, idx) {
  const thrs = parseArtCheerThresholds(art);
  let metDmg = 0;
  let metSpecial = 0;
  let bestUnmetReach = 0;
  for (const thr of thrs) {
    if (thr.kind !== 'threshold') continue;
    if (!meetsThresholdOshi(engine, idx, thr)) continue;
    const have = countMatchingCheersForThr(engine, h, idx, thr);
    const payoff = thr.bonusDmg + thr.specialDmg;
    if (have >= thr.minCount) {
      metSpecial += thr.specialDmg;
    } else if (payoff > 0 && thr.minCount > 0 && have > 0) {
      // 閾値直前（残り1枚）は達成時のジャンプに近づくため逓増で評価し、バックDebut 0→1 への分散を抑える
      const mult = have >= thr.minCount - 1 ? 1.8 : 1.35;
      bestUnmetReach = Math.max(bestUnmetReach, payoff * (have / thr.minCount) * mult);
    }
  }
  return { metDmg, metSpecial, bestUnmetReach };
}

/** 純粋なエールデッキ加速型 SP 推しスキルか（ドロー/ダメージ/追加ターン/バフ等を伴わないもの） */
export function isCheerDeckRampSp(spSkill) {
  const t = spSkill?.text || '';
  if (!t) return false;
  if (!/自分のエールデッキ(?:から|の上から)/.test(t)) return false;
  if (!/送る/.test(t)) return false;
  if (/手札に加|手札に戻|アーツ[+＋]|特殊ダメージ|引く|ドロー|追加ターン|ダメージ/.test(t)) return false;
  return true;
}

/** 純粋エールデッキ加速型 SP の最大加速枚数をテキストから抽出 */
export function extractCheerDeckRampMax(spSkill) {
  const t = spSkill?.text || '';
  const rangeM = t.match(/([0-9０-９]+)\s*[～〜~\-]\s*([0-9０-９]+)\s*枚/);
  if (rangeM) return Math.max(1, toIntJaEval(rangeM[2]));
  const topM = t.match(/上から\s*([0-9０-９]+)\s*枚/)
    || t.match(/最大\s*([0-9０-９]+)\s*枚/)
    || t.match(/([0-9０-９]+)\s*枚まで/);
  if (topM) return Math.max(1, toIntJaEval(topM[1]));
  return 2;
}

/** 純粋エールデッキ加速型 SP がエールデッキ枯渇により恒久使用不能か */
export function isCheerDeckRampSpUnusable(engine, p) {
  if (!p || p.usedSpOshiSkillThisGame) return false;
  const spSkill = (p.oshi?.oshiSkills || []).find((sk) => sk.sp);
  if (!spSkill) return false;
  return isCheerDeckRampSp(spSkill) && (p.cheerDeck?.length || 0) === 0;
}

/** 純粋エールデッキ加速型 SP の発火タイミング分析（公開領域＋自手札のみ参照） */
export function analyzeCheerDeckRampSpTiming(engine, p, pIdx, spSkill, { includeHand = true } = {}) {
  const cdLen = p?.cheerDeck?.length || 0;
  const maxRamp = extractCheerDeckRampMax(spSkill);
  const actualRamp = Math.min(maxRamp, cdLen);
  const spCost = spSkill?.cost === 'X' ? 4 : Math.max(1, Number(spSkill?.cost) || 2);
  const hpLen = p?.holoPower?.length || 0;
  const odef = engine?.registry?.get?.(p?.oshi?.number);
  const reactiveNonSp = getActiveReactiveOshiSkills(odef, p).filter((sk) => !sk.sp && (Number(sk.cost) || 0) > 0);
  const reactiveCost = reactiveNonSp.length > 0 ? Math.max(...reactiveNonSp.map((sk) => Number(sk.cost) || 0)) : 0;
  const skText = spSkill?.text || '';
  const tagM = skText.match(/自分の#([^\s、。を持の]+)(?:を持つ)?ホロメン/);
  const nameM = skText.match(/自分の〈([^〉]+)〉/);
  const centerOnly = /自分のセンターホロメン/.test(skText) && !/割り振|ホロメン1人|自分のホロメン/.test(skText);
  const matchesTarget = (h) => {
    if (!h?.stack?.[0]) return false;
    if (centerOnly && h !== p.center) return false;
    if (tagM && !(h.stack[0].tags || []).includes(tagM[1])) return false;
    if (nameM && !engine._nameIs?.(h.stack[0], nameM[1])) return false;
    return true;
  };

  const stage = engine?._stageHolomems ? engine._stageHolomems(p) : [p.center, p.collab, ...(p.back || [])].filter(Boolean);
  const targets = stage.filter(matchesTarget);
  const has2ndOnStage = targets.some((h) => h.stack[0]?.bloomLevel === '2nd');
  const has1stOr2ndTarget = targets.some((h) => h.stack[0]?.bloomLevel === '1st' || h.stack[0]?.bloomLevel === '2nd');
  let hasBloomable2ndInHand = false;
  if (includeHand) {
    for (const h of targets) {
      if (h.stack[0]?.bloomLevel === '2nd') continue;
      if ((p.hand || []).some((c) => c?.kind === 'holomen' && c.bloomLevel === '2nd' && engine._canBloom?.(h, c))) {
        hasBloomable2ndInHand = true;
        break;
      }
    }
  }
  const hasZeroCheerSupportInHand = includeHand && !p.usedLimitedThisTurn && (p.hand || []).some((c) =>
    c?.kind === 'support' && /エールデッキ(?:の枚数)?が\s*0\s*枚/.test(c.supportText || ''));
  const emptiesCheerDeck = cdLen > 0 && cdLen <= maxRamp;
  const enablesZeroCheerSupport = hasZeroCheerSupportInHand && cdLen > 0 && cdLen <= maxRamp;

  // 今ターン中にこのSP加速で打点・アーツ解放・閾値・KO数が実際に上がるかを判定
  const opp = pIdx != null && pIdx >= 0 ? engine?.state?.players?.[1 - pIdx] : null;
  const oppFrontRem = [];
  if (opp?.center) oppFrontRem.push({ color: opp.center.stack[0]?.color, rem: remainHp(engine, opp.center) });
  if (opp?.collab) oppFrontRem.push({ color: opp.collab.stack[0]?.color, rem: remainHp(engine, opp.collab) });
  const isFirstTurnGoingFirst = (engine?._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(pIdx)
    : (engine?.state?.firstPlayer != null && pIdx === engine.state.firstPlayer && engine.state.turn === 1)) && !p.forcePerformanceStep;

  let immediateArtUnlock = false;
  let immediateThrUnlock = false;
  let immediateKO = false;
  let immediateDmgGain = 0;

  if (!isFirstTurnGoingFirst && actualRamp > 0 && targets.length > 0) {
    const canCollabBack = !centerOnly && !p.collab && !p.usedCollabThisTurn;
    const attackers = targets.filter((h) => {
      if (h.rested || h._artsUsedTurn === engine?.state?.turn) return false;
      if (h === p.center || h === p.collab) return true;
      return canCollabBack && h.stack[0]?.bloomLevel === '2nd';
    });
    for (const h of attackers) {
      const formCards = [h.stack[0]];
      if (includeHand) {
        for (const hc of (p.hand || [])) {
          if (hc?.kind === 'holomen' && engine._canBloom?.(h, hc)) formCards.push(hc);
        }
      }
      const cheersNow = h.cheers || [];
      for (const card of formCards) {
        const saved = h.stack[0];
        h.stack[0] = card;
        try {
          let bestNow = 0;
          let bestAfter = 0;
          let canNowAny = false;
          for (const a of (card.arts || [])) {
            const unmet = unmetCostFor(engine, cheersNow, a.cost, h, pIdx);
            const baseNow = artDamageVs(engine, h, a, opp?.center?.stack?.[0]?.color, pIdx);
            let thrNow = 0;
            let thrAfter = 0;
            let thrUnlocks = false;
            const thrs = parseArtCheerThresholds(a);
            for (const thr of thrs) {
              if (!meetsThresholdOshi(engine, pIdx, thr)) continue;
              const have = countMatchingCheersForThr(engine, h, pIdx, thr, cheersNow);
              if (thr.kind === 'threshold') {
                const pay = (thr.bonusDmg || 0) + (thr.specialDmg || 0);
                if (have >= thr.minCount) thrNow += pay;
                else if (have + actualRamp >= thr.minCount && pay > 0) {
                  thrAfter += pay;
                  thrUnlocks = true;
                }
              } else if (thr.kind === 'discard') {
                let pay = (thr.bonusDmg || 0) + (thr.specialDmg || 0);
                if (thr.perTagName) {
                  pay += stage.filter((sh) => (sh.stack?.[0]?.tags || []).includes(thr.perTagName)).length * (thr.perTagBonus || 0);
                }
                if (have < thr.minCount && have + actualRamp >= thr.minCount && pay >= 60) {
                  const neededForKO = oppFrontRem.some((t) => t.rem > 0 && baseNow < t.rem && baseNow + pay >= t.rem);
                  if (neededForKO || oppFrontRem.length === 0) {
                    thrAfter += pay;
                    thrUnlocks = true;
                  }
                }
              }
            }
            const curTot = unmet === 0 ? (baseNow + thrNow + artBuiltInSpecialDmgToCenter(engine, h, a, pIdx, cheersNow)) : 0;
            if (unmet === 0) canNowAny = true;
            if (curTot > bestNow) bestNow = curTot;
            if (unmet <= actualRamp) {
              const afterTot = baseNow + thrNow + thrAfter;
              if (unmet > 0 && afterTot > 0 && !canNowAny) immediateArtUnlock = true;
              if (thrUnlocks) immediateThrUnlock = true;
              if (afterTot > bestAfter) bestAfter = afterTot;
              if (oppFrontRem.some((t) => t.rem > 0 && curTot < t.rem && afterTot >= t.rem)) {
                immediateKO = true;
              }
            }
          }
          if (bestAfter - bestNow > immediateDmgGain) immediateDmgGain = bestAfter - bestNow;
          if (bestNow === 0 && bestAfter >= 80) immediateArtUnlock = true;
        } finally {
          h.stack[0] = saved;
        }
      }
    }
  }

  const immediatePayoff = immediateArtUnlock || immediateThrUnlock || immediateKO;
  const isEarlyNo2nd = !has2ndOnStage && !hasBloomable2ndInHand;
  const depletesAllHp = hpLen <= spCost;
  const richHp = hpLen >= spCost + Math.max(1, reactiveCost);
  const shouldHold = cdLen > 0
    && !immediatePayoff
    && !emptiesCheerDeck
    && cdLen > maxRamp + 2
    && depletesAllHp
    && isEarlyNo2nd
    && (p?.life?.length ?? 5) > 2;
  const isHighValue = cdLen > 0 && (
    immediatePayoff
    || emptiesCheerDeck
    || enablesZeroCheerSupport
    || (richHp && (has2ndOnStage || (has1stOr2ndTarget && cdLen <= maxRamp + 2)))
  );

  return {
    cdLen,
    maxRamp,
    actualRamp,
    spCost,
    hpLen,
    reactiveCost,
    emptiesCheerDeck,
    enablesZeroCheerSupport,
    has2ndOnStage,
    hasBloomable2ndInHand,
    has1stOr2ndTarget,
    immediateArtUnlock,
    immediateThrUnlock,
    immediateKO,
    immediateDmgGain,
    immediatePayoff,
    isEarlyNo2nd,
    depletesAllHp,
    richHp,
    shouldHold,
    isHighValue,
  };
}

/** アーツテキストに内蔵された条件なしの相手センター向け特殊ダメージ基礎値（公開到達打点補助） */
export function artBuiltInSpecialDmgToCenter(engine, attackerH, art, attackerIdx, cheersOverride = null) {
  const text = art?.text || '';
  if (!text || !/特殊ダメージ/.test(text)) return 0;
  if (/サイコロ|オーバーしていた|アーカイブできる|バトンタッチに必要な|ゲーム中に/.test(text)) return 0;
  const cheers = cheersOverride || attackerH.cheers || [];
  const cm = text.match(/このホロメンに([白緑赤青紫黄])エールが付いているなら/);
  if (cm && !cheers.some((c) => engine._cheerEffectiveColors(attackerH, c, attackerIdx).has(cm[1]))) return 0;
  const cntM = text.match(/このホロメンに(?:([白緑赤青紫黄])|\[([白緑赤青紫黄]+)\])?エールが(?:合計)?\s*([0-9０-９]+)\s*枚以上付いているなら/);
  if (cntM) {
    const reqColor = cntM[1] || null;
    const reqColors = cntM[2] ? [...cntM[2]] : null;
    const need = toIntJaEval(cntM[3]);
    const have = countMatchingCheersForThr(engine, attackerH, attackerIdx, { reqColor, reqColors }, cheers);
    if (have < need) return 0;
  }
  const m = text.match(/相手の(?:センターホロメンとコラボホロメン|センターホロメンかコラボホロメン|センターホロメン|ホロメン(?:1人)?)に特殊ダメージ\s*([0-9０-９]+)/);
  if (!m) return 0;
  return toIntJaEval(m[1]);
}

/** 次ターンのリセットステップでお休みにならない（またはコラボ移動禁止で残る）ホロメンか */
function skipsResetRestForThreat(engine, h, ownerIdx) {
  if (!h) return false;
  if (h.skipResetRest) return true;
  const def = engine.registry?.get?.(h.stack?.[0]?.number);
  if (def?.noRestOnReset && def.noRestOnReset(h, engine, ownerIdx)) return true;
  if (def?.skipResetRest && (typeof def.skipResetRest === 'function' ? def.skipResetRest(h, engine, ownerIdx) : true)) return true;
  if ((engine.state?.modifiers || []).some((m) => (m.kind === 'noRestOnReset' || m.kind === 'skipResetRest')
    && (m.ownerIdx == null || m.ownerIdx === ownerIdx)
    && (m.targetUid == null || m.targetUid === h.uid)
    && (!m.targetUids || (h.uid != null && m.targetUids.includes(h.uid)))
    && (!m.match || m.match(h)))) return true;
  return isFrontlineMoveBlocked(engine.state, h, ownerIdx);
}

/**
 * 候補アタッカーごとの「追加エール k 枚 (0..budget) を割り当てた時の最大到達打点カーブ」を算出。
 *   - 総合ルール 7.2.3: 次ターン予測(includeBackAttackers && turnPlayer !== attackerIdx)では、
 *     現在の collab はリセットでお休みになってバックへ戻るため除外する（お休み無効・移動禁止を除く）。
 *   - baseAt[k]: 現フォームのみ / evoAt[k]: 1段階上位ブルーム込み（手札が1枚以上ある場合のみ）。
 */
function attackerDamageCurves(engine, attacker, attackerIdx, defColor, {
  extraCheers = 0,
  includeBackAttackers = false,
  includeHigherForms = false,
  includeSpecial = false,
  includeMirror = false,
} = {}) {
  if (!attacker) return [];
  const budget = Math.max(0, Math.min(6, Math.floor(extraCheers || 0)));
  const isNextTurn = includeBackAttackers && engine.state?.turnPlayer !== attackerIdx;
  const allowEvo = includeHigherForms;

  const pool = [];
  if (attacker.center) pool.push({ h: attacker.center, isBack: false });
  if (attacker.collab) {
    if (!isNextTurn || skipsResetRestForThreat(engine, attacker.collab, attackerIdx)) {
      pool.push({ h: attacker.collab, isBack: false });
    }
  }
  if (includeBackAttackers) {
    for (const b of (attacker.back || [])) {
      if (b) pool.push({ h: b, isBack: true });
    }
  }

  const curves = [];
  for (const { h, isBack } of pool) {
    if (!h || h.rested) continue;
    const baseAt = new Array(budget + 1).fill(0);
    const fill = (arr, arts) => {
      for (const a of arts) {
        const need = canPayCheersPerf(engine, h.cheers, a.cost, h, attackerIdx)
          ? 0
          : unmetCostFor(engine, h.cheers, a.cost, h, attackerIdx);
        if (need > budget) continue;
        const baseArt = artDamageVs(engine, h, a, defColor, attackerIdx);
        const spArt = includeSpecial ? artBuiltInSpecialDmgToCenter(engine, h, a, attackerIdx) : 0;
        const mirror = (includeMirror && baseArt > 0 && hasDamageMirrorGift(h.stack[0])) ? baseArt : 0;
        const d = baseArt + spArt + mirror;
        if (d <= 0) continue;
        for (let k = need; k <= budget; k++) {
          if (d > arr[k]) arr[k] = d;
        }
      }
    };
    fill(baseAt, h.stack[0].arts || []);
    const evoAt = allowEvo ? [...baseAt] : baseAt;
    if (allowEvo) {
      fill(evoAt, oneStepHigherFormArts(engine, h.stack[0]));
    }
    if (evoAt[budget] > 0) {
      curves.push({ h, isBack, baseAt, evoAt });
    }
  }
  return curves;
}

/** 共有エール予算 budget を最大2体の相異なるアタッカーに配分した時の最大合計打点 */
function bestSharedBudgetTotal(curves, budget, { allowTwoBacks = true, maxEvoUsers = 1 } = {}) {
  if (curves.length === 0) return 0;
  const B = Math.max(0, Math.min(6, Math.floor(budget || 0)));
  let best = 0;
  for (let i = 0; i < curves.length; i++) {
    const ci = curves[i];
    const single = maxEvoUsers >= 1 ? ci.evoAt[B] : ci.baseAt[B];
    if (single > best) best = single;
    for (let j = i + 1; j < curves.length; j++) {
      const cj = curves[j];
      if (!allowTwoBacks && ci.isBack && cj.isBack) continue;
      for (let k = 0; k <= B; k++) {
        const k2 = B - k;
        const baseSum = ci.baseAt[k] + cj.baseAt[k2];
        if (baseSum > best) best = baseSum;
        if (maxEvoUsers >= 1) {
          const e1 = ci.evoAt[k] + cj.baseAt[k2];
          if (e1 > best) best = e1;
          const e2 = ci.baseAt[k] + cj.evoAt[k2];
          if (e2 > best) best = e2;
        }
        if (maxEvoUsers >= 2) {
          const eBoth = ci.evoAt[k] + cj.evoAt[k2];
          if (eBoth > best) best = eBoth;
        }
      }
    }
  }
  return best;
}

/**
 * 公開情報のみに基づく相手次ターンの現実的な最大到達打点見積り（Buzzリスク制御等）。
 *   - maxSingle: 相手ステージのアクティブなホロメン1体が現在エール＋extraCheers(既定+1)＋公開バフ・特攻で出せる最大単体打点
 *   - maxTurnTotal: 同条件・共有エール予算内での上位2体合計打点（1ターンに倒され得る現実的上限）
 *   - 非公開情報（opp.hand要素 / opp.deck / 未公開進化先 higherFormArts）は一切参照しない
 */
export function estimateOppReachDamage(engine, attacker, attackerIdx, targetCard, {
  extraCheers = 1,
  includeBackAttackers = true,
} = {}) {
  if (!attacker || !targetCard) return { maxSingle: 0, maxTurnTotal: 0 };
  const defColor = targetCard.color ?? null;
  const B = Math.max(0, Math.min(6, Math.floor(extraCheers || 0)));
  const curves = attackerDamageCurves(engine, attacker, attackerIdx, defColor, {
    extraCheers: B,
    includeBackAttackers,
    includeHigherForms: false,
    includeSpecial: true,
    includeMirror: true,
  });
  let maxSingle = 0;
  for (const c of curves) {
    if (c.baseAt[B] > maxSingle) maxSingle = c.baseAt[B];
  }
  const allowTwoBacks = !(includeBackAttackers && attacker.center);
  return {
    maxSingle,
    maxTurnTotal: bestSharedBudgetTotal(curves, B, { allowTwoBacks, maxEvoUsers: 0 }),
  };
}

/** プレイヤーのフロント Buzz（ダウン時2ライフ以上喪失）が相手公開打点で即敗北圏内にある場合の安全ペナルティ */
function buzzFrontExposurePenalty(engine, defender, attacker, attackerIdx) {
  const defLife = defender?.life?.length ?? 0;
  if (defLife >= 4 || defLife <= 0) return 0;
  const defIdx = 1 - attackerIdx;
  const allowZones = engine.effects?.oppArtsTargetZones ? engine.effects.oppArtsTargetZones(defender, defIdx) : null;
  let penalty = 0;
  for (const [z, fh] of [['center', defender?.center], ['collab', defender?.collab]]) {
    if (!fh) continue;
    if (allowZones && !allowZones.includes(z)) continue;
    const loss = expectedLifeLossOf(fh, engine, defIdx);
    if (loss < 2 || defLife > loss + 1) continue;
    const rem = remainHp(engine, fh);
    if (rem <= 0) continue;
    const reach = estimateOppReachDamage(engine, attacker, attackerIdx, fh.stack[0], { extraCheers: 1, includeBackAttackers: true });
    const threat = Math.max(reach.maxSingle, reach.maxTurnTotal);
    if (threat >= rem) {
      penalty -= defLife <= loss ? 60 : 20;
    }
  }
  return penalty;
}

/** 反応型推しスキル（onDamageDealtOshiSkills / onDownOshiSkill / onCheerArchivedBatchOshiSkill）の未消費一覧 */
function getActiveReactiveOshiSkills(odef, p) {
  const out = [];
  if (!odef || !p) return out;
  if (Array.isArray(odef.onDamageDealtOshiSkills)) {
    for (const sk of odef.onDamageDealtOshiSkills) {
      if (sk && !(sk.sp && p.usedSpOshiSkillThisGame)) out.push(sk);
    }
  }
  if (odef.onDownOshiSkill && !(odef.onDownOshiSkill.sp && p.usedSpOshiSkillThisGame)) {
    out.push(odef.onDownOshiSkill);
  }
  if (odef.onCheerArchivedBatchOshiSkill && !(odef.onCheerArchivedBatchOshiSkill.sp && p.usedSpOshiSkillThisGame)) {
    out.push(odef.onCheerArchivedBatchOshiSkill);
  }
  if (odef.onSpecialDamageDealtOshiSkill && !(odef.onSpecialDamageDealtOshiSkill.sp && p.usedSpOshiSkillThisGame)) {
    out.push(odef.onSpecialDamageDealtOshiSkill);
  }
  return out;
}

/** ライフ減少/低ライフ参照シナジーがあるか（非公開の相手手札は一切見ない） */
function hasLostLifeScaling(engine, p, isViewer) {
  const re = /減っているライフ|ライフが\s*[0-9０-９]+\s*以下/;
  const hasRe = (c) => {
    if (!c) return false;
    if (c.oshiStageText && re.test(c.oshiStageText)) return true;
    if ((c.oshiSkills || []).some((sk) => re.test(sk?.text || ''))) return true;
    if ((c.arts || []).some((a) => re.test(a?.text || ''))) return true;
    if ((c.keywords || []).some((k) => re.test(k?.text || ''))) return true;
    if (c.supportText && re.test(c.supportText)) return true;
    return false;
  };
  if (hasRe(p?.oshi)) return true;
  for (const h of engine._stageHolomems(p)) {
    if (hasRe(h.stack?.[0])) return true;
  }
  if (isViewer) {
    for (const hc of (p?.hand || [])) {
      if (hasRe(hc)) return true;
    }
  }
  return false;
}

/** 初期ライフ基準のライフ価値（通常5/6枚は従来互換、初期ライフ7枚超の非対称戦はシグモイド飽和を防止） */
function effectiveLifeScore(engine, p, isViewer) {
  const initLife = p?.initialLife || p?.oshi?.life || 5;
  const curLife = p?.life?.length ?? 0;
  if (initLife <= 6) return curLife * WEIGHTS.life;
  if (curLife <= 0) return 0;
  if (curLife === 1) return 1.0 * WEIGHTS.life;
  if (curLife === 2) return 2.0 * WEIGHTS.life;
  if (curLife === 3) return 2.85 * WEIGHTS.life;
  const lostScaling = hasLostLifeScaling(engine, p, isViewer);
  const span = Math.max(1, initLife - 3);
  const fullTarget = lostScaling ? 5.30 : 5.45;
  const exp = lostScaling ? 0.65 : 0.70;
  const t = Math.min(1, (curLife - 3) / span);
  let units = 2.85 + (fullTarget - 2.85) * Math.pow(t, exp);
  if (curLife > initLife) units += (curLife - initLife) * 0.25;
  return units * WEIGHTS.life;
}

/** 自分自身の公開手札＋装着済み装備におけるシナジー装備保有価値（相手手札は一切見ない） */
function ownSynergyEquipValue(engine, me, idx) {
  if (!me) return 0;
  const equipTypes = new Set(['ツール', 'マスコット', 'ファン']);
  const tags = new Set();
  const names = new Set();
  const stage = engine._stageHolomems(me);
  const collectFromText = (txt) => {
    if (!txt) return;
    if (/ツール|マスコット|ファン/.test(txt)) {
      for (const m of txt.matchAll(/#([^\s、。を持の]+?)(?:を持つ|の)?(?:ツール|マスコット|ファン)/g)) {
        if (m[1]) tags.add(m[1]);
      }
      for (const m of txt.matchAll(/#([^\s、。を持の]+?)[^\n。]{0,16}(?:ツール|マスコット|ファン)/g)) {
        if (m[1]) tags.add(m[1]);
      }
    }
    for (const m of txt.matchAll(/〈([^〉]+)〉/g)) {
      if (m[1]) names.add(m[1]);
    }
  };
  if (me.oshi) {
    collectFromText(me.oshi.oshiStageText);
    for (const sk of (me.oshi.oshiSkills || [])) collectFromText(sk?.text);
  }
  for (const h of stage) {
    const top = h.stack?.[0];
    if (!top) continue;
    for (const a of (top.arts || [])) collectFromText(a?.text);
    for (const k of (top.keywords || [])) collectFromText(k?.text);
  }
  for (const hc of (me.hand || [])) {
    if (hc?.kind !== 'holomen' || hc.bloomLevel !== '2nd') continue;
    for (const a of (hc.arts || [])) collectFromText(a?.text);
    for (const k of (hc.keywords || [])) collectFromText(k?.text);
  }
  if (tags.size === 0 && names.size === 0) return 0;

  const isSynergyEquip = (c) => {
    if (!c || c.kind !== 'support' || !equipTypes.has(c.supportType)) return false;
    if (c.name && names.has(c.name)) return true;
    return (c.tags || []).some((tg) => tags.has(tg));
  };
  const matchedHandNames = new Set();
  const matchedAttachedNames = new Set();
  for (const c of (me.hand || [])) {
    if (isSynergyEquip(c)) matchedHandNames.add(c.name || c.number);
  }
  for (const h of stage) {
    for (const att of (h.attachments || [])) {
      if (isSynergyEquip(att)) matchedAttachedNames.add(att.name || att.number);
    }
  }
  const allMatched = new Set([...matchedHandNames, ...matchedAttachedNames]);
  if (allMatched.size === 0) return 0;
  return Math.min(2, allMatched.size) * 24 + Math.min(2, matchedAttachedNames.size) * 4;
}

/**
 * 推しリソース価値（未消費SP推しスキル権利価値 + SP/反応型到達までのホロパワー貯蓄カーブ + 追加ターン権利）。
 * 空撃ち・効果不発でSP権利を消費した盤面や、反応型推しスキル閾値を割った盤面が明確に低評価になるようにする。
 */
function oshiResourceDelta(engine, p, pIdx, viewerIdx = pIdx) {
  let v = 0;
  const oshi = p?.oshi;
  if (!oshi) return 0;
  const odef = engine.registry?.get?.(oshi.number);
  const spSkill = (oshi.oshiSkills || []).find((sk) => sk.sp);
  const hpLen = p.holoPower?.length || 0;
  if (spSkill && !p.usedSpOshiSkillThisGame && !isCheerDeckRampSpUnusable(engine, p)) {
    const spCostNum = spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3);
    const customReserve = odef?.spOshiSkill?.ai?.reserveValue;
    const isPureCheerRamp = isCheerDeckRampSp(spSkill);
    let rightVal;
    if (typeof customReserve === 'number' && Number.isFinite(customReserve)) {
      rightVal = customReserve;
    } else if (isPureCheerRamp) {
      const timing = analyzeCheerDeckRampSpTiming(engine, p, pIdx, spSkill, { includeHand: viewerIdx == null || pIdx === viewerIdx });
      if (timing.shouldHold) {
        rightVal = Math.min(88, 60 + spCostNum * 8);
      } else if (timing.immediatePayoff || timing.emptiesCheerDeck || timing.enablesZeroCheerSupport) {
        rightVal = Math.min(18, Math.max(8, Math.min(3, timing.cdLen) * 6));
      } else {
        rightVal = Math.min(36, Math.max(12, Math.min(3, timing.cdLen) * 12));
      }
    } else {
      rightVal = Math.min(115, 70 + spCostNum * 8);
    }
    v += rightVal;
    // SP必要コストに向けたホロパワー貯蓄カーブ（基本値 WEIGHTS.holoPower=2 への上乗せ分）
    const upto = Math.min(hpLen, spCostNum);
    for (let i = 1; i <= upto; i++) {
      // 短期2ドロー等に負けてSP必要値へ到達しない事態を防ぐ貯蓄カーブ（i=1:+8 → i=4:+23、累計+62）
      v += (3 + i * 5.0);
    }
  } else {
    let normalCurve = 0;
    if (!spSkill) {
      // SP無しデッキ（FUWAMOCO・轟はじめ等）: 通常推しスキル／閾値ボーナスに向けたホロパワー貯蓄を評価
      const normalSkill = (oshi.oshiSkills || []).find((sk) => !sk.sp);
      if (normalSkill) {
        const skText = normalSkill.text || '';
        const thrM = skText.match(/さらに、?\s*([0-9０-９]+)\s*枚以上/)
          || skText.match(/自分のホロパワー(?:が|を)\s*([0-9０-９]+)\s*枚以上/);
        const thrNum = thrM
          ? (Number(String(thrM[1]).replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 0)
          : 0;
        const oshiCostNum = normalSkill.cost === 'X'
          ? (thrNum > 0 ? thrNum : 2)
          : Math.max(1, Math.max(engine._effectiveOshiCost(normalSkill, pIdx), thrNum));
        const skipFn = odef?.oshiSkill?.aiSkip || odef?.oshiSkill?.ai?.aiSkip || odef?.ai?.aiSkip;
        let skipped = false;
        if (skipFn) {
          try { skipped = !!(typeof skipFn === 'function' ? skipFn(engine, pIdx, normalSkill) : skipFn); } catch { skipped = false; }
        }
        if (thrNum > 0 && normalSkill.cost === 'X') {
          // 閾値バースト型 [-X] スキル: 閾値到達まで逓増カーブで温存を促す（i=1..thrNum）
          const upto = Math.min(hpLen, thrNum);
          for (let i = 1; i <= upto; i++) normalCurve += 4 + i * 2.5;
        } else {
          const perHp = skipped ? 3 : 5;
          normalCurve += Math.min(hpLen, oshiCostNum) * perHp;
        }
      }
    }
    // 反応型非SP推しスキル（onDamageDealtOshiSkills / onDownOshiSkill / onCheerArchivedBatchOshiSkill）の閾値保護
    const reactiveNonSp = getActiveReactiveOshiSkills(odef, p).filter((sk) => !sk.sp && (Number(sk.cost) || 0) > 0);
    let reactiveCurve = 0;
    let reactiveReadyBonus = 0;
    if (reactiveNonSp.length > 0) {
      const rCost = Math.max(...reactiveNonSp.map((sk) => Number(sk.cost) || 0));
      const upto = Math.min(hpLen, rCost);
      for (let i = 1; i <= upto; i++) reactiveCurve += 4 + i * 3.5;
      if (hpLen >= rCost) {
        reactiveReadyBonus = 16;
        const opp = engine.state?.players?.[1 - pIdx];
        const hasReArtsFront = [p.center, p.collab].some((h) => h && !h.rested
          && (h.stack?.[0]?.arts || []).some((a) => /もう\s*1\s*回使える/.test(a?.text || '')));
        if ((p.life?.length ?? 5) <= 2 || (opp?.life?.length ?? 5) <= 2 || hasReArtsFront) {
          reactiveReadyBonus += 12;
        }
      }
    }
    v += Math.max(normalCurve, reactiveCurve) + reactiveReadyBonus;
  }
  // 追加ターン獲得済み（時間の典獄等）の即時価値（地平線外で取りこぼさないための安全評価）
  const extraTurns = (engine.state?.extraTurnQueue || []).filter((x) => x === pIdx).length;
  if (extraTurns > 0) v += extraTurns * 160;
  // 相手センター撃破時ライフ-1等の有効なターン修飾子（onSourceDown）の即時価値
  const oppForMod = engine.state?.players?.[1 - pIdx];
  if (oppForMod?.center && (engine.state?.modifiers || []).some((m) =>
    m.kind === 'onSourceDown' && m.ownerIdx === pIdx
    && (m.fromTurn == null || engine.state.turn >= m.fromTurn)
    && /相手のライフ-1/.test(m.description || '')
    && engine._stageHolomems(p).some((h) => !m.match || m.match(h)),
  )) {
    v += 65;
  }
  // サイコロ出目固定ターン修飾子（diceFixed: 幸運兎 等）の即時価値（攻撃可能なダイスアーツ持ち在場時）
  const diceFixedMod = (engine.state?.modifiers || []).find((m) => m.kind === 'diceFixed'
    && m.ownerIdx === pIdx
    && !m.used
    && (m.value || 0) >= 4
    && (m.fromTurn == null || engine.state.turn >= m.fromTurn));
  if (diceFixedMod && p && (engine.state.turnPlayer === pIdx)) {
    const fixedVal = Number(diceFixedMod.value) || 0;
    let bestDiceGain = 0;
    for (const h of [p.center, p.collab]) {
      if (!h || h.rested || h._artsUsedTurn === engine.state.turn) continue;
      for (const a of (h.stack[0]?.arts || [])) {
        const at = a?.text || '';
        if (!/サイコロ/.test(at)) continue;
        if (!canPayCheersPerf(engine, h.cheers, a.cost, h, pIdx)) continue;
        let g = 35;
        const cntM = at.match(/サイコロを\s*([0-9０-９]+)\s*回/);
        const stackCnt = /重なっているホロメン1枚につき、?サイコロを1回/.test(at) ? Math.max(1, (h.stack?.length || 1) - 1) : 0;
        const nDice = cntM ? (Number(String(cntM[1]).replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 1) : (stackCnt || 1);
        const sumGain = Math.max(0, nDice * (fixedVal - 3.5));
        const perPipM = at.match(/合計数\s*1につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/);
        if (perPipM) g += sumGain * (Number(String(perPipM[1]).replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 0) * 0.6;
        const drawUntilM = at.match(/合計数が\s*([0-9０-９]+)\s*以上なら[^。]*?手札が\s*([0-9０-９]+)\s*枚になるまで/);
        if (drawUntilM) {
          const thr = Number(String(drawUntilM[1]).replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 0;
          const tgt = Number(String(drawUntilM[2]).replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 0;
          if (nDice * fixedVal >= thr) {
            const gainCards = Math.min(Math.max(0, tgt - (p.hand?.length || 0)), Math.max(0, (p.deck?.length || 0) - 2));
            g += gainCards * 16;
          }
        }
        const kwText = (h.stack[0]?.keywords || []).map((k) => k.text || '').join(' ');
        if (/偶数なら[^。]*?([0-9０-９]+)\s*枚引/.test(kwText) && (nDice * fixedVal) % 2 === 0) g += 28;
        if (g > bestDiceGain) bestDiceGain = g;
      }
    }
    if (bestDiceGain > 0) v += Math.min(130, bestDiceGain);
  }
  return v;
}

/**
 * 公開情報と BeliefState だけから、防御側色 defColor に対する「未確認の特攻(+50)」上乗せ期待値を見積もる。
 *   - 相手ステージの到達可能アーツで既に特攻一致がある場合は呼び出し元で 0 とすること（二重加算防止）
 *   - 公開アーカイブ/既知手札に特攻一致カードがあれば確実に +50 警戒
 *   - BeliefState の tokkouByDefColor 期待枚数が 2.0 以上なら +50、0.6未満（完全に別色の単色デッキ等）なら 0
 *   - 非公開領域（opp.hand / opp.deck / life / cheerDeck）は一切参照しない
 */
export function estimateTokkouThreatAddon(engine, opp, oppIdx, defColor, opts = {}) {
  if (!opp || !defColor || defColor === COLORLESS) return 0;
  const viewerIdx = 1 - oppIdx;
  const vk = engine.state?.knowledge?.viewers?.[viewerIdx] || null;
  const lib = opts.cardLibrary || opts.belief?.lib || engine.cardLibrary || null;

  const hasTokkouVs = (card) => !!card && card.kind === 'holomen'
    && (card.arts || []).some((a) => (a.tokkou || []).some((tk) => tk?.color === defColor));

  // 1) 公開領域（相手アーカイブ・確定判明済み相手手札）に特攻カードが既に見えている
  if ((opp.archive || []).some(hasTokkouVs)) return 50;
  for (const entry of (vk?.oppHandKnown || [])) {
    if (hasTokkouVs(lookupKnownCard(entry?.cardNumber, lib))) return 50;
  }

  // 2) BeliefState の未公開カード分布から現実的に見積もる
  const summary = opts.beliefSummary || buildBeliefThreatSummary(engine, oppIdx, opts);
  if (summary?.tokkouByDefColor) {
    const tokExp = summary.tokkouByDefColor.get(defColor) || 0;
    if (tokExp >= 2.0) return 50;
    if (tokExp >= 0.6) return Math.round(50 * ((tokExp - 0.5) / 2.5));
    return 0;
  }

  // 3) フォールバック（Belief/CardLibrary 未指定の軽量テスト環境）: 公開色から単色判定
  const pubColors = new Set();
  const addColor = (col) => { if (col && col !== COLORLESS) pubColors.add(col); };
  if (opp.oshi?.color) addColor(opp.oshi.color);
  for (const col of opp.oshi?.colors || []) addColor(col);
  for (const h of engine._stageHolomems(opp)) {
    addColor(h.stack[0]?.color);
    for (const c of h.cheers || []) addColor(c?.color);
  }
  for (const c of opp.archive || []) {
    if (c?.kind === 'holomen' || c?.kind === 'cheer') addColor(c.color);
  }
  if (pubColors.size === 0) return 25;
  if (pubColors.size === 1) return 0; // 単色公開かつアーカイブ等にも特攻未確認
  return 25;
}

const _pairNamesCache = new Map();
const PAIR_CACHE_MAX = 32;

/**
 * ペア/コア名称群（〈フワワ〉＆〈モココ〉等）のステージ同時共存評価。
 * 非公開領域（player.deck / opp.hand / opp.deck）は一切覗かない。
 */
function pairCoexistenceDelta(engine, p, pIdx, isViewer) {
  if (!p) return 0;
  const stage = engine._stageHolomems(p);
  if (stage.length === 0) return 0;
  const cards = [];
  for (const h of stage) {
    for (const c of h.stack || []) cards.push(c);
    for (const c of h.attachments || []) cards.push(c);
  }
  for (const c of p.archive || []) cards.push(c);
  if (isViewer) {
    for (const c of p.hand || []) cards.push(c);
    const initDeck = engine._replayInfo?.decks?.[pIdx]?.deck;
    if (Array.isArray(initDeck)) for (const c of initDeck) cards.push(c);
  }
  const nums = new Set();
  for (const c of cards) if (c?.number) nums.add(c.number);
  const key = (isViewer ? 'v' : 'o') + '|' + (p.oshi?.number || '') + '|' + [...nums].sort().join(',');
  let pairNames = _pairNamesCache.get(key);
  if (!pairNames) {
    const prof = detectProfile(nums, p.oshi?.number || null);
    pairNames = detectPairNames(cards, p.oshi || null, prof);
    if (_pairNamesCache.size >= PAIR_CACHE_MAX) _pairNamesCache.clear();
    _pairNamesCache.set(key, pairNames);
  }
  if (!pairNames || pairNames.length < 2) return 0;

  let present = 0;
  for (const nm of pairNames) {
    if (stage.some((h) => engine._nameIs(h.stack[0], nm))) present++;
  }
  if (present === pairNames.length) return 26;
  if (present === 0) return -30;
  return -(pairNames.length - present) * 28;
}

/**
 * 相手が次ターンに付けられそうな追加エール枚数のフェアな見積り（カンニングゼロ）。
 *   1. 基本エール1枚
 *   2. 公開盤面の付与効果（コラボ/ブルーム/ギフト）
 *   3. state.knowledge の oppHandKnown で確実に判明している手札サポート（opp.hand は一切覗かない）
 *   4. 未公開手札枚数 × BeliefState によるエール加速サポート期待値
 *      （state.knowledge / cardLibrary が無い単体モックテスト局面でも安全にフォールバック動作する）
 */
export function opponentExtraCheerProjection(engine, oppIdx, opts = {}) {
  const opp = engine.state?.players?.[oppIdx];
  if (!opp) return 1;
  let effGain = 0;
  for (const h of engine._stageHolomems(opp)) {
    for (const kw of (h.stack[0].keywords || [])) {
      if (/コラボ|ブルーム|ギフト/.test(kw.subtype || '')) effGain = Math.max(effGain, cheerGainFromText(kw.text));
    }
  }
  const viewerIdx = 1 - oppIdx;
  const vk = engine.state?.knowledge?.viewers?.[viewerIdx] || null;
  const lib = opts.cardLibrary || opts.belief?.lib || engine.cardLibrary || null;

  // 確定判明済みの相手手札サポート（opp.hand 配列の中身は一切参照しない）
  let knownHandGain = 0;
  const knownList = Array.isArray(vk?.oppHandKnown) ? vk.oppHandKnown : [];
  for (const entry of knownList) {
    const num = entry?.cardNumber;
    if (!num) continue;
    const def = engine.registry?.get?.(num);
    if (def && !def.support) continue;
    const card = lookupKnownCard(num, lib);
    if (def?.ai?.cheerGain != null) {
      knownHandGain += resolveNum(def.ai.cheerGain, { engine, player: opp, card });
    } else if (card && card.kind === 'support' && def?.support) {
      knownHandGain += cheerGainFromText(card.supportText);
    }
  }

  // 未公開手札枚数 × BeliefState 推定エール加速サポート期待値
  const handLen = opp.hand?.length ?? 0;
  const unknownCount = Math.max(0, handLen - knownList.length);
  let expectedUnknownGain = 0;
  if (unknownCount > 0 && (opts.beliefSummary || opts.belief || (lib && opts.useBelief !== false))) {
    expectedUnknownGain = unknownCount * getExpectedCheerPerUnknown(engine, oppIdx, opts);
  }

  const handGain = Math.round(knownHandGain + expectedUnknownGain);
  return 1 + Math.min(effGain + handGain, 4); // 基本1枚＋公開効果/既知札/推定期待値（上限4）
}

/** アーツ a を defColor の相手に当てた時の実効火力。素の火力だけでなく、効果による加算
 *  (dmgBonus／エール枚数・色数スケール等)・装着/継続修正・特攻(対象の色)をすべて含む。 */
function artDamageVs(engine, h, a, defColor, attackerIdx) {
  return engine._artEffectiveDamage(h, a, attackerIdx, defColor);
}

/** コスト cost に対して cheers で満たせていない要求数（色一致を考慮）。少ないほど解放に近い。
 *  すなわち「最善の色のエールを unmetCost 枚足せば、このアーツは払える」ことを意味する。 */
export function unmetCost(cheers, cost) {
  const pool = cheers.map((c) => c.color);
  const specific = cost.filter((c) => c !== COLORLESS);
  const anyCount = cost.length - specific.length;
  let unmet = 0;
  for (const color of specific) {
    const i = pool.indexOf(color);
    if (i === -1) unmet++;
    else pool.splice(i, 1);
  }
  unmet += Math.max(0, anyCount - pool.length); // 残ったエールで無色枠を埋める
  return unmet;
}

const CHEER_BUDGET_CAP = 4; // 過大評価防止の上限

function resolveNum(v, ctx) { return typeof v === 'function' ? (Number(v(ctx)) || 0) : (Number(v) || 0); }

/** 効果テキストから「付けられるエール枚数」を控えめに見積る（エールを送る/付ける系のみ） */
export function cheerGainFromText(text) {
  if (!text || !/エール/.test(text) || !/(送る|送り|付け|アタッチ)/.test(text)) return 0;
  const m = text.match(/([0-9０-９]+)\s*枚/);
  let n = 1;
  if (m) { n = Number(m[1].replace(/[０-９]/g, (c) => String('０１２３４５６７８９'.indexOf(c)))) || 1; }
  return Math.min(n, 3);
}

/**
 * このターン、現在の手札・盤面の効果で「あと何枚エールを付けられるか」の見積り（自分視点・上限キャップ付き）。
 *   - 手札の支援カード（実装済み・エール付与テキスト or ai.cheerGain）
 *   - 盤面ホロメン／推しスキル（条件付き効果の過大評価を避け、ai.cheerGain を持つカードのみ）
 * ※相手の手札は見ない（公開情報のみ）。基本エールステップの1枚はここに含めない（別枠・既に置かれている想定）。
 */
export function cheerBudgetThisTurn(engine, idx) {
  const p = engine.state.players[idx];
  let budget = 0;
  for (const c of p.hand) {
    if (c.kind !== 'support') continue;
    const def = engine.registry.get(c.number);
    if (!def?.support) continue; // 未実装は数えない
    budget += def.ai?.cheerGain != null ? resolveNum(def.ai.cheerGain, { engine, player: p, card: c })
      : cheerGainFromText(c.supportText);
  }
  for (const h of engine._stageHolomems(p)) {
    const def = engine.registry.get(h.stack[0].number);
    if (def?.ai?.cheerGain != null) budget += resolveNum(def.ai.cheerGain, { engine, player: p, holomem: h });
  }
  const odef = engine.registry.get(p.oshi?.number);
  if (odef?.ai?.cheerGain != null && p.holoPower.length > 0) budget += resolveNum(odef.ai.cheerGain, { engine, player: p });
  return Math.min(budget, CHEER_BUDGET_CAP);
}

/**
 * attacker 側が defenderCenter に対して「（追加エールも込みで）このターンで与えうる」最大ダメージの概算。
 * 公開情報のみ: attacker 側の盤上ホロメン（センター＋コラボ最大2回ぶん）の最大火力（特攻込み）を合計。
 *
 * extraCheers: 「最善の色のエールをあと何枚足せるか」。そのぶんで解放されるアーツも到達可能として数える。
 *   - 防御（相手ターンの脅威）: 1（相手は次ターンに基本エール1枚。相手の手札効果は見ない＝公開情報のみ）。
 *   - 攻撃（自分のリーサル好機）: cheerBudgetThisTurn（自分が今ターン効果で足せる枚数）。
 * includeBackAttackers: 相手の脅威見積り用。相手は次ターンに「センター＋バックから1体コラボ」して殴ってくるため、
 *   バックのアクティブなホロメンも攻撃要員候補に含める（攻撃できるのは最大2体なので上位2体ぶんを合計）。
 */
export function incomingDamageToCenter(engine, attacker, attackerIdx, defenderCenter, {
  extraCheers = 0,
  includeBackAttackers = false,
  includeHigherForms = includeBackAttackers,
  maxEvoUsers = 1,
} = {}) {
  if (!defenderCenter || !attacker) return 0;
  const defColor = defenderCenter.stack[0].color;
  const B = Math.max(0, Math.min(6, Math.floor(extraCheers || 0)));
  const curves = attackerDamageCurves(engine, attacker, attackerIdx, defColor, {
    extraCheers: B,
    includeBackAttackers,
    includeHigherForms,
  });
  const allowTwoBacks = !(includeBackAttackers && attacker.center);
  return bestSharedBudgetTotal(curves, B, { allowTwoBacks, maxEvoUsers: includeHigherForms ? maxEvoUsers : 0 });
}

/**
 * 2面（センター＋コラボ）に対する最大期待ライフ損失を見積もる（最大2体攻撃・共有エール予算・Buzz=2ライフ重み付き）。
 * 同一アタッカーや追加エールを二重計上せず、集中/分割から最大損失を返す。
 */
export function evaluateIncomingThreat(engine, attacker, attackerIdx, defender, opts = {}) {
  const center = defender?.center || null;
  const collab = defender?.collab || null;
  if (!center && !collab) return { maxLifeLoss: 0, centerThreat: 0, collabThreat: 0, gameLethal: false };

  const B = Math.max(0, Math.min(6, Math.floor(opts.extraCheers || 0)));
  const includeBackAttackers = !!opts.includeBackAttackers;
  const includeHigherForms = opts.includeHigherForms != null ? !!opts.includeHigherForms : includeBackAttackers;
  const maxEvoUsers = includeHigherForms ? (opts.maxEvoUsers != null ? opts.maxEvoUsers : 1) : 0;
  const allowTwoBacks = !(includeBackAttackers && attacker?.center);

  const cRemain = center ? remainHp(engine, center) : Infinity;
  const lRemain = collab ? remainHp(engine, collab) : Infinity;
  const defIdx = 1 - attackerIdx;
  const allowZones = engine.effects?.oppArtsTargetZones ? engine.effects.oppArtsTargetZones(defender, defIdx) : null;
  const canHitCenter = !allowZones || allowZones.includes('center');
  const canHitCollab = !allowZones || allowZones.includes('collab');
  const cLoss = center ? expectedLifeLossOf(center, engine, defIdx) : 0;
  const lLoss = collab ? expectedLifeLossOf(collab, engine, defIdx) : 0;

  const curveOpts = { extraCheers: B, includeBackAttackers, includeHigherForms };
  const listC = center && canHitCenter ? attackerDamageCurves(engine, attacker, attackerIdx, center.stack[0].color, curveOpts) : [];
  const listL = collab && canHitCollab ? attackerDamageCurves(engine, attacker, attackerIdx, collab.stack[0].color, curveOpts) : [];

  const centerThreat = bestSharedBudgetTotal(listC, B, { allowTwoBacks, maxEvoUsers });
  const collabThreat = bestSharedBudgetTotal(listL, B, { allowTwoBacks, maxEvoUsers });

  let maxLifeLoss = 0;
  if (center && centerThreat >= cRemain) maxLifeLoss = Math.max(maxLifeLoss, cLoss);
  if (collab && collabThreat >= lRemain) maxLifeLoss = Math.max(maxLifeLoss, lLoss);

  // 分割2面取り（別々のアタッカー2体が共有エール予算内でセンターとコラボをそれぞれKO）
  if (center && collab && listC.length > 0 && listL.length > 0) {
    let canDouble = false;
    for (const ac of listC) {
      if (canDouble) break;
      for (const al of listL) {
        if (al.h === ac.h) continue;
        if (!allowTwoBacks && ac.isBack && al.isBack) continue;
        for (let k = 0; k <= B; k++) {
          const k2 = B - k;
          const okBase = ac.baseAt[k] >= cRemain && al.baseAt[k2] >= lRemain;
          const okEvo1 = maxEvoUsers >= 1 && ac.evoAt[k] >= cRemain && al.baseAt[k2] >= lRemain;
          const okEvo2 = maxEvoUsers >= 1 && ac.baseAt[k] >= cRemain && al.evoAt[k2] >= lRemain;
          const okEvoBoth = maxEvoUsers >= 2 && ac.evoAt[k] >= cRemain && al.evoAt[k2] >= lRemain;
          if (okBase || okEvo1 || okEvo2 || okEvoBoth) {
            canDouble = true;
            break;
          }
        }
        if (canDouble) break;
      }
    }
    if (canDouble) maxLifeLoss = Math.max(maxLifeLoss, cLoss + lLoss);
  }

  const defLifeLen = defender?.life?.length ?? 0;
  const gameLethal = maxLifeLoss > 0 && defLifeLen > 0 && maxLifeLoss >= defLifeLen;
  return { maxLifeLoss, centerThreat, collabThreat, gameLethal };
}

/**
 * BeliefState（公開情報のみ）による相手脅威評価項:
 *   1. エールが付いた相手1stが次ターン2ndへ進化するバースト脅威
 *   2. 相手が『じゃあ敵だね』等の強制交代札を握っている期待確率に基づく、
 *      自バックの負傷Buzz・孤立育成ライン・脆いDebutへの防御リスク
 */
function beliefThreatDelta(engine, me, opp, viewerIdx, oppIdx, opts = {}) {
  const summary = opts.beliefSummary || buildBeliefThreatSummary(engine, oppIdx, opts);
  if (!summary) return 0;

  const vk = engine.state?.knowledge?.viewers?.[viewerIdx] || null;
  const knownList = Array.isArray(vk?.oppHandKnown) ? vk.oppHandKnown : [];
  const lib = opts.cardLibrary || opts.belief?.lib || engine.cardLibrary || null;
  const unknownHandCount = Math.max(0, (opp.hand?.length ?? 0) - knownList.length);
  const totalUnknown = summary.totalUnknownMain || 0;

  // 公開判明済みの相手手札にある2nd・強制交代札（opp.hand本体は一切参照しない）
  const known2ndNames = new Set();
  let knownHasForceSwap = false;
  for (const entry of knownList) {
    const c = lookupKnownCard(entry?.cardNumber, lib);
    if (!c) continue;
    if (c.kind === 'holomen' && c.bloomLevel === '2nd') {
      known2ndNames.add(c.name);
      for (const a of (c.nameAliases || [])) known2ndNames.add(a);
    } else if (c.kind === 'support' && (c.number === 'hBP01-108' || (c.supportText && FORCE_SWAP_RE.test(c.supportText)))) {
      knownHasForceSwap = true;
    }
  }

  let penalty = 0;

  // (1) 相手1stの次ターン2nd進化バースト脅威
  if (opp.turnCount >= 1) {
    for (const h of engine._stageHolomems(opp)) {
      const top = h.stack[0];
      if (!top || top.bloomLevel !== '1st') continue;
      const cheerCount = (h.cheers || []).length;
      if (cheerCount < 1) continue;
      const names = [top.name, ...(top.nameAliases || [])].filter(Boolean);
      let p2nd = 0;
      let best2ndDmg = 0;
      for (const n of names) {
        const info = summary.secondEvoByName?.get?.(n);
        if (info && info.bestDmg > best2ndDmg) best2ndDmg = info.bestDmg;
        if (known2ndNames.has(n)) {
          p2nd = 1.0;
        } else if (info && info.expectedCopies > 0) {
          p2nd = Math.max(p2nd, probInUnknownHand(info.expectedCopies, totalUnknown, unknownHandCount));
        }
      }
      if (p2nd <= 0.05 || best2ndDmg <= 0) continue;
      const curBest = maxArtDmg(top);
      const jump = Math.max(0, best2ndDmg - curBest);
      if (jump <= 0) continue;
      const cheerReady = cheerCount >= 2 ? 1.0 : 0.5;
      penalty -= p2nd * Math.min(120, jump) * 0.20 * cheerReady;
    }
  }

  // (2) 相手の未公開『じゃあ敵だね』／強制交代脅威
  const forceSwapProb = knownHasForceSwap
    ? 1.0
    : probInUnknownHand(summary.forceSwapExpectedCopies || 0, totalUnknown, unknownHandCount);
  if (forceSwapProb > 0.05 && (me.back || []).length > 0 && opp.center) {
    const oppExtra = opponentExtraCheerProjection(engine, oppIdx, { ...opts, beliefSummary: summary });
    // 自ステージの同名個体数（孤立ライン判定用）
    const nameCounts = new Map();
    for (const mh of engine._stageHolomems(me)) {
      const mn = mh.stack[0]?.name;
      if (mn) nameCounts.set(mn, (nameCounts.get(mn) || 0) + 1);
    }
    let swapRisk = 0;
    for (const b of me.back) {
      if (!b) continue;
      const rem = remainHp(engine, b);
      const bTop = b.stack[0];
      const oppDmgToB = incomingDamageToCenter(engine, opp, oppIdx, b, { extraCheers: oppExtra, includeBackAttackers: true });
      const canOneShot = rem > 0 && oppDmgToB >= rem;
      const lifeLoss = expectedLifeLossOf(b, engine, viewerIdx);
      if (lifeLoss >= 2 && canOneShot) {
        swapRisk += 30 * lifeLoss; // 傷ついたBuzz(2ライフ喪失)の引きずり出し警戒
      } else if (lifeLoss >= 2 && b.damage > 0) {
        swapRisk += 8;
      }
      if (canOneShot) {
        if ((nameCounts.get(bTop?.name) || 0) <= 1) {
          swapRisk += 14; // 同名控えが無い孤立育成株
        } else if (rem <= 80) {
          swapRisk += 8; // 低HP狙撃標的
        }
      }
    }
    penalty -= forceSwapProb * Math.min(60, swapRisk);
  }

  return penalty;
}

/**
 * 盤面評価（idx 視点。高いほど idx に有利）。
 * 戻り値は { total, parts } で、parts は調整・テスト用の内訳。
 */
export function evaluateState(engine, idx, opts = {}) {
  const s = engine.state;
  const me = s.players[idx];
  const opp = s.players[1 - idx];
  const parts = {};

  // 1) ライフ差（勝利条件・初期ライフ7枚超の非対称マッチ正規化）
  parts.life = effectiveLifeScore(engine, me, true) - effectiveLifeScore(engine, opp, false);

  // 2) 盤面総合力の差
  parts.board = boardPower(engine, me, idx) - boardPower(engine, opp, 1 - idx);

  // 3) リソース（手札枚数差・自側シナジー装備保有価値・ホロパワー差・SP権利/貯蓄カーブ・アーカイブのエール）
  parts.hand = (me.hand.length - opp.hand.length) * WEIGHTS.handCard;
  parts.ownSynergyEquip = ownSynergyEquipValue(engine, me, idx);
  parts.holoPower = (me.holoPower.length - opp.holoPower.length) * WEIGHTS.holoPower;
  parts.oshi = oshiResourceDelta(engine, me, idx, idx) - oshiResourceDelta(engine, opp, 1 - idx, idx);
  // アーカイブのエール: 「回収手段を持つ」プレイヤーにとっては盤面同等の価値（回収できる前提）。
  // 相手側は公開情報＋oppHandKnown のみで判定（非公開手札は覗かない）。
  const meArch = me.archive.filter((c) => c.kind === 'cheer').length;
  const oppArch = opp.archive.filter((c) => c.kind === 'cheer').length;
  const meArchW = canRecoverArchiveCheers(engine, idx, idx, opts) ? WEIGHTS.archiveCheerRecoverable : WEIGHTS.archiveCheer;
  const oppArchW = canRecoverArchiveCheers(engine, 1 - idx, idx, opts) ? WEIGHTS.archiveCheerRecoverable : WEIGHTS.archiveCheer;
  parts.archiveCheer = meArch * meArchW - oppArch * oppArchW;
  // 盤上の「有用なエール」差（資源）。盤面に置いたエールはアーカイブの何倍も価値がある＝
  // バトンコスト等で盤面→アーカイブへ捨てると net で損になる（=無駄なバトンを論理的に避ける）。
  parts.boardCheer = (usefulBoardCheers(engine, me, idx, idx) - usefulBoardCheers(engine, opp, 1 - idx, idx)) * WEIGHTS.boardCheer;

  // 4) 盤面崩壊リスク（ホロメン不在＝実質敗北、センター空＝被弾しやすい）
  parts.structure = 0;
  if (engine._stageHolomems(me).length === 0) parts.structure += WEIGHTS.noBoard;
  else if (!me.center) parts.structure += WEIGHTS.noCenter;
  if (engine._stageHolomems(opp).length === 0) parts.structure -= WEIGHTS.noBoard;
  else if (!opp.center) parts.structure -= WEIGHTS.noCenter;

  // 5) リーサル脅威/好機（センター＋コラボの2面・2体攻撃2枚抜き・Buzz 2ライフ喪失重み付き）
  parts.lethal = 0;
  const beliefSummary = opts.beliefSummary || buildBeliefThreatSummary(engine, 1 - idx, opts);
  const evalOptsWithBelief = beliefSummary ? { ...opts, beliefSummary } : opts;
  const oppThreatInfo = evaluateIncomingThreat(engine, opp, 1 - idx, me,
    { extraCheers: opponentExtraCheerProjection(engine, 1 - idx, evalOptsWithBelief), includeBackAttackers: true });
  if (oppThreatInfo.maxLifeLoss > 0) {
    parts.lethal += oppThreatInfo.maxLifeLoss * WEIGHTS.lethalThreatToMe;
    if (oppThreatInfo.gameLethal) parts.lethal -= 40;
  }
  const meThreatInfo = evaluateIncomingThreat(engine, me, idx, opp,
    { extraCheers: cheerBudgetThisTurn(engine, idx), includeBackAttackers: false });
  if (meThreatInfo.maxLifeLoss > 0) {
    parts.lethal += meThreatInfo.maxLifeLoss * WEIGHTS.lethalChanceToOpp;
    if (meThreatInfo.gameLethal) parts.lethal += 40;
  }

  // 5.1) 終盤低ライフ時のフロント Buzz 公開打点リスク（対称適用・非公開情報参照なし）
  parts.buzzRisk = buzzFrontExposurePenalty(engine, me, opp, 1 - idx)
    - buzzFrontExposurePenalty(engine, opp, me, idx);

  // 5.2) BeliefState 相手脅威予測（2nd進化バースト・強制交代『じゃあ敵だね』警戒）
  parts.beliefThreat = beliefThreatDelta(engine, me, opp, idx, 1 - idx, evalOptsWithBelief);

  // 5.3) ペア名称デッキ（2キャラ共存）の盤面共存ボーナス／片割れ絶滅ペナルティ
  parts.pairCoexistence = pairCoexistenceDelta(engine, me, idx, true) - pairCoexistenceDelta(engine, opp, 1 - idx, false);

  // 5.5) デッキ切れレース (7.3.2.1): 山が薄いほど危険（自分は減点・相手は加点・公開 length のみ）
  parts.deckRace = deckOutRisk(me.deck.length, opp.deck.length) - deckOutRisk(opp.deck.length, me.deck.length);

  // 6) 継続攻撃力: 最大火力のホロメンがコラボにいると次のリセットで休む＝来ターン殴れない。
  //    大技要員はセンター（持続）に据えるべき、という方向に評価を寄せる（自分は減点・相手は加点）。
  parts.persistence = -collabRestPenalty(engine, me, idx) + collabRestPenalty(engine, opp, 1 - idx);

  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { total, parts };
}

/** 評価スコア差をシグモイド変換して期待勝率 [0, 1] に写像する（ライフ1枚 = 120点スケール整合） */
export function scoreToWinProb(score, scale = WIN_PROB_SCALE) {
  if (!Number.isFinite(score)) return score > 0 ? 1.0 : 0.0;
  const s = scale > 0 ? scale : WIN_PROB_SCALE;
  const x = Math.max(-30, Math.min(30, score / s));
  return 1 / (1 + Math.exp(-x));
}

/**
 * 終端局面（勝ち=1.0 / 引き分け=0.5 / 負け=0.0）と未決着局面（シグモイド変換）を
 * 統一された期待勝率 winProb ∈ [0, 1] で返す。
 */
export function evaluateWinProb(engine, idx, opts = {}) {
  const s = engine.state;
  if (s.phase === 'ended') {
    if (s.winner === idx) return 1.0;
    if (s.winner == null || s.winner === 'draw') return 0.5;
    return 0.0;
  }
  return scoreToWinProb(evaluateState(engine, idx, opts).total, opts.winProbScale ?? opts.scale ?? WIN_PROB_SCALE);
}

/** 最大火力(実効)のホロメンがコラボにいる場合のペナルティ量（来ターンに休んで使えないぶん） */
function collabRestPenalty(engine, p, idx) {
  const eff = (h) => {
    if (!h) return 0;
    let d = 0;
    for (const a of (h.stack[0].arts || [])) {
      if (canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
    }
    return d;
  };
  const kf = eff(p.collab);
  return kf > eff(p.center) ? kf * 0.15 : 0;
}
