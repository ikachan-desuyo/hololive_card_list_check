/**
 * 選択肢スコアラ（AIと「評価値表示」の単一の物差し）
 *
 * 現在の決定ポイント（engine.state.pending）の各選択肢に、idx 視点の数値を付ける。
 *   - CPU: この数値が最大の選択肢を選ぶ（heuristic.js）
 *   - 人間向け表示: UIが同じ数値をカード上にオーバーレイ表示する（設定でON）
 *
 * スコアは「その行動でどれだけ得をするか」の見積り（Δ評価の近似）。盤面評価の部品
 * （evaluate.js）を共通の単位として使う。完全な先読み（手を適用して再評価）は状態の
 * 複製が難しいため行わず、行動種別ごとに効果を見積もる方式（アタックなど複製不要なものは
 * ほぼ厳密、効果系は概算＋カード固有ヒント ai.* で補う）。
 *
 * 公平性: 公開情報のみ（相手の手札/山札の中身・順序は見ない）。
 */

import {
  maxArtDmg,
  incomingDamageToCenter,
  unmetCost,
  unmetCostFor,
  canPayCheersPerf,
  effectiveCheerMult,
  effectiveCheerCount,
  effectiveCheerCapFor,
  knownHigherFormArtsFor,
  parseArtCheerThresholds,
  countMatchingCheersForThr,
  meetsThresholdOshi,
  hasDamageMirrorGift,
  artBuiltInSpecialDmgToCenter,
  isCheerDeckRampSp,
  isCheerDeckRampSpUnusable,
  analyzeCheerDeckRampSpTiming,
  cheerBudgetThisTurn,
  opponentExtraCheerProjection,
  expectedLifeLossOf,
  expectedLifeLossOfCard,
  estimateOppReachDamage,
  evaluateIncomingThreat,
  estimateTokkouThreatAddon,
  buildBeliefThreatSummary,
} from './evaluate.js';
import { planLineBonus, planNeedsColor, gamePlanOf } from './gameplan.js';
import { distinctKeyOf, isMultiSelectionValid } from '../effects/runner.js';
import { canPlaySupportCard } from '../rules/actions.js';
import { COLORLESS } from '../constants.js';

/** ペア/コア名称デッキの現在ステージ・手札枚数サマリ（非公開領域は一切見ない） */
function pairInfoFor(engine, idx) {
  const empty = { pairNames: [], stageCount: new Map(), handCount: new Map() };
  if (!engine || idx < 0) return empty;
  const p = engine.state?.players?.[idx];
  if (!p) return empty;
  const pairNames = gamePlanOf(engine, idx).pairNames || [];
  if (pairNames.length < 2) return empty;
  const stage = engine._stageHolomems(p);
  const stageCount = new Map();
  const handCount = new Map();
  for (const pn of pairNames) {
    stageCount.set(pn, stage.filter((h) => engine._nameIs(h.stack[0], pn)).length);
    handCount.set(pn, (p.hand || []).filter((c) => c?.kind === 'holomen' && engine._nameIs(c, pn)).length);
  }
  return { pairNames, stageCount, handCount };
}

/** 今のエールで撃てるアーツの最大実効火力（dmgBonus/枚数依存込み）。攻撃要員としての即戦力。 */
function bestPayableEffDmg(engine, h, idx) {
  if (!h) return 0;
  let d = 0;
  for (const a of (h.stack[0].arts || [])) {
    if (canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
  }
  return d;
}

/** ホロメン（カード）の基礎評価: HP＋アーツ火力 */
export function holomenValue(card) {
  if (!card || card.kind !== 'holomen') return 0;
  return (card.hp || 0) + maxArtDmg(card) * 0.5;
}

/** 手札に残す価値（ペナルティ戻し・破棄コスト時は低い順に捨てる）。
 *  - ステージに既に同名土台が2〜3体以上ある時の余剰Debutは大きく価値を下げる
 *  - 次ターン乗れる1st/2ndや、ai.keepValue の高い切り札サポートは手厚く保護する */
function cardKeepValue(card, engine = null, idx = -1) {
  if (!card) return 0;
  let v = 10;
  if (card.kind === 'holomen') {
    const order = { Debut: 0, Spot: 0, '1st': 1, '2nd': 2 };
    const lvl = order[card.bloomLevel] ?? 0;
    if (engine && idx >= 0) {
      const p = engine.state.players[idx];
      const sameName = (a, b) => engine._nameIs(a, b.name) || engine._nameIs(b, a.name);
      const stage = engine._stageHolomems(p);
      if (lvl === 0) {
        const sameOnStage = stage.filter((h) => sameName(h.stack[0], card)).length;
        const sameInHand = (p.hand || []).filter((c) => c.kind === 'holomen' && (order[c.bloomLevel] ?? 0) === 0 && sameName(c, card)).length;
        if (stage.length === 0 || sameOnStage === 0) v = 65;
        else if (sameOnStage === 1) v = 45;
        else if (sameOnStage === 2) v = 20;
        else v = 10;
        if (stage.length >= 5) v -= 8;
        if (sameOnStage + sameInHand >= 4 && (card.hp || 0) <= 80) v -= 6;
        v += (card.hp || 0) * 0.05;
      } else {
        const hasBase = stage.some((h) => (order[h.stack[0].bloomLevel] ?? 0) < lvl && sameName(h.stack[0], card));
        const dupInHand = (p.hand || []).filter((c) => c !== card && c.number === card.number).length;
        if (lvl === 1) v = hasBase ? 68 : 30;
        else v = hasBase ? 78 : 42;
        if (dupInHand > 0) v -= 16;
      }
    } else {
      v = lvl === 0 ? 50 : lvl === 2 ? 45 : 35;
    }
  } else if (card.kind === 'support') {
    v = 25;
    if (engine && idx >= 0 && ['ツール', 'マスコット', 'ファン'].includes(card.supportType)) {
      const p = engine.state.players[idx];
      const dupInHand = (p.hand || []).filter((c) => c !== card && c?.name === card.name).length;
      if (dupInHand === 0) {
        const refTexts = [
          p.oshi?.oshiStageText || '',
          ...(p.oshi?.oshiSkills || []).map((sk) => sk?.text || ''),
          ...engine._stageHolomems(p).map((h) => cardTextsForSynergy(h.stack?.[0])),
        ].join('\n');
        const matchesName = card.name && refTexts.includes(`〈${card.name}〉`);
        const matchesTagEquip = /ツール|マスコット|ファン/.test(refTexts)
          && (card.tags || []).some((tg) => tg && refTexts.includes(`#${tg}`));
        if (matchesName || matchesTagEquip) v = 62;
      }
    }
  }
  if (engine && idx >= 0) {
    const p = engine.state.players[idx];
    const def = engine.registry?.get?.(card.number);
    const kv = resolveHint(def?.ai?.keepValue, { engine, idx, player: p, card });
    if (kv != null) v = kv;
    // ステージ満杯(6/6)時の純粋なDebut展開サポートは即座に腐るため保持価値を下げる
    if (card.kind === 'support' && isDevelopSupport(engine, card) && engine._stageCount(p) >= 6) {
      v = Math.min(v, 10);
    }
    const prof = gamePlanOf(engine, idx).profile;
    if (prof?.keyCards?.includes(card.number)) v += 25; // テーマの要は手放さない
    // ペア名称デッキの片割れ保護（ステージにも手札にも最後の1枚なら破棄コスト大幅引き上げ）
    if (card.kind === 'holomen') {
      const pi = pairInfoFor(engine, idx);
      for (const pn of pi.pairNames) {
        if (!engine._nameIs(card, pn)) continue;
        const sCnt = pi.stageCount.get(pn) || 0;
        const hCnt = pi.handCount.get(pn) || 0;
        if (sCnt === 0 && hCnt <= 1) { v += 55; break; }
        if (sCnt === 0) { v += 20; break; }
      }
    }
  }
  return v;
}

/** カード定義 ai.* の数値または関数ヒントを安全に解決する（未定義なら null） */
function resolveHint(hint, ctx) {
  if (hint == null) return null;
  const v = typeof hint === 'function' ? hint(ctx) : hint;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const toIntJa = (s) => Number(String(s).replace(/[０-９]/g, (ch) => String('０１２３４５６７８９'.indexOf(ch)))) || 0;

/** 手札全戻し・リフレッシュ系サポートか（マネちゃん・ギリわるロボ等） */
export function isRefreshSupport(card) {
  if (!card || card.kind !== 'support') return false;
  const text = card.supportText || '';
  if (/手札を?引き直/.test(text)) return true;
  // 「自分の手札すべてをデッキに戻してシャッフル…N枚引く」型の全手札リフレッシュのみ一致させる
  return /手札(?:を?すべて|すべてを?)(?:デッキ|山札)に戻して?シャッフル/.test(text)
    && /[0-9０-９]+枚引/.test(text);
}

/** 残り手札の有効カード損失コストを軽量計算（リフレッシュサポート動的評価用・非公開情報は一切参照しない） */
function estimateRefreshHandQualityLoss(engine, idx, p, refreshCard) {
  const stage = engine._stageHolomems(p);
  const stageCount = stage.length;
  let loss = 0;
  for (const hc of (p.hand || [])) {
    if (!hc || hc === refreshCard) continue;
    if (hc.kind === 'holomen') {
      if ((hc.bloomLevel === 'Debut' || hc.bloomLevel === 'Spot') && !hc.cannotPlayToStage && stageCount < 6) {
        loss += stageCount < 3 ? 10 : 6;
      } else if (hc.bloomLevel === '1st' || hc.bloomLevel === '2nd') {
        if (stage.some((h) => engine._canBloom(h, hc))) {
          loss += 12;
        } else if (stage.some((h) => engine._canBloom(h, hc, { ignoreBloomedThisTurn: true, ignorePlacedThisTurn: true }))) {
          loss += 7;
        }
      }
    } else if (hc.kind === 'support' && !isRefreshSupport(hc)) {
      if (['ツール', 'マスコット', 'ファン'].includes(hc.supportType)) {
        if (stage.some((h) => engine._canAttachSupport(h, hc))) loss += 9;
      } else if (isDevelopSupport(engine, hc) && stageCount < 6 && p.deck.length > 0) {
        loss += 11;
      } else if (canPlaySupportCard(engine, idx, hc)) {
        const txt = hc.supportText || '';
        const highVal = /枚引|デッキから|交代|アーカイブ[^。]*エール/.test(txt);
        loss += highVal ? 9 : 6;
      }
    }
  }
  return loss;
}

/** 真のリフレッシュサポート（マネちゃん・ギリわるロボ等）をテキスト構造と公開枚数差のみで動的解析 */
function analyzeRefreshSupport(engine, idx, card, def = null) {
  const p = engine.state?.players?.[idx];
  const opp = idx >= 0 ? engine.state?.players?.[1 - idx] : null;
  const text = card?.supportText || '';
  const baseM = text.match(/(?:自分の)?デッキを\s*([0-9０-９]+)\s*枚引/);
  const baseMyDraw = baseM ? toIntJa(baseM[1]) : 4;

  // 条件付き「お互い引き直し」（例: 自分のライフが3以下なら、かわりに、お互いの手札…4枚引く）
  const condMutualM = text.match(/自分のライフが\s*([0-9０-９]+)\s*以下なら[、,\s]*(?:かわりに[、,\s]*)?お互いの手札[\s\S]*?([0-9０-９]+)\s*枚引/);
  const uncondMutualM = !condMutualM
    ? text.match(/お互いの手札[\s\S]*?([0-9０-９]+)\s*枚引/)
    : null;

  let isMutualActive = false;
  let activeMyDraw = baseMyDraw;
  let activeOppDraw = 0;
  if (condMutualM) {
    const lifeThreshold = toIntJa(condMutualM[1]);
    const mutualDraw = toIntJa(condMutualM[2]);
    if ((p?.life?.length ?? 99) <= lifeThreshold) {
      isMutualActive = true;
      activeMyDraw = mutualDraw;
      activeOppDraw = mutualDraw;
    }
  } else if (uncondMutualM) {
    const mutualDraw = toIntJa(uncondMutualM[1]);
    isMutualActive = true;
    activeMyDraw = mutualDraw;
    activeOppDraw = mutualDraw;
  }

  const handArr = p?.hand || [];
  const inHand = handArr.includes(card);
  const remainingHand = Math.max(0, handArr.length - (inHand ? 1 : 0));
  const myDeckLen = p?.deck?.length ?? 0;
  if (myDeckLen === 0 && remainingHand === 0 && !isMutualActive) {
    return { score: -20, baseMyDraw, activeMyDraw, activeOppDraw, isMutualActive, myNetDelta: 0, oppDelta: 0, handQualityLoss: 0 };
  }

  // ① 自分の純増減（使用カード自身を除いた残り手札枚数との差）
  const myNetDelta = activeMyDraw - remainingHand;
  const netScore = myNetDelta >= 0 ? myNetDelta * 14 : myNetDelta * 16;

  // ② 現在の自手札の有効カード損失コスト（良手札なら強く減点、事故手札なら減点なし）
  const qualityRaw = p ? estimateRefreshHandQualityLoss(engine, idx, p, card) : 0;
  const handQualityLoss = myNetDelta <= 0
    ? -Math.min(48, qualityRaw)
    : -Math.min(28, Math.round(qualityRaw * 0.65));

  // ③ 相手手札干渉ゲイン（公開の opp.hand.length のみ参照。中身は絶対に見ない）
  const oppHandLen = opp?.hand?.length ?? 0;
  const oppDelta = isMutualActive ? (oppHandLen - activeOppDraw) : 0;
  const oppScore = isMutualActive ? (oppDelta >= 0 ? oppDelta * 16 : oppDelta * 14) : 0;

  // 事故手札（有効カード0）かつ手札純減なしならリフレッシュを実行できるよう小ベース加点
  const brickBonus = (myNetDelta >= 0 && qualityRaw === 0) ? 6 : 0;

  const rawScore = netScore + handQualityLoss + oppScore + brickBonus;
  const score = Math.max(-60, Math.min(95, rawScore));
  return { score, baseMyDraw, activeMyDraw, activeOppDraw, isMutualActive, myNetDelta, oppDelta, handQualityLoss };
}

/** リフレッシュサポートの動的スコア（0〜95 または負値） */
export function evaluateRefreshSupport(engine, idx, card, def = null) {
  return analyzeRefreshSupport(engine, idx, card, def).score;
}

/** セルフバウンス（自分のバックホロメンをデッキに戻す）テキスト仕様の汎用解析 */
const SELF_BOUNCE_RE = /自分のバックポジションの[\s\S]{0,60}?デッキの?(?:下|上)?に戻/;
function parseSelfBounceSpec(text) {
  if (!text || !SELF_BOUNCE_RE.test(text)) return null;
  const debutOnly = /バックポジションのDebutホロメン/.test(text);
  const reqNameM = text.match(/自分のバックポジションの(?:Debutホロメンの)?〈([^〉]+)〉/);
  const reqName = reqNameM ? reqNameM[1] : null;
  const costRedM = text.match(/アーツに必要な無色[-−]([0-9０-９]+)/);
  const colorlessReduce = costRedM ? toIntJa(costRedM[1]) : 0;
  return { reqName, debutOnly, colorlessReduce };
}

/** 戻しコストが低い「余剰0エール・無装着Debut/Spot」か */
function isCheapBounceFodder(engine, h, spec = null) {
  if (!h) return false;
  if (spec?.reqName && !engine._nameIs(h.stack[0], spec.reqName)) return false;
  if (spec?.debutOnly && !engine._hasBloomLevel(h, 'Debut')) return false;
  const lvl = h.stack[0]?.bloomLevel;
  if (lvl !== 'Debut' && lvl !== 'Spot') return false;
  return (h.cheers || []).length === 0 && (h.attachments || []).length === 0;
}

/** 無色要求を reduce 枚ぶん減らした仮想コスト配列を返す */
function reduceColorlessCost(cost, reduce) {
  if (!Array.isArray(cost) || reduce <= 0) return cost || [];
  let rem = reduce;
  const out = [];
  for (const c of cost) {
    if (c === COLORLESS && rem > 0) { rem--; continue; }
    out.push(c);
  }
  return out;
}

/** セルフバウンス系サポート・推しスキルの連鎖評価＆戻し対象保護（完全汎用） */
function selfBounceSynergyDelta(engine, idx, p, opp, text) {
  const spec = parseSelfBounceSpec(text);
  if (!spec || !p) return 0;
  const eligible = (p.back || []).filter((b) => b
    && (!spec.reqName || engine._nameIs(b.stack[0], spec.reqName))
    && (!spec.debutOnly || engine._hasBloomLevel(b, 'Debut')));
  if (eligible.length === 0) return -20;

  // 1) 戻し対象コスト（無傷0エールDebutがいれば0、育成済み1st/2nd・エール付きしか戻せない場合は大幅減点）
  const cheapList = eligible.filter((b) => isCheapBounceFodder(engine, b, spec));
  let fodderPenalty = 0;
  if (cheapList.length === 0) {
    const minCheers = Math.min(...eligible.map((b) => (b.cheers || []).length));
    const minAtt = Math.min(...eligible.map((b) => (b.attachments || []).length));
    const only2nd = eligible.every((b) => b.stack[0]?.bloomLevel === '2nd');
    const hasDebut = eligible.some((b) => b.stack[0]?.bloomLevel === 'Debut' || b.stack[0]?.bloomLevel === 'Spot');
    fodderPenalty = -48 - minCheers * 24 - minAtt * 14 - (only2nd ? 30 : (!hasDebut ? 20 : 0));
  } else if (eligible.length === 1 && engine._stageCount(p) <= 2) {
    fodderPenalty = -10;
  }

  // 2) デッキ戻り誘発連鎖（推しステージスキル2ドロー / ステージギフトのエール回収 / 戻り条件アーツ+N）
  let chainBonus = 0;
  const alreadyReturned = !!p.holomemReturnedToDeckThisTurn;
  if (!alreadyReturned) {
    const oshiStageText = p.oshi?.oshiStageText || '';
    if (/デッキに戻った時/.test(oshiStageText)) {
      const dm = oshiStageText.match(/([0-9０-９]+)\s*枚引/);
      if (dm && (p.deck?.length ?? 0) >= toIntJa(dm[1])) {
        const nameM = oshiStageText.match(/自分の〈([^〉]+)〉が/);
        const nameOk = !nameM || eligible.some((b) => engine._nameIs(b.stack[0], nameM[1]));
        if (nameOk) chainBonus += Math.min(3, toIntJa(dm[1])) * 14;
      }
    }
    const stage = engine._stageHolomems(p);
    let giftAdded = false;
    for (const sh of stage) {
      if (giftAdded) break;
      // 戻し候補が1体だけの時、その個体自身が持つ「デッキに戻った時」ギフトは退場して誘発しない
      if (eligible.length === 1 && sh === eligible[0]) continue;
      for (const kw of (sh.stack[0]?.keywords || [])) {
        if (!/デッキに戻った時/.test(kw.text || '')) continue;
        if (/アーカイブのエール/.test(kw.text || '') && (p.archive || []).some((c) => c.kind === 'cheer')) {
          chainBonus += 16;
          giftAdded = true;
          break;
        }
      }
    }
  }

  // 3) 無色コスト軽減による主力アーツ解禁＆戻り条件アーツ(+N)評価
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (engine.state.firstPlayer != null && idx === engine.state.firstPlayer && engine.state.turn === 1)) && !p.forcePerformanceStep;
  if (!isFirstTurnGoingFirst) {
    let unlockedBonus = 0;
    let returnCondBonus = 0;
    for (const f of [p.center, p.collab]) {
      if (!f || f.rested) continue;
      for (const a of (f.stack[0]?.arts || [])) {
        const payableNow = canPayCheersPerf(engine, f.cheers, a.cost, f, idx);
        const payableAfter = spec.colorlessReduce > 0 && !payableNow
          && canPayCheersPerf(engine, f.cheers, reduceColorlessCost(a.cost, spec.colorlessReduce), f, idx);
        if (payableAfter) {
          let b = 32;
          if (opp?.center) {
            const rem = Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage);
            const eff = engine._artEffectiveDamage(f, a, idx, opp.center.stack[0].color, opp.center);
            if (eff >= rem) b += 22;
          }
          if (b > unlockedBonus) unlockedBonus = b;
        }
        if (!alreadyReturned && (payableNow || payableAfter)) {
          const rm = (a.text || '').match(/デッキに戻っていたなら[^。]*?[+＋]([0-9０-９]+)/);
          if (rm) {
            returnCondBonus = Math.max(returnCondBonus, Math.min(30, toIntJa(rm[1]) * 0.55));
          }
        }
      }
    }
    chainBonus += unlockedBonus + returnCondBonus;
  }

  return Math.min(70, chainBonus) + fodderPenalty;
}

/** コラボエフェクトが「自分が後攻で最初のターン」限定であり、他の常時コラボ効果を持たないか */
function isGoingSecondT1OnlyCollab(card) {
  const colKws = (card?.keywords || []).filter((k) => /コラボ/.test(k.subtype || ''));
  if (colKws.length === 0) return false;
  return colKws.every((k) => /^(?:\[[^\]]*\]\s*)?自分が?後攻で最初のターン/.test((k.text || '').trim()));
}

/** ホロメン h を newCard に進化させた後の実効HP（副作用なし） */
function effectiveHpWithCard(engine, h, newCard) {
  const saved = h.stack[0];
  h.stack[0] = newCard;
  try { return engine.effectiveHp(h); }
  finally { h.stack[0] = saved; }
}

/** h（newCard適用後）を zoneAfter に置いた時、このターン中に相手ライフを削り切って即勝利（リーサル）できるか */
function canLethalThisTurnWithCard(engine, idx, p, opp, h, newCard, zoneAfter) {
  if (!opp || (opp.life?.length ?? 0) <= 0) return false;
  if (zoneAfter !== 'center' && zoneAfter !== 'collab') return false;
  const s = engine.state;
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
  if (isFirstTurnGoingFirst) return false;

  const savedTop = h.stack[0];
  const savedCenter = p.center;
  const savedCollab = p.collab;
  const backIdx = p.back ? p.back.indexOf(h) : -1;
  try {
    h.stack[0] = newCard;
    if (zoneAfter === 'center' && p.center !== h) {
      p.center = h;
      if (backIdx >= 0) p.back[backIdx] = savedCenter;
    } else if (zoneAfter === 'collab' && p.collab !== h) {
      p.collab = h;
      if (backIdx >= 0) p.back[backIdx] = null;
    }
    const threat = evaluateIncomingThreat(engine, p, idx, opp, { extraCheers: 0, includeBackAttackers: false });
    return !!threat.gameLethal;
  } finally {
    h.stack[0] = savedTop;
    p.center = savedCenter;
    p.collab = savedCollab;
    if (backIdx >= 0) p.back[backIdx] = h;
  }
}

/**
 * Buzzホロメン（ダウン時2ライフ以上喪失）の終盤低ライフ＆相手公開打点連動リスク補正（完全汎用）。
 *   - 序中盤（myLife >= 4）は 0（高HP・高圧力を維持）
 *   - フロントBuzz → 非Buzz 進化（2→1リスク解消）は myLife <= oldLoss で大幅加点
 *   - 相手公開到達打点が実行後残HPに届かない（壁になる）または今ターン即リーサル成立ならペナルティ0
 */
function buzzRiskDelta(engine, idx, p, opp, h, newCard, zoneAfter, { oldLossOverride = null } = {}) {
  if (!h || !newCard) return 0;
  if (zoneAfter !== 'center' && zoneAfter !== 'collab') return 0;
  const myLife = p?.life?.length ?? 0;
  if (myLife <= 0) return 0;
  const oldLoss = oldLossOverride != null ? oldLossOverride : expectedLifeLossOf(h, engine, idx);
  const newLoss = expectedLifeLossOfCard(newCard, h, engine, idx);

  // リスク解消進化（例: フロント Buzz → 非Buzz 2nd でライフ喪失 2→1）
  // ただし軽減後も敗北確定（例: 残ライフ1で 2→1）ならライフ損失軽減の価値は0（残HP・打点を優先）
  if (oldLoss >= 2 && newLoss < oldLoss) {
    if (myLife <= newLoss) return 0;
    if (myLife <= oldLoss) return 95;
    if (myLife === oldLoss + 1) return 28;
    return 0;
  }

  // Buzz（またはライフ喪失2枚以上）をフロントへ出す／維持するリスク判定
  // ただし現時点の損失で既に敗北確定（例: 残ライフ1で 1→2）なら追加ペナルティ無し（残HPが高い方を優先）
  if (newLoss < 2 || myLife > newLoss + 1 || (myLife <= oldLoss && oldLoss >= 1 && oldLoss < newLoss)) return 0;
  const afterRemain = Math.max(0, effectiveHpWithCard(engine, h, newCard) - (h.damage || 0));
  const oppReach = estimateOppReachDamage(engine, opp, 1 - idx, newCard, { extraCheers: 1, includeBackAttackers: true });
  const threatDmg = Math.max(oppReach.maxSingle, oppReach.maxTurnTotal);
  // 相手の公開到達打点が低く耐えられる（壁になる）場合はペナルティなし
  if (threatDmg < afterRemain) return 0;
  // このターンに相手ライフを削り切って即勝利（リーサル）できる場合もペナルティなし
  if (canLethalThisTurnWithCard(engine, idx, p, opp, h, newCard, zoneAfter)) return 0;

  if (myLife <= newLoss) {
    return oldLoss < newLoss ? -240 : -60;
  }
  return oldLoss < newLoss ? -35 : -15;
}

/** 非LIMITEDの山札上確認・サーチ系サポートか（サブパソコン等 — 純ドローより先に使う） */
export function isNonLimitedLookSearchSupport(engine, card) {
  if (!card || card.kind !== 'support' || card.limited) return false;
  const def = engine.registry?.get?.(card.number);
  if (!def?.support) return false;
  if (isDevelopSupport(engine, card)) return false;
  const text = card.supportText || '';
  const looksOrSearches = /(デッキの上|山札の上|デッキ(から|の中))/.test(text)
    && /(手札に加える|公開|見る|確認)/.test(text);
  if (looksOrSearches && isFreePlaySupport(engine, card)) return true;
  return def.ai?.freePlay === true && /サーチ|search/.test((def.ai?.roleTags || []).join(','));
}

/** 推しスキルがカード定義 aiSkip でスキップ推奨か */
export function isOshiSkillSkipped(engine, idx, skillIndex) {
  const p = engine.state.players[idx];
  const skill = p?.oshi?.oshiSkills?.[skillIndex];
  if (!skill) return false;
  const odef = engine.registry?.get?.(p.oshi.number);
  const skillDef = skill.sp ? odef?.spOshiSkill : odef?.oshiSkill;
  const skipFn = skillDef?.aiSkip || skillDef?.ai?.aiSkip || odef?.ai?.aiSkip;
  if (!skipFn) return false;
  return !!(typeof skipFn === 'function' ? skipFn(engine, idx, skill) : skipFn);
}

/** リフレッシュ系より先に使い切るべき行動（展開・装着・パソコン系）が手札にあるか */
function hasUsableBeforeRefresh(engine, p, refreshCard) {
  const stage = engine._stageHolomems(p);
  const stageCount = stage.length;
  for (const c of p.hand || []) {
    if (!c || c === refreshCard) continue;
    if (c.kind === 'holomen' && c.bloomLevel === 'Debut' && stageCount < 6 && !c.cannotPlayToStage) return true;
    if (c.kind === 'support') {
      const def = engine.registry?.get?.(c.number);
      if (['ツール', 'マスコット', 'ファン'].includes(c.supportType)) {
        if (stage.some((h) => engine._canAttachSupport(h, c))) return true;
      }
      if (!c.limited && def?.support) {
        if (isDevelopSupport(engine, c) && stageCount < 6 && p.deck.length > 0) return true;
        if (isNonLimitedLookSearchSupport(engine, c) && p.deck.length > 0) {
          const sv = supportValue(engine, p, c);
          if (sv > 6) return true;
        }
      }
    }
  }
  return false;
}

/** アーツのテキストにある「自分のステージに#...がN人以上いるなら」や「#...1人につき」に対する展開加点 */
function stageCountThresholdPlaceBonus(engine, idx, p, card) {
  if (!card || card.kind !== 'holomen') return 0;
  const cardTags = card.tags || [];
  const stage = engine._stageHolomems(p);
  const sources = [...stage.map((h) => h.stack?.[0]), ...(p.hand || []).filter((c) => c?.kind === 'holomen' && (c.bloomLevel === '1st' || c.bloomLevel === '2nd'))];
  let best = 0;
  const seenThr = new Set();
  const seenScale = new Set();
  for (const src of sources) {
    if (!src) continue;
    const txt = cardTextsForSynergy(src);
    if (!txt) continue;
    for (const m of txt.matchAll(/自分のステージに(?:#([^\s、。を持]+)(?:を持つ)?)?ホロメンが\s*([0-9０-９]+)\s*人以上いるなら/g)) {
      const tag = m[1] || null;
      const thr = toIntJa(m[2]);
      if (thr <= 0) continue;
      if (tag && !cardTags.includes(tag)) continue;
      const key = `${tag || '*'}|${thr}`;
      if (seenThr.has(key)) continue;
      seenThr.add(key);
      const cur = stage.filter((h) => !tag || (h.stack?.[0]?.tags || []).includes(tag)).length;
      if (cur < thr) {
        if (cur + 1 >= thr) best = Math.max(best, 40);
        else if (cur + 2 >= thr) best = Math.max(best, 18);
      }
    }
    for (const m of txt.matchAll(/自分のステージの#([^\s、。を持]+)(?:を持つ)?ホロメン1人につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/g)) {
      const tag = m[1];
      const per = toIntJa(m[2]);
      if (!tag || !cardTags.includes(tag) || seenScale.has(tag)) continue;
      seenScale.add(tag);
      best += Math.min(12, Math.round(per * 0.5));
    }
  }
  return Math.min(50, best);
}

/** 自分のエールデッキが0枚の時に追加効果が発生するサポートか */
function hasCheerDeckEmptyBonus(card) {
  return !!card?.supportText && /エールデッキ(?:の枚数が|が)\s*0\s*枚なら/.test(card.supportText);
}

/** プレイヤーに有効な「相手センターダウン時 相手のライフ-1」onSourceDown ターン修飾子が attackerH に適用されるか */
function hasActiveCenterLifeBonus(engine, ownerIdx, attackerH) {
  const s = engine.state;
  if (!attackerH || !s?.modifiers?.length) return false;
  return s.modifiers.some((m) => m.kind === 'onSourceDown'
    && m.ownerIdx === ownerIdx
    && (m.fromTurn == null || s.turn >= m.fromTurn)
    && /相手のライフ-1/.test(m.description || '')
    && (!m.targetUids || (attackerH.uid != null && m.targetUids.includes(attackerH.uid)))
    && (!m.match || m.match(attackerH)));
}

/** アーツの実効期待打点（内蔵条件付き特殊ダメージ＋ダメージミラーギフト込み） */
function artTotalPotentialDmg(engine, h, art, cheers, idx, targetCard = null, targetHolomem = null) {
  const saved = h.cheers;
  h.cheers = cheers;
  try {
    if (!canPayCheersPerf(engine, cheers, art.cost, h, idx)) return 0;
    const defColor = targetCard?.color ?? null;
    const baseDmg = engine._artEffectiveDamage(h, art, idx, defColor, targetHolomem);
    const spDmg = artBuiltInSpecialDmgToCenter(engine, h, art, idx, cheers);
    let mirror = 0;
    if (baseDmg > 0 && hasDamageMirrorGift(h.stack?.[0])) {
      mirror = (targetHolomem?.damage || 0) + baseDmg;
    }
    return baseDmg + spDmg + mirror;
  } finally {
    h.cheers = saved;
  }
}

/** エールを cheersBefore → cheersAfter に増やした時、未達成エール閾値への前進／到達ボーナス */
function cheerThresholdStepInfo(engine, h, cheersBefore, cheersAfter, idx, allArts = null) {
  const arts = allArts || h.stack?.[0]?.arts || [];
  let advanced = false;
  let bonus = 0;
  let justReached = false;
  for (const a of arts) {
    for (const thr of parseArtCheerThresholds(a)) {
      if (!meetsThresholdOshi(engine, idx, thr)) continue;
      const before = countMatchingCheersForThr(engine, h, idx, thr, cheersBefore);
      const after = countMatchingCheersForThr(engine, h, idx, thr, cheersAfter);
      if (before < thr.minCount && after > before) {
        advanced = true;
        let payoff = (thr.bonusDmg || 0) + (thr.specialDmg || 0);
        if (thr.kind === 'threshold' && hasDamageMirrorGift(h.stack?.[0]) && thr.bonusDmg > 0) payoff += thr.bonusDmg;
        if (thr.kind === 'discard' && thr.perTagName) {
          const cnt = engine._stageHolomems(engine.state.players[idx]).filter((sh) => (sh.stack?.[0]?.tags || []).includes(thr.perTagName)).length;
          payoff = Math.max(payoff, cnt * (thr.perTagBonus || 0));
        }
        if (thr.kind === 'discard' && thr.drawCards > 0) payoff = Math.max(payoff, thr.drawCards * 14);
        const curBonus = after >= thr.minCount
          ? 24 + Math.min(36, payoff * 0.28)
          : 16 + Math.min(24, payoff * 0.20) * (after / thr.minCount);
        if (curBonus > bonus) bonus = curBonus;
        if (after >= thr.minCount) justReached = true;
      }
    }
  }
  return { advanced, bonus, justReached };
}

/** Artの支払いに必要な追加エール。ベンチから出る次の攻撃役や任意コスト後の比較に使う。 */
function attackCheerGap(engine, idx, holomem, cheers = holomem.cheers) {
  return Math.min(Infinity, ...(holomem.stack[0].arts || []).map((art) =>
    unmetCostFor(engine, cheers, art.cost, holomem, idx)));
}

/** 手札Debutの place 優先スコア（高HP・有効コラボ効果持ち・人数閾値達成を先に出す） */
export function scorePlaceDebut(engine, idx, card) {
  const p = engine.state.players[idx];
  const stageCount = engine._stageCount(p);
  let v = stageCount < 3 ? 52 : stageCount < 5 ? 30 : 12;
  if (!card) return v;
  v += holomenValue(card) * 0.08;
  // ペア名称デッキでステージに欠けている片割れDebutを最優先で展開
  const pi = pairInfoFor(engine, idx);
  if (pi.pairNames.some((pn) => (pi.stageCount.get(pn) || 0) === 0 && engine._nameIs(card, pn))) {
    v += 35;
  }
  v += stageCountThresholdPlaceBonus(engine, idx, p, card);
  // 後攻1T目 hBP07-050 等、今ターン有効なコラボ効果を持つDebutは優先して盤面に置く
  const def = engine.registry?.get?.(card.number);
  if (def?.ai?.collabValue) {
    const cv = resolveHint(def.ai.collabValue, {
      engine, idx, player: p, opp: engine.state.players[1 - idx], card, holomem: { stack: [card], cheers: [], attachments: [], damage: 0 },
    });
    if (cv != null && cv > 0) v += Math.min(18, cv * 0.2);
  }
  return v;
}

/** このターン攻撃可能な前衛アタッカーが1人以上いるか（先攻1T目は不可） */
function hasReadyAttackerThisTurn(engine, idx, p) {
  if (!p) return false;
  const s = engine.state;
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
  if (isFirstTurnGoingFirst) return false;
  return [p.center, p.collab].some((h) => h && !h.rested
    && (h.stack[0].arts || []).some((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx)));
}

/** サポートのホロパワー強制アーカイブコスト枚数（必須コストのみ） */
function supportHoloPowerCost(card) {
  const text = card?.supportText || '';
  const m = text.match(/自分のホロパワー\s*([0-9０-９]+)\s*枚をアーカイブしなければ使えない/);
  return m ? Math.max(1, toIntJa(m[1])) : 0;
}

/** 推しスキル／ステージスキル／反応型推しスキルのホロパワー温存要求（SP必要枚数・閾値ボーナス・反応型コスト） */
function oshiHoloPowerReserve(engine, idx, p) {
  const oshi = p?.oshi;
  if (!oshi) return { spCost: 0, threshold: 0, reactiveCost: 0 };
  const spSkill = (oshi.oshiSkills || []).find((sk) => sk.sp);
  let spCost = spSkill && !p.usedSpOshiSkillThisGame
    ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
    : 0;
  let threshold = 0;
  const texts = [oshi.oshiStageText || '', ...(oshi.oshiSkills || []).filter((sk) => !sk.sp).map((sk) => sk.text || '')];
  for (const t of texts) {
    const m = t.match(/さらに、?\s*([0-9０-９]+)\s*枚以上/)
      || t.match(/自分のホロパワー(?:が|を)\s*([0-9０-９]+)\s*枚以上/);
    if (m) threshold = Math.max(threshold, toIntJa(m[1]));
  }
  const odef = engine.registry?.get?.(oshi.number);
  let reactiveCost = 0;
  const considerReactive = (sk) => {
    if (!sk) return;
    if (sk.sp && p.usedSpOshiSkillThisGame) return;
    const c = Number(sk.cost) || 0;
    if (c <= 0) return;
    if (sk.sp) spCost = Math.max(spCost, c);
    else reactiveCost = Math.max(reactiveCost, c);
  };
  if (Array.isArray(odef?.onDamageDealtOshiSkills)) {
    for (const sk of odef.onDamageDealtOshiSkills) considerReactive(sk);
  }
  considerReactive(odef?.onDownOshiSkill);
  considerReactive(odef?.onCheerArchivedBatchOshiSkill);
  considerReactive(odef?.onSpecialDamageDealtOshiSkill);
  return { spCost, threshold, reactiveCost };
}

/** サポートの汎用テキスト価値推定（0〜100スケール。カード番号ハードコード無し） */
function estimateSupportTextValue(engine, idx, p, opp, card) {
  const text = card.supportText || '';
  // 用途ゲート（引きずり出し系: じゃあ敵だね等）
  if (/相手の.*ホロメン.*交代/.test(text)) {
    const fronts = [p.center, p.collab].filter(Boolean);
    const canKOPulled = (opp?.back || []).some((b) => {
      const remain = engine.effectiveHp(b) - b.damage;
      if (remain <= 0) return false;
      return fronts.some((f) => !f.rested && (f.stack[0].arts || []).some((a) =>
        canPayCheersPerf(engine, f.cheers, a.cost, f, idx) && engine._artEffectiveDamage(f, a, idx, b.stack[0].color) >= remain));
    });
    if (canKOPulled) return 46;
    const oppCenterCheers = opp?.center ? (opp.center.cheers || []).length : 0;
    return Math.min(30, 8 + oppCenterCheers * 6);
  }

  let score = 0;
  let hasNonBuffValue = false;

  // ドロー
  let totalDraw = 0;
  for (const m of text.matchAll(/(?:自分の|それぞれの)?デッキを\s*([0-9０-９]+)\s*枚引/g)) {
    totalDraw += toIntJa(m[1]);
  }
  if (totalDraw > 0) {
    hasNonBuffValue = true;
    const drawBase = 24 + totalDraw * 8 + Math.max(0, 6 - (p.hand?.length || 0)) * 3;
    // 手札戻しコストの割引（条件付きはアーカイブにLIMITEDがある時のみ割引）
    let bottomPenalty = 0;
    const hasCondLim = /アーカイブにLIMITED.*なら/.test(text);
    const condActive = !hasCondLim || (p.archive || []).some((c) => c.kind === 'support' && c.limited);
    if (condActive) {
      for (const m of text.matchAll(/(?<!相手の)手札[^。]*?([0-9０-９]+)\s*枚[^。]*?(?:デッキの下に戻|デッキに戻|アーカイブする)/g)) {
        if (!/戻せる|アーカイブできる/.test(m[0])) bottomPenalty += toIntJa(m[1]) * 5;
      }
    }
    score = Math.max(score, Math.max(12, drawBase - bottomPenalty));
  }

  // ホロパワー蓄積（+N枚）
  const hpMillM = text.match(/(?:デッキの上から|手札[^。]*?)\s*([0-9０-９]+)\s*枚をホロパワーにする/);
  if (hpMillM) {
    hasNonBuffValue = true;
    const n = toIntJa(hpMillM[1]);
    const res = oshiHoloPowerReserve(engine, idx, p);
    const needHp = (res.spCost > 0 && p.holoPower.length < res.spCost)
      || (res.threshold > 0 && p.holoPower.length < res.threshold);
    score += n * (needHp ? 11 : 7);
  }

  // ホロパワー閲覧・回収（ばんちょーダンス等 — 「見る。」の句点跨ぎに対応）
  const hpPickM = text.match(/ホロパワーを見る[。\s]*その中から[^。]*?(?:[0-9０-９]+[～〜\-−])?([0-9０-９]+)\s*枚[^。]*?手札に加える/);
  if (hpPickM) {
    hasNonBuffValue = true;
    const maxPick = toIntJa(hpPickM[1]);
    score += 20 + maxPick * 10;
  }

  // デッキサーチ → ステージ展開
  if (/デッキから/.test(text) && /(ステージに出す|登場させ)/.test(text)) {
    hasNonBuffValue = true;
    const multiStage = /1枚ずつ|2枚/.test(text);
    const stageVal = engine._stageCount(p) < 5 ? (multiStage ? 58 : 44) : 10;
    score = Math.max(score, stageVal);
  } else if (/デッキから/.test(text) && /(手札に加える|公開し)/.test(text)) {
    hasNonBuffValue = true;
    score = Math.max(score, 32);
  }

  // アーカイブエール回収・付与
  const archCheerM = text.match(/アーカイブの[^。]*?エール\s*([0-9０-９]+)?(?:[～〜\-−]([0-9０-９]+))?枚[^。]*?(送る|送り|付ける|アタッチ)/);
  if (archCheerM) {
    const cheerCount = (p.archive || []).filter((c) => c.kind === 'cheer').length;
    if (cheerCount > 0) {
      hasNonBuffValue = true;
      const maxC = toIntJa(archCheerM[2] || archCheerM[1] || '1');
      score += Math.min(cheerCount, maxC) * 16 + 8;
    }
  }
  // エールデッキから送る
  if (/エールデッキから/.test(text) && /(送る|送り|付ける|アタッチ)/.test(text) && (p.cheerDeck?.length || 0) > 0) {
    hasNonBuffValue = true;
    score += 24;
  }
  // エール付け替え
  if (/エール[^。]*付け替え/.test(text) && engine._stageHolomems(p).some((h) => (h.cheers || []).length > 0)) {
    hasNonBuffValue = true;
    score = Math.max(score, 18);
  }

  // バトンタッチコスト軽減
  const batonRedM = text.match(/バトンタッチに必要な[^。]*?[-−]([0-9０-９]+)/);
  let batonUseful = false;
  if (batonRedM) {
    const canBaton = !p.usedBatonTouchThisTurn && p.center && !p.center.rested
      && (p.back || []).some((b) => b && !b.rested && !b.faceDown);
    if (canBaton) {
      batonUseful = true;
      const rawCost = (p.center.stack[0].batonTouch || []).length;
      score += rawCost > 0 ? 12 : 4;
    }
  }

  // アーカイブ回収（非エール手札戻し）
  if (/アーカイブの[^。]*?手札に戻/.test(text)) {
    const hasArchCard = (p.archive || []).some((c) => c.kind !== 'cheer');
    if (hasArchCard) {
      hasNonBuffValue = true;
      score = Math.max(score, 22);
    }
  }

  // 特殊ダメージ・お休み妨害・交代
  const sd = text.match(/特殊ダメージ\s*([0-9０-９]+)/);
  if (sd) {
    hasNonBuffValue = true;
    score = Math.max(score, 18 + toIntJa(sd[1]) * 0.4);
  }
  if (/お休みさせる/.test(text) && (opp?.back || []).some((b) => b && !b.rested)) {
    hasNonBuffValue = true;
    score = Math.max(score, 26);
  }
  if (/交代/.test(text)) {
    hasNonBuffValue = true;
    score = Math.max(score, 16);
  }

  // 回復
  const hasDamaged = engine._stageHolomems(p).some((h) => (h.damage || 0) > 0);
  if (/回復/.test(text) && hasDamaged) {
    hasNonBuffValue = true;
    score = Math.max(score, 22);
  }

  // アーツ打点バフ
  const atkBuffM = text.match(/アーツ[+＋]([0-9０-９]+)/);
  if (atkBuffM) {
    const bonus = toIntJa(atkBuffM[1]);
    if (hasReadyAttackerThisTurn(engine, idx, p)) {
      score = hasNonBuffValue ? score + Math.min(20, bonus * 0.4) : Math.max(score, 16 + Math.min(26, bonus * 0.5));
    } else if (!hasNonBuffValue && !batonUseful) {
      return -10; // 攻撃不能時の純バフ空撃ち抑制
    }
  }

  // 純バトン軽減サポートの空撃ち抑制
  if (batonRedM && !hasNonBuffValue && !atkBuffM && !batonUseful) {
    return -10;
  }

  // ホロパワー消費ガード（SPコスト割れ / 閾値ボーナス割れ・達成直前 / 反応型推しスキルコスト割れ）
  const hpCost = supportHoloPowerCost(card);
  if (hpCost > 0) {
    if (p.holoPower.length < hpCost) return -10;
    const res = oshiHoloPowerReserve(engine, idx, p);
    if (res.spCost > 0 && p.holoPower.length - hpCost < res.spCost) {
      score -= 35;
    } else if (res.reactiveCost > 0 && p.holoPower.length >= res.reactiveCost && p.holoPower.length - hpCost < res.reactiveCost) {
      score -= 45;
    } else if (res.threshold > 0 && p.holoPower.length >= res.threshold && p.holoPower.length - hpCost < res.threshold) {
      score -= 45;
    } else if (res.threshold > 0 && p.holoPower.length >= res.threshold - 2 && p.holoPower.length - hpCost < res.threshold) {
      score -= 35;
    }
  }

  if (score === 0 && !hasNonBuffValue && !batonUseful && !atkBuffM) return 12;
  if (SELF_BOUNCE_RE.test(text)) {
    score += selfBounceSynergyDelta(engine, idx, p, opp, text);
  }
  return score;
}

/** 既存スコアに対する汎用安全ガード（空撃ち・閾値直前ホロパワー消費のみ） */
function applySupportGuards(engine, idx, p, card, score) {
  if (score == null || score <= 0) return score;
  const text = card.supportText || '';
  // 純バフ・純バトン軽減の空撃ち抑止（ドロー/サーチ/回収/特殊ダメ/回復等の複合効果は除外）
  const hasOtherValue = /枚引|手札に加える|ステージに出す|登場させ|アーカイブ|特殊ダメージ|回復|ホロパワー|お休みさせる|交代|エール/.test(text);
  if (!hasOtherValue) {
    if (/アーツ[+＋]\d+/.test(text) && !hasReadyAttackerThisTurn(engine, idx, p)) return -10;
    if (/バトンタッチに必要な[^。]*[-−]\d+/.test(text)
      && (p.usedBatonTouchThisTurn || !p.center || p.center.rested || !(p.back || []).some((b) => b && !b.rested && !b.faceDown))) {
      return -10;
    }
  }
  const hpCost = supportHoloPowerCost(card);
  if (hpCost > 0) {
    if (p.holoPower.length < hpCost) return -10;
    const res = oshiHoloPowerReserve(engine, idx, p);
    if (res.spCost > 0 && p.holoPower.length - hpCost < res.spCost) {
      return score - 35;
    }
    if (res.reactiveCost > 0 && p.holoPower.length >= res.reactiveCost && p.holoPower.length - hpCost < res.reactiveCost) {
      return score - 45;
    }
    if (res.threshold > 0 && p.holoPower.length >= res.threshold && p.holoPower.length - hpCost < res.threshold) {
      return score - 45;
    }
    if (res.threshold > 0 && p.holoPower.length >= res.threshold - 2 && p.holoPower.length - hpCost < res.threshold) {
      return score - 35;
    }
  }
  return score;
}

/** アーツテキストから「手札の特定カードをアーカイブしてアーツ+N」弾薬仕様を汎用抽出 */
function parseHandDiscardAmmoSpec(art) {
  const text = art?.text || '';
  if (!text) return null;
  const m = text.match(/自分の手札の(?:カード名に「([^」]+)」を含む)?(?:#([^\s、。を持の]+)(?:を持つ|の))?([^0-9０-９、。\n]{0,16}?)(?:([0-9０-９]+)[～〜\-−])?([0-9０-９]+)枚[^。]*?アーカイブできる[：:]\s*アーカイブした[^。]*?1枚につき[^。]*?アーツ[+＋]([0-9０-９]+)/);
  if (!m) return null;
  const nameIncludes = m[1] || null;
  const tag = m[2] || null;
  const typeRaw = (m[3] || '').trim();
  const maxCount = toIntJa(m[5] || m[4] || '1');
  const bonusPerCard = toIntJa(m[6] || '0');
  if (bonusPerCard <= 0 || maxCount <= 0) return null;
  if (!nameIncludes && !tag && !typeRaw) return null;
  return { nameIncludes, tag, typeRaw, maxCount, bonusPerCard };
}

function cardMatchesAmmoSpec(card, spec) {
  if (!card || !spec) return false;
  if (spec.nameIncludes && !(card.name || '').includes(spec.nameIncludes)) return false;
  if (spec.tag && !(card.tags || []).includes(spec.tag)) return false;
  const tr = spec.typeRaw;
  if (tr) {
    if (/アイテム/.test(tr) && card.supportType !== 'アイテム') return false;
    else if (/イベント/.test(tr) && card.supportType !== 'イベント') return false;
    else if (/ツール/.test(tr) && card.supportType !== 'ツール') return false;
    else if (/マスコット/.test(tr) && card.supportType !== 'マスコット') return false;
    else if (/ファン/.test(tr) && card.supportType !== 'ファン') return false;
    else if (/サポート/.test(tr) && card.kind !== 'support') return false;
    else if (/ホロメン/.test(tr) && card.kind !== 'holomen') return false;
  }
  return true;
}

/** 自軍前衛（今ターン攻撃可能な個体・進化可能先含む）が要求する手札破棄弾薬か評価 */
function evaluateHandDiscardAmmo(engine, idx, card) {
  if (!card) return { isAmmo: false, breaksKO: false, bonus: 0 };
  const p = engine?.state?.players?.[idx];
  const opp = engine?.state?.players?.[1 - idx];
  if (!p) return { isAmmo: false, breaksKO: false, bonus: 0 };
  const s = engine.state;
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
  if (isFirstTurnGoingFirst) return { isAmmo: false, breaksKO: false, bonus: 0 };

  const oppTargets = [opp?.center, opp?.collab].filter(Boolean);
  let isAmmo = false;
  let breaksKO = false;
  let bestBonus = 0;

  const inspectAttacker = (h, topCard) => {
    for (const a of (topCard?.arts || [])) {
      const spec = parseHandDiscardAmmoSpec(a);
      if (!spec || !cardMatchesAmmoSpec(card, spec)) continue;
      if (!canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) continue;
      const matches = (p.hand || []).filter((c) => cardMatchesAmmoSpec(c, spec));
      const beforeN = Math.min(spec.maxCount, matches.length);
      const afterN = Math.min(spec.maxCount, Math.max(0, matches.length - 1));
      if (beforeN <= afterN) continue;
      isAmmo = true;
      bestBonus = Math.max(bestBonus, spec.bonusPerCard);
      const savedTop = h.stack[0];
      try {
        h.stack[0] = topCard;
        for (const t of oppTargets) {
          const rem = Math.max(0, engine.effectiveHp(t) - (t.damage || 0));
          if (rem <= 0) continue;
          const baseDmg = engine._artEffectiveDamage(h, a, idx, t.stack[0].color, t);
          if (baseDmg + beforeN * spec.bonusPerCard >= rem && baseDmg + afterN * spec.bonusPerCard < rem) {
            breaksKO = true;
          }
        }
      } finally {
        h.stack[0] = savedTop;
      }
    }
  };

  for (const h of [p.center, p.collab]) {
    if (!h || h.rested) continue;
    inspectAttacker(h, h.stack[0]);
    for (const hc of (p.hand || [])) {
      if (hc?.kind === 'holomen' && engine._canBloom(h, hc)) {
        inspectAttacker(h, hc);
      }
    }
  }
  return { isAmmo, breaksKO, bonus: bestBonus };
}

/** lookahead.js 用: 前衛アーツの手札破棄弾薬として温存すべきサポートか（greedy shortcut バイパス抑止） */
export function isHandDiscardAmmoForReadyArt(engine, idx, card) {
  const info = evaluateHandDiscardAmmo(engine, idx, card);
  if (!info.isAmmo) return false;
  const p = engine?.state?.players?.[idx];
  const opp = engine?.state?.players?.[1 - idx];
  if (info.breaksKO) return true;
  // 盤面が既に展開済みで相手前衛が残っている時は先読み／採点に委ねて即浪費を防ぐ
  if (p && engine._stageCount(p) >= 3 && opp?.center) return true;
  return false;
}

/** 墓地 `#タグ` 枚数閾値（例: アーカイブに#文化を持つサポートが5枚以上）に近づけるサポートの汎用ボーナス */
function archiveTagThresholdBonus(engine, idx, p, card) {
  if (!p || !card || card.kind !== 'support') return 0;
  // 場に残る装備系（ツール/マスコット/ファン）は即座にアーカイブへ送られないため除外
  if (['ツール', 'マスコット', 'ファン'].includes(card.supportType)) return 0;
  const tags = card.tags || [];
  if (tags.length === 0) return 0;

  const sources = [];
  for (const h of engine._stageHolomems(p)) sources.push(h.stack[0]);
  for (const hc of (p.hand || [])) if (hc?.kind === 'holomen') sources.push(hc);
  if (p.oshi) sources.push(p.oshi);

  const seen = new Set();
  let bonus = 0;
  for (const src of sources) {
    const txt = cardTextsForSynergy(src);
    if (!txt || !txt.includes('アーカイブ') || !txt.includes('#')) continue;
    for (const m of txt.matchAll(/アーカイブに#([^\s、。をがはも]+?)(?:を持つ(サポート|ホロメン|イベント|アイテム|カード))?が\s*([0-9０-９]+)\s*枚以上/g)) {
      const tag = m[1];
      const typeFilter = m[2] || '';
      const thr = toIntJa(m[3]);
      if (!tag || thr <= 0 || !tags.includes(tag)) continue;
      if (typeFilter === 'イベント' && card.supportType !== 'イベント') continue;
      if (typeFilter === 'アイテム' && card.supportType !== 'アイテム') continue;
      const key = `${tag}|${typeFilter}|${thr}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cur = (p.archive || []).filter((ac) => {
        if (!ac || !(ac.tags || []).includes(tag)) return false;
        if (typeFilter === 'サポート' && ac.kind !== 'support') return false;
        if (typeFilter === 'ホロメン' && ac.kind !== 'holomen') return false;
        if (typeFilter === 'イベント' && ac.supportType !== 'イベント') return false;
        if (typeFilter === 'アイテム' && ac.supportType !== 'アイテム') return false;
        return true;
      }).length;
      if (cur < thr) {
        const gap = thr - cur;
        if (gap === 1) bonus = Math.max(bonus, 35);
        else if (gap === 2) bonus = Math.max(bonus, 22);
      }
    }
  }
  return bonus;
}

/** サポートカードの価値（デッキプロファイルのヒント ＞ カード定義 ai.playValue / ai.supportValue ＞ テキスト汎用評価） */
function supportValue(engine, p, card) {
  const def = engine.registry.get(card.number);
  const idx = engine.state.players.indexOf(p);
  const opp = idx >= 0 ? engine.state.players[1 - idx] : null;
  // 手札全戻し・リフレッシュ系（マネちゃん・ギリわるロボ等）:
  // 公開枚数差・自手札品質損失・相手手札干渉ゲインを動的に計算する（静的 supportValue より優先）
  if (isRefreshSupport(card)) {
    const info = analyzeRefreshSupport(engine, idx, card, def);
    // 条件達成で相手の手札を削る高価値リフレッシュは place/装着より先に優先発動できるよう -1 抑制を外す
    if (info.isMutualActive && info.oppDelta > 0 && info.score >= 70) {
      return info.score;
    }
    if (hasUsableBeforeRefresh(engine, p, card)) {
      return Math.min(-1, info.score);
    }
    return info.score;
  }
  // デッキプロファイルの「使いどころ」ヒント（デッキ文脈はカード単体ヒントより強い）
  const prof = gamePlanOf(engine, idx).profile;
  const hint = prof?.supportHints?.[card.number];
  let score = null;
  let fromLowScale = false;
  if (hint != null) {
    score = typeof hint === 'function' ? hint({ engine, idx, player: p, card, opp }) : hint;
  } else {
    const pv = resolveHint(def?.ai?.playValue, { engine, idx, player: p, card, opp });
    if (pv != null) {
      if (pv <= 0) {
        score = pv; // 明示的な温存・不可判定を尊重
      } else if (pv <= 10) {
        // 1〜10スケール想定の低単一値を 0〜100 スケールへ正規化してテキスト推定と統合
        fromLowScale = true;
        const textVal = estimateSupportTextValue(engine, idx, p, opp, card);
        if (textVal < 0) score = textVal;
        else {
          const mult = 0.65 + (pv / 10) * 0.6;
          score = Math.max(pv * 4, Math.round(textVal * mult));
        }
      } else {
        score = pv;
      }
    } else if (def?.ai?.supportValue) {
      score = def.ai.supportValue({ engine, idx, player: p, card, opp });
    }
  }
  let res;
  if (score != null) {
    // 1〜10 スケール正規化パスでは estimateSupportTextValue 内にガード適用済み
    let adj = fromLowScale ? score : applySupportGuards(engine, idx, p, card, score);
    if (SELF_BOUNCE_RE.test(card.supportText || '')) {
      adj += selfBounceSynergyDelta(engine, idx, p, opp, card.supportText || '');
    }
    res = adj;
  } else {
    res = estimateSupportTextValue(engine, idx, p, opp, card);
  }
  if (res >= 0) {
    res += archiveTagThresholdBonus(engine, idx, p, card);
  }
  return res;
}

/**
 * 「フリープレイ」= 発動にコスト/犠牲/デメリットが無く、ドロー/サーチで手札・情報を
 * 増やすだけの行動か。これらは引いた結果が他の判断を変えうるので「先に・必ず」打つべき。
 *   - カード定義 ai.freePlay があれば最優先で従う（明示指定）
 *   - 無ければテキストから汎用判定（ドロー/デッキサーチ かつ コスト語が無い）
 */
export function isFreePlaySupport(engine, card) {
  const def = engine.registry.get(card.number);
  if (!def?.support) return false; // 効果未実装は対象外（温存）
  if (def.ai?.freePlay != null) return !!def.ai.freePlay;
  const text = card.supportText || '';
  const gains = /[\d１２３４５６７８９]枚(引|ドロー)/.test(text)
    || (/デッキ(から|の中)/.test(text) && /(手札に加える|公開)/.test(text));
  if (!gains) return false;
  // コスト/犠牲/デメリットを示す語があればフリーではない
  const hasDownside = /(アーカイブ|捨て|ダウン|コスト|減ら|手札[^。]*戻|失う|エール[^。]*取り除|お休み|ホロパワー)/.test(text);
  return !hasDownside;
}

/**
 * 「デッキからホロメンをステージに出す」発展支援か（ふつうのパソコン等）。
 * place（手札Debutの展開）と同じく未来のアタッカーの土台を作る無条件の発展手＋デッキ圧縮になるので、
 * 先読みのノイズで取りこぼさず貪欲に使ってよい。ドロー/サーチ主体（=手札に引く＝デッキ切れの綱引きがある）は
 * 含めない（それらは先読みに weigh させる）。下振れ語のある支援も除外する。
 */
export function isDevelopSupport(engine, card) {
  const def = engine.registry.get(card.number);
  if (!def?.support) return false; // 効果未実装は対象外
  if (card.limited) return false;  // LIMITEDは1ターン1枚の枠を消費する→貪欲化しない（他の重要なLIMITED支援を潰さない）
  if (def.ai?.develop != null) return !!def.ai.develop; // §4.6 標準スキーマ
  if (def.ai?.developSupport != null) return !!def.ai.developSupport; // 旧スキーマ互換
  const text = card.supportText || '';
  if (!/(ステージに出す|登場させ)/.test(text)) return false;
  if (/(引く|ドロー|手札に加える)/.test(text)) return false; // ドロー/サーチ主体は対象外
  const hasDownside = /(アーカイブ|捨て|ダウン|失う|エール[^。]*取り除|お休み|ホロパワー)/.test(text);
  return !hasDownside;
}

/** 効果テキストからおおまかな価値を推定する（ドロー/サーチ/特殊ダメージ/エール/回復/回収など） */
function estimateEffectText(text, engine, p) {
  if (!text) return 0;
  let v = 8; // 効果がある事自体の基礎点
  if (/[\d１２３４５６７８９]枚(引|ドロー)/.test(text)) v = Math.max(v, 22 + Math.max(0, 6 - p.hand.length) * 2);
  if (/デッキ(から|の中)/.test(text) && /(手札に加える|公開)/.test(text)) v = Math.max(v, 24);
  if (/ステージに出す|登場させる/.test(text)) v = Math.max(v, engine._stageCount(p) < 4 ? 26 : 8);
  const sd = text.match(/特殊ダメージ(\d+)/); if (sd) v = Math.max(v, 16 + Number(sd[1]) * 0.4);
  if (/エール/.test(text) && /(付ける|送る|アタッチ)/.test(text)) {
    const isDeckRamp = /自分の?エールデッキ(?:から|の上から)/.test(text);
    if (isDeckRamp) {
      if ((p?.cheerDeck?.length || 0) > 0) {
        const cntM = text.match(/([0-9０-９]+)(?:[～〜\-−]([0-9０-９]+))?\s*枚/);
        const maxCnt = Math.min(3, p.cheerDeck.length, cntM ? (toIntJa(cntM[2] || cntM[1]) || 1) : 1);
        const colorChoice = /エールデッキから[、,\s]*(?:[白緑赤青紫黄]|好きな色)/.test(text) ? 2 : 0;
        v = Math.max(v, 18 + maxCnt * 8 + colorChoice);
      }
    } else {
      v = Math.max(v, 18);
    }
  }
  if (/回復/.test(text)) v = Math.max(v, 14);
  if (/(アーカイブから|手札に戻|回収)/.test(text)) v = Math.max(v, 16);
  return v;
}

/**
 * コラボエフェクトの価値（この形でコラボした時に得られる効果の見積り）。
 *   collabEffect.canUse が false（例: 後攻1T目限定が2T目以降）なら必ず 0。
 *   カード定義 ai.collabValue 優先 → 効果テキスト(コラボエフェクト)からの汎用推定 → フックのみある場合の保険(18)。
 */
function collabValueOf(engine, p, card, holomem) {
  const def = engine.registry.get(card.number);
  const idx = engine.state.players.indexOf(p);
  const opp = idx >= 0 ? engine.state.players[1 - idx] : null;
  if (def?.collabEffect?.canUse && idx >= 0) {
    const cctx = engine._effectContext(idx, { sourceCard: card, sourceHolomem: holomem });
    if (!def.collabEffect.canUse(cctx)) return 0;
  }
  if (def?.ai?.collabValue) return def.ai.collabValue({ engine, idx, player: p, opp, card, holomem });
  const kw = (card.keywords || []).find((k) => /コラボ/.test(k.subtype || ''));
  if (kw) {
    const kt = kw.text || '';
    if (idx >= 0 && opp && /受けているダメージと同じ数値の特殊ダメージ/.test(kt)) {
      const targets = [];
      const frontOnly = /センターホロメンかコラボホロメン|センターホロメンとコラボホロメン/.test(kt);
      const backOnly = /バックホロメン/.test(kt) && !frontOnly;
      if (!backOnly) {
        if (opp.center) targets.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
        if (opp.collab) targets.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
      }
      if (!frontOnly) {
        (opp.back || []).forEach((b, bi) => { if (b) targets.push({ pos: { zone: 'back', index: bi }, holomem: b, top: b.stack[0] }); });
      }
      const teamReach = Math.max(0, ...[p.center, p.collab].filter((fh) => fh && !fh.rested).map((fh) => bestPayableEffDmg(engine, fh, idx)));
      const odef = engine.registry?.get?.(p.oshi?.number);
      const spFollow = odef?.onSpecialDamageDealtOshiSkill;
      const canSpFollow = !!(spFollow && !p.usedSpOshiSkillThisGame
        && p.usedOshiSkillThisTurn < engine._oshiSkillCap(idx)
        && (p.holoPower?.length || 0) >= (spFollow.cost || 0));
      const spFollowText = canSpFollow ? (p.oshi?.oshiSkills || []).filter((sk) => !sk.sp).map((sk) => sk.text || '').join(' ') : '';
      const spFollowM = spFollowText.match(/特殊ダメージ\s*([0-9０-９]+)/);
      const spFollowAmt = spFollowM ? toIntJa(spFollowM[1]) : 0;
      let best = 0;
      for (const te of targets) {
        const baseDmg = te.holomem.damage || 0;
        if (baseDmg <= 0) continue;
        const effSp = previewSpecialDamage(engine, idx, holomem, false, card, te, baseDmg);
        if (effSp <= 0) continue;
        const rem = Math.max(0, engine.effectiveHp(te.holomem) - baseDmg);
        const lifeLoss = expectedLifeLossOf(te.holomem, engine, 1 - idx);
        let val;
        if (rem > 0 && effSp >= rem) {
          val = 120 + lifeLoss * 30 + (opp.life.length <= lifeLoss ? 100 : 0) + (te.pos.zone === 'center' ? 15 : 0);
          if (te.pos.zone === 'center' && hasActiveCenterLifeBonus(engine, idx, holomem)) val += 120;
        } else if (rem > 0 && spFollowAmt > 0 && (te.pos.zone === 'center' || te.pos.zone === 'collab') && effSp + previewSpecialDamage(engine, idx, null, true, p.oshi, te, spFollowAmt) >= rem) {
          val = 105 + lifeLoss * 25 + (opp.life.length <= lifeLoss ? 90 : 0) + (te.pos.zone === 'center' ? 12 : 0);
        } else {
          val = Math.min(75, effSp * 0.55) + (teamReach > 0 && rem - effSp <= teamReach ? 22 : 0);
        }
        if (val > best) best = val;
      }
      return best;
    }
    const est = estimateEffectText(kt, engine, p);
    // 後攻1T目限定コラボは今ターンを逃すと永続的に不発になる（機会損失ゼロの無償アド）
    return est >= 14 && isGoingSecondT1OnlyCollab(card) ? est + 12 : est;
  }
  return def?.collabEffect ? 18 : 0;
}

/**
 * 現在の決定ポイントの各選択肢に点数を付ける。
 * @returns {Object<string, number>} optionId -> score
 */
export function scoreOptions(engine, idx, pending = engine.state.pending) {
  const out = {};
  if (!pending) return out;
  const p = engine.state.players[idx];
  switch (pending.type) {
    case 'stepPause':
      out.ok = 1;
      break;
    case 'chooseFirstPlayer': {
      // 公式ルール6.2.1.5: 抽選勝者が先攻・後攻を選ぶ。
      // 基本は先攻やや優位(+8)。自分のデッキ＋手札に「後攻で最初のターン」条件のコラボ効果持ちDebutが多い場合は後攻を選ぶ。
      const isSecondT1CollabDebut = (c) => c && c.kind === 'holomen' && c.bloomLevel === 'Debut'
        && (c.keywords || []).some((k) => /コラボ/.test(k.subtype || '') && /後攻/.test(k.text || ''));
      const ownHand = p?.hand || [];
      const ownPool = [...ownHand, ...(p?.deck || [])];
      const secondDeckCount = ownPool.filter(isSecondT1CollabDebut).length;
      const secondHandCount = ownHand.filter(isSecondT1CollabDebut).length;
      const firstScore = 8;
      const secondScore = Math.min(20, secondDeckCount * 1.4 + secondHandCount * 3);
      for (const o of pending.options) {
        const picksFirst = o.value != null ? (o.value === idx) : (o.id === `first_${idx}`);
        out[o.id] = o.id === 'random' ? 0 : (picksFirst ? firstScore : secondScore);
      }
      break;
    }
    case 'redraw': {
      const debuts = p.hand.filter((c) => c.kind === 'holomen' && c.bloomLevel === 'Debut');
      const wantRedraw = debuts.length <= 1; // Debut が1枚以下なら引き直す
      out.yes = wantRedraw ? 10 : 0;
      out.no = wantRedraw ? 0 : 10;
      break;
    }
    case 'placementCenter': {
      // 公式ルール6.2.1.5準拠で先攻確定時は「後攻1T限定コラボDebut」の効果は発動不可のためバック温存ペナルティを外す
      const isGoingFirstConfirmed = engine.state.firstPlayer != null && engine.state.firstPlayer === idx;
      for (const o of pending.options) {
        const card = p.hand[o.handIndex];
        let v = holomenValue(card);
        // コラボエフェクト持ちはバックに温存したい（コラボはバック→コラボ位置への移動で誘発するため、
        // センターに置くと活かせない）。同程度のステータスなら効果無しをセンターへ回す。
        if (engine.registry.get(card.number)?.collabEffect
          && !(isGoingFirstConfirmed && isGoingSecondT1OnlyCollab(card))) {
          v -= 25;
        }
        // デッキプロファイルのセンター優先名（初期配置から持続アタッカーのラインをセンターに据える）
        const prefer = gamePlanOf(engine, idx).profile?.centerPreferNames;
        const names = [card.name, ...(card.nameAliases || [])];
        if (prefer?.some((n) => names.includes(n))) v += 30;
        out[o.id] = v;
      }
      break;
    }
    case 'placementPenalty':
      for (const o of pending.options) out[o.id] = -cardKeepValue(p.hand[o.handIndex], engine, idx);
      break;
    case 'placementBack': {
      const pi = pairInfoFor(engine, idx);
      const isGoingFirstConfirmed = engine.state.firstPlayer != null && engine.state.firstPlayer === idx;
      for (const o of pending.options) {
        if (o.id === 'done') { out[o.id] = 0; continue; }
        const card = p.hand[o.handIndex];
        let v = holomenValue(card);
        if (engine.registry.get(card.number)?.collabEffect
          && !(isGoingFirstConfirmed && isGoingSecondT1OnlyCollab(card))) {
          v += 25; // コラボ候補はバックに置く
        }
        if (pi.pairNames.some((pn) => (pi.stageCount.get(pn) || 0) === 0 && engine._nameIs(card, pn))) v += 60;
        out[o.id] = v;
      }
      break;
    }
    case 'chooseCenter':
      for (const o of pending.options) {
        const h = p.back[o.backIndex];
        let v = h ? holomenValue(h.stack[0]) + engine.effectiveHp(h) - h.damage : -Infinity;
        // デッキプロファイルのセンター優先名（持続アタッカー/推しステージスキルの発動条件。
        // FUWAMOCO=モココ・ルイ系=鷹嶺ルイ等）。別名（としても扱う）にも一致させる
        if (h) {
          if (!h.rested && gamePlanOf(engine, idx).profile?.developmentTag) {
            const artDamage = bestPayableEffDmg(engine, h, idx);
            const oneNextCheer = p.cheerDeck.length > 0 && attackCheerGap(engine, idx, h) === 1;
            v += artDamage > 0 ? Math.min(36, artDamage * 0.24) : (oneNextCheer ? 8 : 0);
          }
          const prefer = gamePlanOf(engine, idx).profile?.centerPreferNames;
          const names = [h.stack[0].name, ...(h.stack[0].nameAliases || [])];
          if (prefer?.some((n) => names.includes(n))) v += 60;
        }
        out[o.id] = v;
      }
      break;
    case 'attachCheer':
      scoreCheerTargets(engine, idx, pending, out);
      break;
    case 'attachLifeCheer':
      scoreLifeCheerTargets(engine, idx, pending, out);
      break;
    case 'main':
      scoreMainActions(engine, idx, pending, out);
      break;
    case 'performance':
      scorePerformance(engine, idx, pending, out);
      break;
    case 'effectChoice':
      scoreEffect(engine, idx, pending, out);
      break;
    case 'endOfTurnOshiSkill': {
      // ターン終了時の起動型推しスキル（hBP08-007 等）。カード定義 ai.value があれば従い、
      // 無ければ SP温存ガードを通してから控えめな既定値 8 で「使う」。
      const od = engine.registry.get(p.oshi?.number)?.onEndOfTurnOshiSkill;
      const explicitVal = resolveHint(od?.ai?.value, { engine, idx, player: p, opp: engine.state.players[1 - idx] });
      let yes;
      if (explicitVal != null) {
        yes = explicitVal;
      } else {
        const effCost = Number(od?.cost) || 0;
        const spSkill = (p.oshi?.oshiSkills || []).find((sk) => sk.sp);
        const spCostNum = !od?.sp && effCost > 0 && spSkill && !p.usedSpOshiSkillThisGame
          ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
          : 0;
        yes = (spCostNum > 0 && p.holoPower.length - effCost < spCostNum) ? -18 : 8;
      }
      for (const o of pending.options) out[o.id] = o.value ? yes : 0;
      break;
    }
    default:
      for (const o of pending.options) out[o.id] = 0;
  }
  return out;
}

/** 自分の手札にこのホロメンから進化できる2ndカードがあるか（公開/自情報のみ） */
function hasMatching2ndInHand(engine, p, holomem) {
  const top = holomem?.stack?.[0];
  if (!top) return false;
  return (p.hand || []).some((c) => c.kind === 'holomen'
    && engine._hasBloomLevel(c, '2nd')
    && engine._canBloom(holomem, c, { ignoreFirstTurn: true }));
}

/** ライフ減少時のエール貼り先専用評価（attachLifeCheer）:
 *  相手ターン攻撃中（または次リセット直前）に貼るため、
 *  「追撃で落ちる前衛」や「次リセットでお休みになる低HPコラボDebut」を強く避け、
 *  生き残るバックの本命 1st/2nd または相手ターンを耐えて返せるセンター主力を最優先する。 */
function scoreLifeCheerTargets(engine, idx, pending, out) {
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
  const cheer = pending.cheer;
  const oppIdx = 1 - idx;
  const oppExtra = opponentExtraCheerProjection(engine, oppIdx);
  const noCheerNames = gamePlanOf(engine, idx).profile?.noCheerNames || [];

  const bestEffDmg = (h, cheers) => {
    let d = 0;
    for (const a of (h.stack[0].arts || [])) {
      d = Math.max(d, artTotalPotentialDmg(engine, h, a, cheers, idx, opp?.center?.stack?.[0], opp?.center));
    }
    return d;
  };

  for (const opt of pending.options) {
    const h = engine._holomemAt(p, opt.pos);
    if (!h) { out[opt.id] = -Infinity; continue; }
    const top = h.stack[0];
    const arts = top.arts || [];
    const hfArts = engine._higherFormArts(top);
    const allArts = [...arts, ...knownHigherFormArtsFor(engine, h, idx, { includeHand: true }), ...hfArts];
    const cap = effectiveCheerCapFor(engine, h, idx, hfArts, { includeHand: true });
    const afterCheers = cheer ? [...h.cheers, cheer] : [...h.cheers];
    const effCheersNow = effectiveCheerCount(engine, h, idx, h.cheers);
    const effCheersAfter = effectiveCheerCount(engine, h, idx, afterCheers);
    const dmgNow = bestEffDmg(h, h.cheers);
    const dmgAfter = cheer ? bestEffDmg(h, afterCheers) : dmgNow;
    const gain = Math.max(0, dmgAfter - dmgNow);
    const thrInfo = cheer ? cheerThresholdStepInfo(engine, h, h.cheers, afterCheers, idx, allArts) : { advanced: false, bonus: 0, justReached: false };
    const hpRemain = Math.max(0, engine.effectiveHp(h) - h.damage);
    const lifeLoss = expectedLifeLossOf(h, engine, idx);
    const zone = opt.pos.zone;
    const lvl = top.bloomLevel;
    const isFollowupDanger = (zone === 'center' || zone === 'collab') && (
      incomingDamageToCenter(engine, opp, oppIdx, h, { extraCheers: engine.state.turnPlayer === oppIdx ? 0 : oppExtra, includeBackAttackers: engine.state.turnPlayer !== oppIdx }) >= hpRemain
      || hpRemain <= 80
    );

    let score = 0;
    // 上限超過・エール禁止は最優先で回避
    if (cheer && effCheersNow >= cap && gain === 0 && !thrInfo.advanced) {
      score -= 100 + (effCheersNow - cap) * 20;
      out[opt.id] = score;
      continue;
    }
    if (thrInfo.advanced) {
      score += thrInfo.bonus * 0.65;
    }
    if (noCheerNames.includes(top.name)) {
      score -= 25;
    }

    // ゾーン別の生存・行動可能性ベース
    if (zone === 'back') {
      if (lvl === '2nd') score += 58;
      else if (lvl === '1st') {
        score += 50;
        if (hasMatching2ndInHand(engine, p, h)) score += 14;
        else if (allArts.some((a) => (a.dmg || 0) >= 100)) score += 8;
      } else {
        score += hpRemain <= 80 ? 4 : 16;
      }
      score += Math.min(8, Math.max(0, hpRemain - 70) * 0.06);
    } else if (zone === 'center') {
      if (isFollowupDanger) {
        // このあと追撃で落ちるセンター（特にBuzz）には貼らない
        score -= 45 * Math.max(1, lifeLoss);
      } else {
        // 相手ターンを耐えきって返しに殴れる健康なセンター主力
        if (lvl === '2nd') score += 62;
        else if (lvl === '1st') score += 52;
        else score += 22;
        if (gain >= 80) score += 16;
        else if (gain > 0) score += Math.min(12, gain * 0.12);
      }
    } else if (zone === 'collab') {
      // 次リセットでお休みになってバックへ下がるコラボ（特に低HP Debut / 追撃落ち）は強く避ける
      score -= 22;
      if (lvl === 'Debut' || lvl === 'Spot') score -= 18;
      if (hpRemain <= 100) score -= 18;
      if (isFollowupDanger) score -= 30 * Math.max(1, lifeLoss);
    }

    // 将来の大技に向けた色前進
    const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
    if (big && cheer && unmetCostFor(engine, afterCheers, big.cost, h, idx) < unmetCostFor(engine, h.cheers, big.cost, h, idx)) {
      score += 4 + Math.min(18, (big.dmg || 0) * 0.08);
    }
    if (cheer && effCheersAfter <= cap && planNeedsColor(engine, idx, top, cheer.color)) {
      const lvlW = lvl === '2nd' ? 1 : lvl === '1st' ? 0.9 : 0.4;
      score += planLineBonus(engine, idx, top, 12, 7) * lvlW;
    }

    out[opt.id] = score;
  }
}

/** エールの送り先スコア（アーツ解放・前進・過剰投資・リーサル到達・確定ダウン回避・バック本命育成） */
function scoreCheerTargets(engine, idx, pending, out) {
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
  const cheer = pending.cheer;
  const oppCenter = opp.center;
  const oppCenterRemain = oppCenter ? Math.max(0, engine.effectiveHp(oppCenter) - oppCenter.damage) : 0;
  const oppColor = oppCenter ? oppCenter.stack[0].color : null;
  const oppExtra = opponentExtraCheerProjection(engine, 1 - idx);
  const isDoomedHost = (h) => {
    if (!h) return false;
    const rem = Math.max(0, engine.effectiveHp(h) - h.damage);
    // 確定ダウン減点(-35)は未確認の上位進化ではなく公開盤面＋現実的な共有エール予算で判定
    const thr = incomingDamageToCenter(engine, opp, 1 - idx, h,
      { extraCheers: oppExtra, includeBackAttackers: true, includeHigherForms: false });
    return thr > 0 && thr >= rem;
  };
  const myCenterDoomed = isDoomedHost(p.center);
  const myCollabDoomed = isDoomedHost(p.collab);
  const artDmgVs = (h, a) => {
    let v = (a.dmg || 0) + Math.max(0, engine.effects.artsBonus(h, idx));
    for (const tk of a.tokkou || []) if (oppColor === tk.color) v += tk.value;
    return v;
  };
  // 指定エール構成で「今払えるアーツ」の最大実効火力（dmgBonus・内蔵特殊ダメージ・ダメージミラーギフト込み。カード番号は見ない）。
  const bestEffDmg = (h, cheers) => {
    let d = 0;
    for (const a of (h.stack[0].arts || [])) {
      d = Math.max(d, artTotalPotentialDmg(engine, h, a, cheers, idx, oppCenter?.stack?.[0], oppCenter));
    }
    return d;
  };
  // 最善の色であと extra 枚足せば撃てるアーツも含めた最大火力（今ターン到達可能火力。budgetリーサル用の概算）
  const bestReachableDmg = (h, cheers, extra) => {
    let d = 0;
    for (const a of (h.stack[0].arts || [])) {
      if (canPayCheersPerf(engine, cheers, a.cost, h, idx) || unmetCostFor(engine, cheers, a.cost, h, idx) <= extra) d = Math.max(d, artDmgVs(h, a));
    }
    return d;
  };
  // 今ターン効果で足せるエール枚数（自分の手札・盤面のみ。リーサル準備の見積りに使う）
  const budget = cheerBudgetThisTurn(engine, idx);
  // 高コスト大技（5エール以上・180点以上）未充足の本命育成ライン、およびエール閾値未達成の2ndラインを検出し、分散投資を抑えて集中完成させる
  const hasExtraCheerStep = !!engine._oshiStage?.(idx)?.extraCheerStep;
  let highCostFinisher = null;
  let bestFinRank = -Infinity;
  const stageList = engine._stageHolomems(p);
  const subCheerCount = stageList.filter((sh) => (sh.cheers || []).length >= 1).length;
  const hasUnmetThr2nd = stageList.find((sh) => {
    if (!sh || isDoomedHost(sh) || sh.stack[0]?.bloomLevel !== '2nd') return false;
    return (sh.stack[0].arts || []).some((a) => parseArtCheerThresholds(a).some((thr) =>
      thr.kind === 'threshold' && meetsThresholdOshi(engine, idx, thr)
      && countMatchingCheersForThr(engine, sh, idx, thr) < thr.minCount
      && (thr.bonusDmg || 0) + (thr.specialDmg || 0) >= 60));
  }) || null;
  for (const sh of stageList) {
    if (!sh || isDoomedHost(sh)) continue;
    const sTop = sh.stack[0];
    const knownEvArts = knownHigherFormArtsFor(engine, sh, idx, { includeHand: true });
    const candArts = [...(sTop.arts || []), ...knownEvArts, ...engine._higherFormArts(sTop)];
    let bestArt = null;
    let bestUnmet = Infinity;
    for (const a of candArts) {
      const need = (a.cost || []).length;
      let estDmg = a.dmg || 0;
      for (const thr of parseArtCheerThresholds(a)) {
        if (!meetsThresholdOshi(engine, idx, thr)) continue;
        if (thr.kind === 'discard' && thr.perTagName) {
          const cnt = stageList.filter((x) => (x.stack?.[0]?.tags || []).includes(thr.perTagName)).length;
          estDmg += cnt * (thr.perTagBonus || 0);
        } else {
          estDmg += (thr.bonusDmg || 0) + (thr.specialDmg || 0);
        }
      }
      if (need < 5 || estDmg < 180) continue;
      const u = unmetCostFor(engine, sh.cheers, a.cost, sh, idx);
      if (u <= 0) continue;
      if (!bestArt || u < bestUnmet || (u === bestUnmet && estDmg > (bestArt._estDmg || bestArt.dmg || 0))) {
        bestArt = { ...a, _estDmg: estDmg };
        bestUnmet = u;
      }
    }
    if (!bestArt) continue;
    const has2ndHand = hasMatching2ndInHand(engine, p, sh);
    const rank = (sTop.bloomLevel === '2nd' ? 40 : (has2ndHand ? 28 : sTop.bloomLevel === '1st' ? 18 : 8))
      + (sh === p.center ? 16 : 0)
      + (10 - Math.min(10, bestUnmet)) * 2;
    if (rank > bestFinRank) {
      bestFinRank = rank;
      highCostFinisher = { h: sh, art: bestArt, unmetBefore: bestUnmet };
    }
  }
  for (const opt of pending.options) {
    const h = engine._holomemAt(p, opt.pos);
    if (!h) { out[opt.id] = -Infinity; continue; }
    const top = h.stack[0];
    const arts = top.arts || [];
    const isActive = opt.pos.zone === 'center' || opt.pos.zone === 'collab'; // 攻撃できる前衛か
    const isDoomed = (opt.pos.zone === 'center' && myCenterDoomed) || (opt.pos.zone === 'collab' && myCollabDoomed);
    const hpRemain = Math.max(0, engine.effectiveHp(h) - h.damage);
    let score = 0;
    if (arts.length > 0 && cheer) {
      const afterCheers = [...h.cheers, cheer];
      const effCheersNow = effectiveCheerCount(engine, h, idx, h.cheers);
      const effCheersAfter = effectiveCheerCount(engine, h, idx, afterCheers);
      // 使い切れるエール上限(cap)＝現フォーム＋既知領域（手札・アーカイブ・盤面）の同名上位フォームのコスト長および追加エール閾値・任意破棄条件。
      // これを超えるエールは（火力が伸びる/色が前進する等のメリットが無い限り）純粋な過剰付与。
      const hfArts = engine._higherFormArts(top);
      const allArts = [...arts, ...knownHigherFormArtsFor(engine, h, idx, { includeHand: true }), ...hfArts];
      const cap = effectiveCheerCapFor(engine, h, idx, hfArts, { includeHand: true });
      let useful = false;
      // 実効火力の伸び（解放＋枚数依存スケール＋内蔵特殊ダメ＋ダメージミラーを一般的に捕捉）
      const dmgNow = bestEffDmg(h, h.cheers);
      const dmgAfter = bestEffDmg(h, afterCheers);
      const gain = dmgAfter - dmgNow;
      const thrInfo = cheerThresholdStepInfo(engine, h, h.cheers, afterCheers, idx, allArts);
      // オーバーキル抑制: この前衛が「既に」相手センターを倒せるなら、さらに火力を盛ってもライフは増えない（KOは1回ぶん）。
      const alreadyLethal = !!oppCenter && isActive && oppCenterRemain > 0 && dmgNow >= oppCenterRemain;
      // 逆転KO到達判定（死にゆく前衛でも、この1枚で相手センター/コラボを倒し切れるなら例外的に投資OK）
      let unlocksReverseKO = false;
      let reverseKOBonus = 0;
      if (oppCenter && isActive) {
        const others = [p.center, p.collab].filter((x) => x && x !== h);
        const otherDmg = others.reduce((s, x) => s + bestEffDmg(x, x.cheers), 0);
        if (dmgAfter + otherDmg >= oppCenterRemain && dmgNow + otherDmg < oppCenterRemain) {
          unlocksReverseKO = true;
          reverseKOBonus = 60 + Math.max(0, expectedLifeLossOf(oppCenter, engine, 1 - idx) - 1) * 25;
        } else if (opp.collab) {
          const oppCollabRem = Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage);
          if (dmgAfter >= oppCollabRem && dmgNow < oppCollabRem) {
            unlocksReverseKO = true;
            reverseKOBonus = 45 + Math.max(0, expectedLifeLossOf(opp.collab, engine, 1 - idx) - 1) * 25;
          }
        }
        if (!unlocksReverseKO && budget > 0) {
          const otherReach = others.reduce((s, x) => s + bestReachableDmg(x, x.cheers, budget), 0);
          const reachAfter = bestReachableDmg(h, afterCheers, budget) + otherReach;
          const reachBefore = bestReachableDmg(h, h.cheers, budget) + otherReach;
          if (reachAfter >= oppCenterRemain && reachBefore < oppCenterRemain) {
            unlocksReverseKO = true;
            reverseKOBonus = 25;
          }
        }
      }

      if (gain > 0) {
        useful = true;
        if (alreadyLethal) score += isActive ? 4 : 2;
        else if (isActive) {
          score += isDoomed && !unlocksReverseKO
            ? Math.min(8, gain * 0.05) // 確定ダウン寸前の前衛への投資は大幅抑制
            : Math.min(70, 18 + gain * 0.35);
        } else {
          // バックは今ターン殴れないため、10点小突きアーツ解放を過大評価しない
          score += Math.min(18, gain * 0.12);
        }
        if (thrInfo.advanced && !alreadyLethal && !(isDoomed && !unlocksReverseKO)) {
          score += isActive ? (thrInfo.justReached ? 18 : 10) : Math.min(16, thrInfo.bonus * 0.45);
        }
      } else if (thrInfo.advanced) {
        useful = true;
        if (alreadyLethal) score += isActive ? 4 : 2;
        else if (isActive) {
          score += isDoomed && !unlocksReverseKO ? 4 : thrInfo.bonus;
        } else {
          score += Math.min(26, thrInfo.bonus * 0.7);
        }
      } else {
        let advanced = false;
        for (const a of allArts) {
          if (canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) continue;
          if (unmetCostFor(engine, afterCheers, a.cost, h, idx) < unmetCostFor(engine, h.cheers, a.cost, h, idx)) { advanced = true; break; }
        }
        if (advanced) {
          useful = true;
          score += isActive ? (isDoomed && !unlocksReverseKO ? 2 : 12) : 5;
        } else if (effCheersNow >= cap) {
          score -= 100 + (effCheersNow - cap) * 20;
        } else {
          score += 2 - effCheersNow * 0.3;
        }
      }

      // 確定ダウン寸前の前衛（逆転KOにならない場合）は位置ボーナス・集約・planLineをカットし重罰
      if (isDoomed && !unlocksReverseKO) {
        score -= 35 * Math.max(1, expectedLifeLossOf(h, engine, idx));
      } else {
        if (useful) {
          if (opt.pos.zone === 'center') score += 20;
          else if (opt.pos.zone === 'collab') score += 6;
        }
        if (isActive && dmgAfter > 0 && !alreadyLethal) {
          const fronts = [p.center, p.collab].filter(Boolean);
          const teamBestBefore = Math.max(0, ...fronts.map((x) => bestEffDmg(x, x.cheers)));
          const lift = Math.max(0, dmgAfter - teamBestBefore);
          const sustainW = opt.pos.zone === 'center' ? 1 : 0.5;
          if (lift > 0) score += Math.min(50, lift * 0.5) * sustainW;
        }
        if (opt.pos.zone === 'center' && effCheersAfter <= cap && !alreadyLethal) {
          const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
          if (big && unmetCostFor(engine, afterCheers, big.cost, h, idx) < unmetCostFor(engine, h.cheers, big.cost, h, idx)) score += 12;
        }
        // バック育成: 10点Debutではなく「次ターン2ndに乗れる本命1st／大技持ち2nd」へ優先先貼り
        // （ただし前衛がまだ未充足で投資を必要としている時は、前衛の集中投資を優先するバランス）
        if (opt.pos.zone === 'back' && effCheersAfter <= cap) {
          const lvl = top.bloomLevel;
          if (lvl === '2nd') {
            score += 18;
          } else if (lvl === '1st') {
            score += 14;
            if (hasMatching2ndInHand(engine, p, h)) score += 10;
            else if (allArts.some((a) => (a.dmg || 0) >= 100)) score += 3;
          } else if ((top.hp || 0) <= 80) {
            score -= 4; // HP70 Debut は壁にも育成株にも向かない
          }
          const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
          if (big && unmetCostFor(engine, afterCheers, big.cost, h, idx) < unmetCostFor(engine, h.cheers, big.cost, h, idx)) {
            score += Math.min(10, (big.dmg || 0) * 0.04);
          }
          score += Math.min(4, Math.max(0, hpRemain - 70) * 0.04);
        }
        const noCheer = gamePlanOf(engine, idx).profile?.noCheerNames?.includes(top.name);
        if (noCheer) {
          score -= 8;
        } else if (effCheersAfter <= cap && planNeedsColor(engine, idx, top, cheer?.color)) {
          const lvlW = top.bloomLevel === '2nd' ? 1 : top.bloomLevel === '1st' ? 0.9 : 0.45;
          score += planLineBonus(engine, idx, top, 12, 7) * lvlW;
        }
        // 高コスト大技（5〜6エール）本命ラインへの集中投資補正
        if (highCostFinisher) {
          if (h === highCostFinisher.h) {
            const unmetAfterFin = unmetCostFor(engine, afterCheers, highCostFinisher.art.cost, h, idx);
            if (unmetAfterFin < highCostFinisher.unmetBefore) {
              score += 18 + (hasExtraCheerStep ? 12 : 0)
                + (top.bloomLevel === '2nd' ? 14 : 0)
                + (highCostFinisher.unmetBefore <= 2 ? 16 : 0);
            }
          } else if (opt.pos.zone === 'back' && !unlocksReverseKO) {
            const otherSubCount = subCheerCount - ((highCostFinisher.h.cheers || []).length >= 1 ? 1 : 0);
            if (top.bloomLevel === 'Debut' || top.bloomLevel === 'Spot') score -= 16;
            else if (otherSubCount >= 1) score -= 10;
          }
        }
        // 未達成の高報酬エール閾値を持つ2ndが居る場合、バックDebutへのバラ撒きを抑えて閾値到達を優先
        if (hasUnmetThr2nd && h !== hasUnmetThr2nd && opt.pos.zone === 'back' && !unlocksReverseKO && (top.bloomLevel === 'Debut' || top.bloomLevel === 'Spot')) {
          score -= 12;
        }
      }

      if (reverseKOBonus > 0) score += reverseKOBonus;
    }
    out[opt.id] = score;
  }
}

/** メインステップの各行動スコア（パス=0 が基準。正のものだけ実行価値あり） */
function scoreMainActions(engine, idx, pending, out) {
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
  const oppIdx = 1 - idx;
  const myCenter = p.center;
  const myCenterRemain = myCenter ? engine.effectiveHp(myCenter) - myCenter.damage : 0;
  // 相手の脅威は公開盤面の攻撃要員＋共有エール予算で現実的に算出（未確認の上位進化の過大退避・過剰減点を防止）
  const oppExtra = opponentExtraCheerProjection(engine, oppIdx);
  const oppThreat = incomingDamageToCenter(engine, opp, oppIdx, myCenter,
    { extraCheers: oppExtra, includeBackAttackers: true, includeHigherForms: false });
  const underLethal = !!myCenter && oppThreat > 0 && oppThreat >= myCenterRemain;
  const profile = gamePlanOf(engine, idx).profile;

  for (const opt of pending.options) {
    let score = 0;
    switch (opt.kind) {
      case 'pass':
        score = 0;
        break;
      case 'bloom': {
        const newCard = p.hand[opt.handIndex];
        const h = engine._holomemAt(p, opt.pos);
        if (!newCard || !h) break;
        const top = h.stack[0];
        const hpGain = (newCard.hp || 0) - (top.hp || 0);
        const bdef = engine.registry.get(newCard.number);
        // ブルームエフェクトの価値: canUse が false なら必ず 0。
        // そうでなければカード定義 ai.bloomValue（数値または関数）優先、無ければ「効果あり=+40」
        let effVal = 0;
        const bloomCanUse = !bdef?.bloomEffect?.canUse
          || bdef.bloomEffect.canUse(engine._effectContext(idx, { sourceCard: newCard, sourceHolomem: h }));
        if (bloomCanUse) {
          const bv = resolveHint(bdef?.ai?.bloomValue, { engine, idx, player: p, opp, card: newCard, holomem: h });
          effVal = bv != null ? bv : (bdef?.bloomEffect ? 40 : 0);
        }
        // 火力の伸びは「今のエールで実際に出せる火力(即)」を重く、「火力上限(将来)」を軽く評価する。
        // → 燃料の無い大型2ndへの過大評価（ブルームしても撃てない）を防ぎつつ、育成の布石も少し評価。
        const bestEff = (card, arts) => {
          const saved = h.stack[0]; h.stack[0] = card; let d = 0;
          try { for (const a of (arts || [])) if (canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx)); }
          finally { h.stack[0] = saved; }
          return d;
        };
        const oldBestEff = bestEff(top, top.arts);
        const newBestEff = bestEff(newCard, newCard.arts);
        const immediateGain = Math.max(0, newBestEff - oldBestEff);
        const futureGain = Math.max(0, maxArtDmg(newCard) - maxArtDmg(top));
        // 「今ターン攻撃に使える前衛(センター/コラボ・お休みでない)」へのブルームだけ、火力の伸びを満額評価する。
        // 撃てないバック/お休みのホロメンをブルームしても、その火力は今は使えない＝即時火力をほぼ計上しない
        // （撃てない体をHPを下げてまで2ndにする“無駄ブルーム”を抑制。前衛強化＝攻撃に直結するブルームは満額）。
        const canAttackNow = (h === myCenter || h === p.collab) && !h.rested;
        const immW = canAttackNow ? 1 : 0.1;     // 即時火力の伸び: 後衛は撃てないのでほぼ計上しない
        const futW = canAttackNow ? 0.15 : 0.05; // 火力上限(将来)の伸び: 後衛はさらに将来ぶんへ割引
        score = hpGain * 0.4 + immediateGain * 0.4 * immW + futureGain * futW + effVal;
        // 今ターン攻撃可能な前衛がブルームによってアーツ支払い不能（攻撃放棄）に転落する「自爆ブルーム」を抑止
        const isFirstTurnGoingFirstBloom = (engine._isFirstTurnGoingFirst
          ? engine._isFirstTurnGoingFirst(idx)
          : (engine.state.firstPlayer != null && idx === engine.state.firstPlayer && engine.state.turn === 1)) && !p.forcePerformanceStep;
        const bloomKwText = (newCard.keywords || []).filter((k) => /ブルーム/.test(k.subtype || '')).map((k) => k.text || '').join(' ');
        const bloomRampsSelf = bloomCanUse && effVal > 0 && (/エールデッキの上から/.test(bloomKwText)
          || (profile?.developmentTag && p.cheerDeck.length > 0 && /エールデッキ[^。]*エール[^。]*送/.test(bloomKwText)));
        const savesFromLethal = underLethal && h === myCenter && ((newCard.hp || 0) - h.damage > oppThreat);
        const oldRank = BLOOM_LEVEL_RANK[top.bloomLevel] ?? 0;
        const newRank = BLOOM_LEVEL_RANK[newCard.bloomLevel] ?? 0;
        if (newRank === 2 && canAttackNow && !isFirstTurnGoingFirstBloom && opp.center && profile?.developmentTag) {
          const target = opp.center;
          const remain = engine.effectiveHp(target) - target.damage;
          const targetColor = target.stack[0].color;
          const reachesDown = (form, allowCost) => {
            h.stack[0] = form;
            try {
              return (form.arts || []).some((art) => {
                const dmg = artTotalPotentialDmg(engine, h, art, h.cheers, idx, target.stack[0], target);
                if (dmg <= 0) return false;
                const base = engine._artEffectiveDamage(h, art, idx, targetColor, target);
                return dmg >= remain || (allowCost && optionalArtDownDamage(engine, idx, h, art, base, remain) >= remain);
              });
            } finally {
              h.stack[0] = top;
            }
          };
          if (!reachesDown(top, true)) {
            if (reachesDown(newCard, false)) score += 24;
            else if (reachesDown(newCard, true)) score += 16;
          }
        }
        if (canAttackNow && !isFirstTurnGoingFirstBloom && oldBestEff > 0 && newBestEff === 0 && !savesFromLethal && !bloomRampsSelf && effVal < 40) {
          // 同レベル／下位レベルで攻撃不能へ転落する自爆Bloomは上位進化(1st→2nd＋SP加速等)よりさらに強く抑止して確実に枝刈り
          score -= newRank <= oldRank ? (70 + Math.min(30, Math.round(oldBestEff * 0.4))) : 55;
        }
        // 同レベル／下位レベルへの無利得Bloom（HP増なし・即時打点増なし・ブルーム効果なし・致死回避なし・コラボ効果改善なし・エール付き将来強化なし）は
        // 手札1枚とBloom枠を純損するだけなので大幅減点（低HP・無エールの死にかけ2ndへの無駄重ね等を防止）
        const buzzDelta = buzzRiskDelta(engine, idx, p, opp, h, newCard, opt.pos.zone);
        if (newRank <= oldRank && hpGain <= 0 && immediateGain <= 0 && effVal <= 0 && !savesFromLethal && buzzDelta <= 0) {
          const isSameCard = newCard.number === top.number;
          const tdef = isSameCard ? bdef : engine.registry.get(top.number);
          const canTriggerBetterCollab = !isSameCard && opt.pos.zone === 'back' && !h.rested && !p.collab && !p.usedCollabThisTurn
            && collabValueOf(engine, p, newCard, h) > collabValueOf(engine, p, top, h);
          const hasThr = (c) => (c.arts || []).some((a) => parseArtCheerThresholds(a).some((thr) => meetsThresholdOshi(engine, idx, thr)));
          const hasCheerUpgrade = !isSameCard && (h.cheers?.length || 0) > 0 && (
            futureGain > 0 || (hasThr(newCard) && !hasThr(top))
          );
          const hasNewDef = (k) => !!bdef?.[k] && !tdef?.[k];
          const hasNewTrig = (k) => !!bdef?.triggers?.[k] && !tdef?.triggers?.[k];
          const hasPassiveUpgrade = !isSameCard && (
            hasNewDef('auraArtsPlus') || hasNewDef('auraHpPlus') || hasNewDef('auraDamageDelta')
            || hasNewDef('oppArtsTargetRestrict') || hasNewTrig('onDown') || hasNewTrig('onOpponentDown')
          );
          const hasOnBloomTrigger = !!(p.oshi && engine.registry.get(p.oshi.number)?.triggers?.onBloom)
            || (h.attached || []).some((at) => !!engine.registry.get(at?.number)?.triggers?.onBloom);
          if (!canTriggerBetterCollab && !hasCheerUpgrade && !hasPassiveUpgrade && !hasOnBloomTrigger) {
            score -= 55;
          }
        }
        // ゲームプラン一致ボーナス: 主役ラインのBloom（勝ち筋の完成）を「他の同格Bloomより」優先する。
        // あくまで正の価値があるBloom同士の順位付けであり、利益ゼロ/負のBloomを実行させる加点にはしない。
        if (score > 0) score += planLineBonus(engine, idx, newCard, 10, 6);
        if (score > 0 && newRank === 1 && oldRank === 0 && p.turnCount <= 3
          && profile?.developmentTag && top.tags?.includes(profile.developmentTag)) {
          const hasNextBloom = p.hand.some((c) => c.bloomLevel === '2nd' && engine._nameIs(newCard, c.name));
          if (hasNextBloom && bloomRampsSelf) score += 20;
          if (!hasNextBloom && /手札に加える/.test(bloomKwText)) score += 20;
        }
        if (h.damage > 0 && hpGain > 0) score += 10;
        if (underLethal && h === myCenter) {
          const newRemain = (newCard.hp || 0) - h.damage;
          if (newRemain > oppThreat) score += 80;
        }
        // Buzzホロメンの終盤低ライフ＆相手公開打点連動リスク制御（リスク解消進化の加点含む）
        score += buzzDelta;
        break;
      }
      case 'place': {
        score = scorePlaceDebut(engine, idx, p.hand[opt.handIndex]);
        break;
      }
      case 'collab': {
        const h = p.back[opt.backIndex];
        if (!h) break;
        const top = h.stack[0];
        const s = engine.state;
        const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
          ? engine._isFirstTurnGoingFirst(idx)
          : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
        const canAttackThisTurn = !isFirstTurnGoingFirst;
        const curCollab = collabValueOf(engine, p, top, h);

        // --- リターン ---
        let ret = curCollab; // ① 有効な collabEffect (canUse=falseなら0)

        // ①-b コラボによるSP推しスキルコスト軽減（例: 幸運兎 -3→-1）
        if (!p.usedSpOshiSkillThisGame) {
          const colText = (top.keywords || []).filter((k) => /コラボ/.test(k.subtype || '')).map((k) => k.text || '').join(' ');
          const spRedM = colText.match(/SP推しスキル[^。]*?\[ホロパワー[：:]\s*[-−]([0-9０-９]+)\]\s*を\s*\[ホロパワー[：:]\s*[-−]([0-9０-９]+)\]/);
          if (spRedM) {
            const baseC = toIntJa(spRedM[1]);
            const redC = toIntJa(spRedM[2]);
            if (redC < baseC && p.holoPower.length >= redC) {
              ret += (p.holoPower.length < baseC ? 26 : 16) + (baseC - redC) * 8;
            }
          }
        }

        // ①-c コラボ不在でセンターが攻撃ロック（attached.canUseArts）されている時の解除価値 ＆ 攻撃誘導（Taunt）判定
        let unlocksCenterArts = false;
        let redirectsToCenter = false;
        let unlockedCenterDmg = 0;
        if (!p.collab) {
          const centerArtsLockedNow = !!(myCenter && !myCenter.rested && canAttackThisTurn
            && (myCenter.attachments || []).some((att) => engine.registry.get(att.number)?.attached?.canUseArts)
            && (myCenter.stack[0].arts || []).some((a) => canPayCheersPerf(engine, myCenter.cheers, a.cost, myCenter, idx))
            && !(myCenter.stack[0].arts || []).some((a) => {
              if (!canPayCheersPerf(engine, myCenter.cheers, a.cost, myCenter, idx)) return false;
              return (myCenter.attachments || []).every((att) => {
                const fn = engine.registry.get(att.number)?.attached?.canUseArts;
                return !fn || fn(myCenter, a, engine, idx);
              });
            }));
          const savedCollab = p.collab;
          const savedBackSlot = p.back[opt.backIndex];
          try {
            p.collab = h;
            p.back[opt.backIndex] = null;
            if (centerArtsLockedNow) {
              for (const a of (myCenter.stack[0].arts || [])) {
                if (!canPayCheersPerf(engine, myCenter.cheers, a.cost, myCenter, idx)) continue;
                const ok = (myCenter.attachments || []).every((att) => {
                  const fn = engine.registry.get(att.number)?.attached?.canUseArts;
                  return !fn || fn(myCenter, a, engine, idx);
                });
                if (ok) {
                  unlockedCenterDmg = Math.max(unlockedCenterDmg, engine._artEffectiveDamage(myCenter, a, idx, opp?.center?.stack?.[0]?.color, opp?.center));
                }
              }
              if (unlockedCenterDmg > 0) unlocksCenterArts = true;
            }
            const allowZones = engine.effects?.oppArtsTargetZones?.(p, idx);
            if (allowZones && allowZones.includes('center') && !allowZones.includes('collab') && myCenter) {
              redirectsToCenter = true;
            }
          } finally {
            p.collab = savedCollab;
            p.back[opt.backIndex] = savedBackSlot;
          }
        }
        if (unlocksCenterArts) {
          ret += 45 + Math.min(45, unlockedCenterDmg * 0.25);
          if (opp?.center) {
            const oppCRem = Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage);
            if (unlockedCenterDmg >= oppCRem) ret += 25;
          }
        }
        if (redirectsToCenter && myCenterRemain >= 220) {
          ret += Math.min(40, 12 + (myCenterRemain - 180) * 0.12);
        }

        // ② 今ターン実際にアーツで攻撃でき、KO獲得／有効打点に貢献する
        const rawCollabAtk = bestPayableEffDmg(engine, h, idx);
        const collabAtk = canAttackThisTurn ? rawCollabAtk : 0;
        if (collabAtk > 0) {
          ret += 14 + Math.min(40, collabAtk * 0.18);
          if (opp.center) {
            const oppCRem = Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage);
            const cLife = expectedLifeLossOf(opp.center, engine, oppIdx);
            const centerAtk = (myCenter && !myCenter.rested) ? bestPayableEffDmg(engine, myCenter, idx) : 0;
            if (collabAtk >= oppCRem || (centerAtk < oppCRem && centerAtk + collabAtk >= oppCRem)) {
              ret += 18 + Math.max(0, cLife - 1) * 15;
            }
          }
          if (opp.collab) {
            const oppLRem = Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage);
            if (collabAtk >= oppLRem) {
              ret += 14 + Math.max(0, expectedLifeLossOf(opp.collab, engine, oppIdx) - 1) * 15;
            }
          }
        } else if (rawCollabAtk > 0) {
          // 攻撃不可ターンでも候補間の相対順序（高火力＞低火力）は保つ極小タイブレーク（無意味コラボ自体は負のまま）
          ret += Math.min(2, rawCollabAtk * 0.02);
        }

        // ③ 推しステージスキル／センター・他カードのコラボ存在条件を満たす（FUWAMOCO/ござる/ルイ等）
        const oshiStageText = p.oshi?.oshiStageText || '';
        if (/コラボ/.test(oshiStageText)) ret += 18;
        if (canAttackThisTurn) {
          const checkCollabSynergy = (hol) => {
            if (!hol) return false;
            const cTop = hol.stack[0];
            if ((cTop.arts || []).some((a) => /コラボ/.test(a.text || ''))) return true;
            if ((cTop.keywords || []).some((kw) => /コラボ/.test(kw.text || '') && !/コラボ/.test(kw.subtype || ''))) return true;
            return false;
          };
          if (checkCollabSynergy(myCenter) || checkCollabSynergy(h)) ret += 15;
        }

        // ④ 未消費の推しスキル／SP推しスキルの必要ホロパワーに向けたホロパワー+1価値
        const spSkill = (p.oshi?.oshiSkills || []).find((sk) => sk.sp);
        const normalSkillIdx = (p.oshi?.oshiSkills || []).findIndex((sk) => !sk.sp);
        const normalSkill = normalSkillIdx >= 0 ? p.oshi.oshiSkills[normalSkillIdx] : null;
        const spCostNum = spSkill && !p.usedSpOshiSkillThisGame
          ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
          : 0;
        let hpGainVal = 0;
        if (spCostNum > 0 && p.holoPower.length < spCostNum) {
          const rem = spCostNum - p.holoPower.length;
          hpGainVal = isFirstTurnGoingFirst ? 4 : (rem === 1 ? 12 : rem === 2 ? 9 : 6);
        } else if (normalSkill && !isFirstTurnGoingFirst) {
          const oshiCostNum = normalSkill.cost === 'X' ? 2 : Math.max(1, engine._effectiveOshiCost(normalSkill, idx));
          const skipped = isOshiSkillSkipped(engine, idx, normalSkillIdx);
          const noSpEngine = !spSkill;
          if (oshiCostNum > 0 && p.holoPower.length < oshiCostNum) {
            hpGainVal = (!skipped || noSpEngine) ? 11 : 6;
          } else if (noSpEngine && p.holoPower.length < oshiCostNum * 2) {
            hpGainVal = !skipped ? 7 : 5;
          } else {
            hpGainVal = !skipped ? 4 : 3;
          }
        }
        ret += hpGainVal;

        // --- コスト（リスク）---
        // 相手次ターンの予測火力（公開情報・BeliefStateに基づく現実的特攻見積り込み）でワンパンされるリスク
        // × expectedLifeLoss（Buzzなら2ライフ喪失重罰！）＋ 次ターンお休みテンポ損
        const collabRemain = Math.max(0, engine.effectiveHp(h) - h.damage);
        const beliefSummary = buildBeliefThreatSummary(engine, oppIdx);
        const threatOpts = beliefSummary ? { beliefSummary } : {};
        const oppBasicExtra = Math.max(1, opponentExtraCheerProjection(engine, oppIdx, threatOpts));
        const oppBasicThreat = incomingDamageToCenter(engine, opp, oppIdx, h,
          { extraCheers: oppBasicExtra, includeBackAttackers: true });
        // 既に到達可能なアーツで特攻一致が加算されていなければ、公開情報・BeliefStateで特攻リスクを見積もる
        const oppStages = [opp.center, opp.collab, ...(opp.back || [])].filter((x) => x && !x.rested);
        const hasReachableTokkouMatch = oppStages.some((x) => [...(x.stack[0].arts || []), ...engine._higherFormArts(x.stack[0])]
          .some((a) => (canPayCheersPerf(engine, x.cheers, a.cost, x, oppIdx) || unmetCostFor(engine, x.cheers, a.cost, x, oppIdx) <= oppBasicExtra)
            && (a.tokkou || []).some((tk) => tk.color === top.color)));
        const tokkouAddon = hasReachableTokkouMatch
          ? 0
          : estimateTokkouThreatAddon(engine, opp, oppIdx, top.color, threatOpts);
        const threatWithTokkou = oppBasicThreat > 0 ? oppBasicThreat + tokkouAddon : 0;
        let oneShotRisk = 0;
        if (redirectsToCenter) {
          // 相手アーツがセンターに誘導されるため、コラボ自身のアーツ被弾ワンパンリスクは0
          oneShotRisk = 0;
        } else if (collabRemain > 0) {
          if (threatWithTokkou >= collabRemain) {
            oneShotRisk = oppBasicThreat >= collabRemain
              ? 1.0
              : (hasReachableTokkouMatch || tokkouAddon >= 35 ? 0.72 : 0.40);
          } else if (threatWithTokkou >= collabRemain * 0.7) {
            oneShotRisk = 0.25;
          }
          // 重要ガード: HP70級(<=80)の低HPホロメンは相手の基本打点/特殊ダメで即死しやすいため常に高警戒
          if (collabRemain <= 80 && (oppBasicThreat >= 30 || (!canAttackThisTurn && opp.center))) {
            oneShotRisk = Math.max(oneShotRisk, 0.72);
          }
        }
        const lifeLoss = expectedLifeLossOf(h, engine, idx);
        const restTempoCost = (top.bloomLevel === '2nd' ? 11 : top.bloomLevel === '1st' ? 9 : 8);
        let risk = oneShotRisk * 32 * Math.max(1, lifeLoss) + restTempoCost;

        // 重要ガード: 窓外コラボ効果持ち（hBP07-050等）を効果不発かつ低打点で晒す悪手を確実に <= -15 に抑える
        // ただしセンター攻撃ロック解除・攻撃誘導（Taunt）を持つ場合は除外
        const cdef = engine.registry.get(top.number);
        if (cdef?.collabEffect && curCollab <= 0 && !unlocksCenterArts && !redirectsToCenter) {
          const collabCanUse = !cdef.collabEffect.canUse
            || cdef.collabEffect.canUse(engine._effectContext(idx, { sourceCard: top, sourceHolomem: h }));
          if (!canAttackThisTurn || (!collabCanUse && maxArtDmg(top) <= 20)) {
            risk += 14;
          }
        }

        score = ret - risk;

        // センターまで危険な時に、追加のコラボが相手の2面ダウンの窓を開くか。
        if (underLethal && oneShotRisk >= 0.72 && profile?.developmentTag) {
          const reply = evaluateIncomingThreat(engine, opp, oppIdx, { ...p, collab: h, back: p.back.filter((b) => b !== h) },
            { extraCheers: oppBasicExtra, includeBackAttackers: true, includeHigherForms: false });
          const currentLoss = expectedLifeLossOf(myCenter, engine, idx);
          const secondLoss = reply.maxLifeLoss > Math.max(currentLoss, lifeLoss);
          if (secondLoss && !canLethalThisTurnWithCard(engine, idx, p, opp, h, top, 'collab')) {
            const centerLifeRisk = engine.registry.get(opp.oshi?.number)?.ai?.emptyCheerDeckCenterLifeRisk;
            const extraLife = opp.cheerDeck.length === 0 ? (centerLifeRisk || 0) : 0;
            if (reply.maxLifeLoss + extraLife >= p.life.length) score -= 40;
          }
        }

        // Buzzホロメンの終盤低ライフ＆相手公開打点連動リスク制御（バックBuzzの不要なコラボ晒しを抑制）
        score += buzzRiskDelta(engine, idx, p, opp, h, top, 'collab', { oldLossOverride: 1 });

        // セルフバウンス札が手札／推しスキルにあり、このバックが最後の「0エール無装着Debut」なら不要コラボを控えて温存
        if (score < 35 && isCheapBounceFodder(engine, h)) {
          const bounceTexts = [];
          for (const hc of (p.hand || [])) {
            if (hc?.kind === 'support' && SELF_BOUNCE_RE.test(hc.supportText || '') && canPlaySupportCard(engine, idx, hc)) {
              bounceTexts.push(hc.supportText);
            }
          }
          for (let si = 0; si < (p.oshi?.oshiSkills || []).length; si++) {
            const sk = p.oshi.oshiSkills[si];
            if (!sk || sk.sp || !SELF_BOUNCE_RE.test(sk.text || '')) continue;
            if (isOshiSkillSkipped(engine, idx, si)) continue;
            const needHp = sk.cost === 'X' ? 1 : engine._effectiveOshiCost(sk, idx);
            if (p.usedOshiSkillThisTurn < engine._oshiSkillCap(idx) && p.holoPower.length >= needHp) {
              bounceTexts.push(sk.text);
            }
          }
          const protectsLastFodder = bounceTexts.some((bt) => {
            const spec = parseSelfBounceSpec(bt);
            if (!spec || !isCheapBounceFodder(engine, h, spec)) return false;
            const cheapCount = (p.back || []).filter((b) => isCheapBounceFodder(engine, b, spec)).length;
            return cheapCount <= 1;
          });
          if (protectsLastFodder) score -= 30;
        }

        // コラボ↔Bloomの順序判断: 今ターンこのバックをBloomでき、Bloom後のコラボ効果の方が価値が高いなら後回し
        if (p.turnCount > 1 && score > 6) {
          const bloomCard = p.hand.find((c) => c.kind === 'holomen' && engine._canBloom(h, c));
          if (bloomCard && collabValueOf(engine, p, bloomCard, h) > curCollab + 3) {
            score = 6;
          }
        }
        break;
      }
      case 'support': {
        const card = p.hand[opt.handIndex];
        const def = engine.registry.get(card.number);
        if (!def?.support) break; // 効果未実装は温存
        // プレイ順序を supportValue() 経由に統一し、prof.supportHints・playValueスケール正規化・リフレッシュ抑制・空撃ち/ホロパワーガードを一貫適用
        const sv = supportValue(engine, p, card);
        const profHint = gamePlanOf(engine, idx).profile?.supportHints?.[card.number];
        const explicitHighPv = profHint == null && def.ai?.playValue != null && (() => {
          const rawPv = resolveHint(def.ai.playValue, { engine, idx, player: p, card, opp });
          return rawPv != null && rawPv > 10;
        })();
        if (isRefreshSupport(card)) {
          score = sv;
        } else if (sv < 0 || explicitHighPv) {
          score = sv;
        } else if (isDevelopSupport(engine, card) && p.deck.length > 0 && engine._stageCount(p) < 6) {
          score = engine._stageCount(p) < 5 ? 92 : 78;
        } else if (isNonLimitedLookSearchSupport(engine, card) && p.deck.length > 0) {
          score = sv <= 6 ? sv : 82;
        } else if (isFreePlaySupport(engine, card) && p.deck.length > 0) {
          score = Math.max(70, sv);
        } else {
          score = sv;
        }
        // アーツ手札破棄弾薬（パソコン等）温存ガード: プレイすると今ターンKOを逃す場合は明確に負値にして温存
        const ammoInfo = evaluateHandDiscardAmmo(engine, idx, card);
        if (ammoInfo.isAmmo) {
          if (ammoInfo.breaksKO && (!isDevelopSupport(engine, card) || engine._stageCount(p) >= 2)) {
            score = -25;
          } else if (engine._stageCount(p) >= 3 && opp?.center) {
            score = Math.min(score, sv);
          }
        }
        break;
      }
      case 'supportAttach': {
        const card = p.hand[opt.handIndex];
        const h = engine._holomemAt(p, opt.pos);
        if (!h || !card) break;
        score = scoreSupportAttach(engine, idx, p, opp, oppIdx, card, h, opt.pos);
        break;
      }
      case 'baton': {
        if (!p.center) break;
        const center = p.center;
        const centerRemain = engine.effectiveHp(center) - center.damage;
        const back = p.back[opt.backIndex];
        if (!back) break;
        const backRemain = engine.effectiveHp(back) - back.damage;
        const effCost = engine._effectiveBatonCost(center, center.stack[0].batonTouch || [], idx);
        const { paid, remaining } = pickCheersForBatonCost(engine, center, effCost, idx);
        const s = engine.state;
        const canAttackThisTurn = !((engine._isFirstTurnGoingFirst
          ? engine._isFirstTurnGoingFirst(idx)
          : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep);

        // バトン前後の実効2面打点・KO到達を副作用ゼロで比較（batonTouched / center限定 / onBaton誘発を反映）
        const evalFrontState = () => {
          const cAtk = (p.center && !p.center.rested) ? bestEffDmgVsOpp(engine, p.center, idx, opp) : { dmg: 0, koCenter: false, koCollab: false };
          let lAtk = (p.collab && !p.collab.rested) ? bestEffDmgVsOpp(engine, p.collab, idx, opp) : { dmg: 0, koCenter: false, koCollab: false };
          if (!p.collab && !p.usedCollabThisTurn) {
            let bestB = { dmg: 0, koCenter: false, koCollab: false };
            for (const b of (p.back || [])) {
              if (!b || b.rested || b.faceDown) continue;
              const r = bestEffDmgVsOpp(engine, b, idx, opp);
              if (r.dmg > bestB.dmg) bestB = r;
            }
            lAtk = bestB;
          }
          const oppCRem = opp?.center ? Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage) : 0;
          const oppLRem = opp?.collab ? Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage) : 0;
          const totalDmg = cAtk.dmg + lAtk.dmg;
          const canKOCenter = oppCRem > 0 && (cAtk.koCenter || lAtk.koCenter || totalDmg >= oppCRem);
          const canKOCollab = oppLRem > 0 && (cAtk.koCollab || lAtk.koCollab);
          const koCount = (canKOCenter ? 1 : 0) + (canKOCollab && (!canKOCenter || (cAtk.koCenter && lAtk.koCollab) || (lAtk.koCenter && cAtk.koCollab)) ? 1 : 0);
          return { centerDmg: cAtk.dmg, collabDmg: lAtk.dmg, totalDmg, canKOCenter, canKOCollab, koCount };
        };

        const before = canAttackThisTurn ? evalFrontState() : { centerDmg: 0, collabDmg: 0, totalDmg: 0, canKOCenter: false, canKOCollab: false, koCount: 0 };
        let after = before;
        if (canAttackThisTurn) {
          const savedUsed = p.usedBatonTouchThisTurn;
          const savedCenter = p.center;
          const savedBack = p.back[opt.backIndex];
          const savedCheers = center.cheers;
          try {
            p.usedBatonTouchThisTurn = true;
            center.cheers = remaining;
            p.center = back;
            p.back[opt.backIndex] = center;
            after = evalFrontState();
          } finally {
            p.usedBatonTouchThisTurn = savedUsed;
            center.cheers = savedCheers;
            p.center = savedCenter;
            p.back[opt.backIndex] = savedBack;
          }
        }

        const atkGain = after.totalDmg - before.totalDmg;
        const centerUpgrade = after.centerDmg - before.centerDmg;
        const unlocksNewKO = after.koCount > before.koCount || (after.canKOCenter && !before.canKOCenter);

        // バトン時誘発（推しステージスキル / 移動元 onBatonMove）の汎用価値
        const trigBonus = batonTriggerValue(engine, idx, p, center, back);

        // 役割分担: 既に強い主砲(2nd等)がセンターにいて、コラボ限定効果/アーツが本職のバックと入れ替える逆行を抑止
        const backHasCollabRole = (back.stack[0].arts || []).some((a) => /コラボポジション限定/.test(a.text || ''))
          || (engine.registry.get(back.stack[0].number)?.collabEffect && collabValueOf(engine, p, back.stack[0], back) > 0);
        const centerIsMainAttacker = center.stack[0].bloomLevel === '2nd' && before.centerDmg >= 60 && !underLethal;
        const roleMismatchPenalty = (centerIsMainAttacker && backHasCollabRole && !unlocksNewKO) ? 25 : 0;

        // 実効バトンコストに基づくエール損失ペナルティ（0コスト化時は0）
        const cap = effectiveCheerCapFor(engine, center, idx, null, { includeHand: true });
        const surplusCount = Math.max(0, (center.cheers || []).length - cap);
        const lostUseful = Math.max(0, paid.length - surplusCount);
        const cheerCost = effCost.length === 0 ? 0 : (lostUseful * 10 + Math.min(paid.length, surplusCount) * 2);

        // 正当な理由による便益
        let benefit = 0;
        if (underLethal && backRemain > centerRemain) {
          const backThreat = incomingDamageToCenter(engine, opp, oppIdx, back,
            { extraCheers: oppExtra, includeBackAttackers: true, includeHigherForms: false });
          if (backRemain > backThreat) {
            const cLoss = expectedLifeLossOf(center, engine, idx);
            const myLife = p.life?.length ?? 99;
            // 敗北回避/Buzz(2ライフ)退避は強く評価、通常1ライフ退避はバトンエール消費に見合う範囲に抑制
            const retreatVal = myLife <= cLoss ? 110 : (cLoss >= 2 ? 75 : 45);
            benefit = Math.max(benefit, retreatVal);
          }
        }
        // 大技投資中のセンター保護（0コスト攻めバトンで明確に打点/KOが伸びる場合は許可）
        const cArts = center.stack[0].arts || [];
        const centerInvesting = (center.cheers || []).length >= 2 && cArts.some((a) => {
          const need = (a.cost || []).length;
          if (need === 0) return false;
          const unmet = unmetCostFor(engine, center.cheers, a.cost, center, idx);
          return unmet > 0 && (need - unmet) / need >= 0.5 && (a.dmg || 0) >= after.centerDmg;
        });
        const allowOffense = !back.rested && (!centerInvesting || (effCost.length === 0 && (atkGain >= 20 || unlocksNewKO)));
        if (canAttackThisTurn && allowOffense) {
          if (atkGain > 0) benefit += Math.min(55, atkGain * 0.45);
          if (centerUpgrade > 0) benefit += Math.min(20, centerUpgrade * 0.15);
          else if (centerUpgrade < 0 && !underLethal) benefit -= Math.min(20, Math.abs(centerUpgrade) * 0.25);
          if (unlocksNewKO) {
            const koTarget = after.canKOCenter && !before.canKOCenter ? opp?.center : opp?.collab;
            benefit += 28 + (koTarget ? Math.max(0, expectedLifeLossOf(koTarget, engine, oppIdx) - 1) * 15 : 0);
          }
        }
        if (trigBonus !== 0 && (effCost.length === 0 || atkGain >= 0 || unlocksNewKO || benefit > 0)) {
          benefit += trigBonus;
        }
        benefit -= roleMismatchPenalty;

        score = benefit - cheerCost - (benefit > 0 ? 0 : 10);
        // Buzz終盤低ライフリスク: バックBuzzの危険なセンター前進を抑止しつつ、危険なセンターBuzzからの退避を加点
        score += buzzRiskDelta(engine, idx, p, opp, back, back.stack[0], 'center', { oldLossOverride: 1 });
        const centerLoss = expectedLifeLossOf(center, engine, idx);
        const backLoss = expectedLifeLossOf(back, engine, idx);
        if (centerLoss >= 2 && (p.life?.length ?? 99) <= centerLoss) {
          const cReach = estimateOppReachDamage(engine, opp, oppIdx, center.stack[0], { extraCheers: 1, includeBackAttackers: true });
          const cDanger = Math.max(cReach.maxSingle, cReach.maxTurnTotal) >= centerRemain;
          if (cDanger) {
            const bReach = estimateOppReachDamage(engine, opp, oppIdx, back.stack[0], { extraCheers: 1, includeBackAttackers: true });
            const bSurvives = Math.max(bReach.maxSingle, bReach.maxTurnTotal) < backRemain;
            if (backLoss < centerLoss || bSurvives) score += 80;
          }
        }
        break;
      }
      case 'oshiSkill': {
        const skill = p.oshi.oshiSkills?.[opt.skillIndex];
        const odef = engine.registry.get(p.oshi.number);
        const skillDef = skill?.sp ? odef?.spOshiSkill : odef?.oshiSkill;
        const skipFn = skillDef?.aiSkip || skillDef?.ai?.aiSkip || odef?.ai?.aiSkip;
        if (skipFn && (typeof skipFn === 'function' ? skipFn(engine, idx, skill) : !!skipFn)) break;
        // カード定義 ai.playValue / ai.value（数値または関数）優先。無ければ可変[-X]解析または既定採点。
        const sv = resolveHint(skillDef?.ai?.playValue ?? skillDef?.ai?.value, { engine, idx, player: p, opp, card: p.oshi });
        if (skill?.cost === 'X' && sv == null) {
          const plan = analyzeVariableCostOshiSkill(engine, idx, p, opp, skill, skillDef);
          score = plan.activateScore;
        } else if (sv != null) {
          if (skill?.cost === 'X') {
            const plan = analyzeVariableCostOshiSkill(engine, idx, p, opp, skill, skillDef);
            score = plan.isBuffSkill && !plan.hasAttacker ? -18 : sv;
          } else {
            score = sv;
          }
        } else if (skill?.sp) {
          score = estimateSpOshiSkillValue(engine, idx, p, opp, skill, skillDef);
        } else {
          const estVal = estimateNormalOshiSkillValue(engine, idx, p, opp, skill, skillDef);
          // 汎用SP温存ガード: 未消費SPがあり、この通常スキル消費で holoPower < spCost になるなら抑制（ただし未ヒントSPよりは上）
          const spSkill = (p.oshi.oshiSkills || []).find((sk) => sk.sp);
          const spCostNum = spSkill && !p.usedSpOshiSkillThisGame
            ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
            : 0;
          const effCost = skill?.cost === 'X' ? 1 : engine._effectiveOshiCost(skill, idx);
          if (spCostNum > 0 && p.holoPower.length - effCost < spCostNum && p.hand.length >= 2) {
            score = Math.max(4, estVal - effCost * 4);
          } else {
            score = estVal;
          }
        }
        if (SELF_BOUNCE_RE.test(skill?.text || '')) {
          score += selfBounceSynergyDelta(engine, idx, p, opp, skill.text || '');
        }
        // 純粋エールデッキ加速型 SP 推しスキルの発火タイミング汎用最適化（早撃ち抑制・閾値/枯渇時積極発火）
        if (skill?.sp && isCheerDeckRampSp(skill) && score >= 0) {
          const timing = analyzeCheerDeckRampSpTiming(engine, p, idx, skill, { includeHand: true });
          if (timing.shouldHold) {
            score = -15;
          } else if (timing.immediatePayoff || timing.emptiesCheerDeck || timing.enablesZeroCheerSupport) {
            score = Math.max(score, 48 + (timing.immediateKO ? 30 : 0) + (timing.enablesZeroCheerSupport ? 35 : 0) + (timing.immediateThrUnlock ? 16 : 0));
          } else if (timing.richHp && timing.has2ndOnStage) {
            score = Math.max(score, 32);
          } else if (timing.isEarlyNo2nd || timing.depletesAllHp) {
            score = Math.min(score, 18);
          }
        }
        break;
      }
      default:
        break;
    }
    out[opt.id] = score;
  }

  // 条件付きコラボ先撃ち順序（完全汎用・カード番号決め打ち無し）:
  // 今すぐなら有効(canUse && collabValue>0)なコラボ候補があり、この装備を仮に付けた状態だと
  // そのコラボ効果が不発/価値0に落ちる場合、コラボが実際に取れる局面では装備手貼りを後回しにする。
  if (!p.usedCollabThisTurn && !p.collab) {
    const collabOpts = pending.options.filter((o) => o.kind === 'collab' && (out[o.id] ?? -Infinity) > 0);
    if (collabOpts.length > 0) {
      for (const opt of pending.options) {
        if (opt.kind !== 'supportAttach') continue;
        const card = p.hand[opt.handIndex];
        const h = engine._holomemAt(p, opt.pos);
        if (!card || !h) continue;
        let disablesCollab = false;
        let bestDisabledCollabScore = -Infinity;
        for (const co of collabOpts) {
          const b = p.back[co.backIndex];
          if (!b) continue;
          const bTop = b.stack[0];
          const bDef = engine.registry.get(bTop.number);
          if (!bDef?.collabEffect) continue;
          const bCtx = engine._effectContext(idx, { sourceCard: bTop, sourceHolomem: b });
          const beforeCan = !bDef.collabEffect.canUse || bDef.collabEffect.canUse(bCtx);
          const beforeVal = collabValueOf(engine, p, bTop, b);
          if (!beforeCan || beforeVal <= 0) continue;
          let afterCan = true;
          let afterVal = beforeVal;
          h.attachments = h.attachments || [];
          h.attachments.push(card);
          try {
            const aCtx = engine._effectContext(idx, { sourceCard: bTop, sourceHolomem: b });
            afterCan = !bDef.collabEffect.canUse || bDef.collabEffect.canUse(aCtx);
            afterVal = collabValueOf(engine, p, bTop, b);
          } finally {
            h.attachments.pop();
          }
          if (!afterCan || afterVal <= 0) {
            disablesCollab = true;
            bestDisabledCollabScore = Math.max(bestDisabledCollabScore, out[co.id] ?? 0);
          }
        }
        if (disablesCollab) {
          out[opt.id] = Math.min((out[opt.id] ?? 0) - 28, bestDisabledCollabScore - 15, -8);
        }
      }
    }
  }

  // 手札上限条件付きサポートの先撃ち保護（完全汎用・カード番号決め打ち無し）:
  // 手札純増ドローサポート D（netHandDelta > 0）を先に使うと、p.hand が増えて
  // 別サポート S の canPlaySupportCard(supportDef.canUse) が false に転落する場合、
  // S 自体の基本価値が正（空撃ちでない: > 6）なら S を D より先に撃つよう順序補正する。
  const lockouts = findHandLimitLockoutPairs(engine, idx, pending.options, out);
  if (lockouts.size > 0) {
    for (const [dId, threatened] of lockouts.entries()) {
      out[dId] = (out[dId] ?? 0) - 30;
      for (const sId of threatened) {
        out[sId] = Math.min(78, Math.max(out[sId] ?? 0, out[dId] + 12));
      }
    }
  }

  // エールデッキ0枚条件付きサポートの同一ターン内アクション順序・発動優先（完全汎用）
  const cdEmptySupOpts = pending.options.filter((o) => {
    if (o.kind !== 'support') return false;
    const sc = p.hand[o.handIndex];
    return sc && hasCheerDeckEmptyBonus(sc) && (out[o.id] ?? -Infinity) > -5;
  });
  if (cdEmptySupOpts.length > 0) {
    const cdLen = p.cheerDeck?.length || 0;
    if (cdLen === 0) {
      for (const so of cdEmptySupOpts) {
        const sc = p.hand[so.handIndex];
        const lifeCut = /相手のライフ-1/.test(sc.supportText || '') && !!opp?.center;
        if (lifeCut && profile?.developmentTag) {
          const target = opp.center;
          const remain = engine.effectiveHp(target) - target.damage;
          const fronts = [p.center, p.collab].filter((h) => h && !h.rested);
          const reach = fronts.reduce((sum, h) => sum + Math.max(0, ...(h.stack[0].arts || []).map((art) => {
            const dmg = artTotalPotentialDmg(engine, h, art, h.cheers, idx, target.stack[0], target);
            return dmg > 0 ? optionalArtDownDamage(engine, idx, h, art, dmg, remain) : 0;
          })), 0);
          const handHasDepth = ['1st', '2nd'].every((level) =>
            p.hand.some((c) => c.bloomLevel === level && c.tags?.includes(profile.developmentTag)));
          if (reach < remain && handHasDepth && engine._stageCount(p) >= 3) {
            // そのターンの追加ライフに届くまで、手札最後の1枚を温存。
            if (!p.hand.some((c) => c !== sc && c.number === sc.number)) {
              out[so.id] = -6;
              continue;
            }
          }
        }
        out[so.id] = Math.max(out[so.id] ?? 0, 50) + (lifeCut ? 45 : 22);
      }
    } else {
      const drainMaxOf = (txt) => {
        if (!txt || !/エールデッキ/.test(txt) || !/送る/.test(txt)) return 0;
        const rM = txt.match(/[0-9０-９]+\s*[～〜\-−]\s*([0-9０-９]+)\s*枚/);
        if (rM) return toIntJa(rM[1]);
        const cM = txt.match(/([0-9０-９]+)\s*枚/);
        return cM ? Math.min(3, toIntJa(cM[1])) : 1;
      };
      const drainOpts = [];
      let totalDrain = 0;
      for (const o of pending.options) {
        if (o.kind === 'oshiSkill') {
          const sk = p.oshi?.oshiSkills?.[o.skillIndex];
          if (!sk || isOshiSkillSkipped(engine, idx, o.skillIndex) || (out[o.id] ?? 0) < 0) continue;
          const dm = drainMaxOf(sk.text || '');
          if (dm > 0) { drainOpts.push(o); totalDrain += dm; }
        } else if (o.kind === 'bloom') {
          const bc = p.hand[o.handIndex];
          const h = engine._holomemAt(p, o.pos);
          if (!bc || !h || (out[o.id] ?? -Infinity) <= -50) continue;
          const bDef = engine.registry?.get?.(bc.number);
          if (!bDef?.bloomEffect) continue;
          if (bDef.bloomEffect.canUse && !bDef.bloomEffect.canUse(engine._effectContext(idx, { sourceCard: bc, sourceHolomem: h }))) continue;
          const bt = (bc.keywords || []).filter((k) => /ブルーム/.test(k.subtype || '')).map((k) => k.text || '').join(' ');
          const dm = drainMaxOf(bt);
          if (dm > 0) { drainOpts.push(o); totalDrain += dm; }
        } else if (o.kind === 'collab') {
          const bh = p.back[o.backIndex];
          if (!bh || (out[o.id] ?? -Infinity) <= -20) continue;
          const cTop = bh.stack?.[0];
          const cDef = engine.registry?.get?.(cTop?.number);
          if (!cDef?.collabEffect) continue;
          if (cDef.collabEffect.canUse && !cDef.collabEffect.canUse(engine._effectContext(idx, { sourceCard: cTop, sourceHolomem: bh }))) continue;
          const ct = (cTop.keywords || []).filter((k) => /コラボ/.test(k.subtype || '')).map((k) => k.text || '').join(' ');
          const dm = drainMaxOf(ct);
          if (dm > 0) { drainOpts.push(o); totalDrain += dm; }
        }
      }
      if (drainOpts.length > 0 && cdLen <= totalDrain) {
        // 今ターンの SP / Bloom / Collab を先に実行すればエールデッキが0枚になる → サポートを後回しにして加速を最優先
        for (const so of cdEmptySupOpts) {
          out[so.id] = -12;
        }
        for (const dOpt of drainOpts) {
          out[dOpt.id] = Math.max(out[dOpt.id] ?? 0, 55) + 35;
        }
      } else if (cdLen <= 3 && (p.hand?.length || 0) >= 3) {
        const hasOtherLimited = pending.options.some((o) => {
          if (o.kind !== 'support') return false;
          const c = p.hand[o.handIndex];
          return c && c.limited && !hasCheerDeckEmptyBonus(c) && (out[o.id] ?? 0) > 10;
        });
        if (hasOtherLimited) {
          for (const so of cdEmptySupOpts) {
            out[so.id] = Math.min(out[so.id] ?? 0, 5);
          }
        }
      }
    }
  }
}

const DUMMY_HAND_CARD = Object.freeze({
  uid: '__dummy_hand_limit_check__',
  kind: 'cheer',
  color: '白',
  name: 'dummy',
  number: '__DUMMY__',
});

/** 相手センター／コラボに対する最大実効アーツ打点とKO可否 */
function bestEffDmgVsOpp(engine, h, idx, opp) {
  if (!h) return { dmg: 0, koCenter: false, koCollab: false };
  const oppCenter = opp?.center;
  const oppCollab = opp?.collab;
  const oppCRem = oppCenter ? Math.max(0, engine.effectiveHp(oppCenter) - oppCenter.damage) : 0;
  const oppLRem = oppCollab ? Math.max(0, engine.effectiveHp(oppCollab) - oppCollab.damage) : 0;
  let dmg = 0;
  let koCenter = false;
  let koCollab = false;
  for (const a of (h.stack[0].arts || [])) {
    if (!canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) continue;
    const dPlain = engine._artEffectiveDamage(h, a, idx);
    if (dPlain > dmg) dmg = dPlain;
    if (oppCenter && oppCRem > 0) {
      const dc = engine._artEffectiveDamage(h, a, idx, oppCenter.stack[0].color, oppCenter);
      if (dc > dmg) dmg = dc;
      if (dc >= oppCRem) koCenter = true;
    }
    if (oppCollab && oppLRem > 0) {
      const dl = engine._artEffectiveDamage(h, a, idx, oppCollab.stack[0].color, oppCollab);
      if (dl > dmg) dmg = dl;
      if (dl >= oppLRem) koCollab = true;
    }
  }
  return { dmg, koCenter, koCollab };
}

/** 実効バトンコスト支払いに使う最小損害エールの分割（副作用無し） */
function pickCheersForBatonCost(engine, center, effCost, idx) {
  const cheers = [...(center?.cheers || [])];
  if (!effCost || effCost.length === 0 || cheers.length === 0) {
    return { paid: [], remaining: cheers };
  }
  const used = new Array(cheers.length).fill(false);
  const specific = effCost.filter((c) => c !== COLORLESS);
  const anyCount = effCost.length - specific.length;
  const assign = (ci) => {
    if (ci >= specific.length) return true;
    for (let i = 0; i < cheers.length; i++) {
      if (used[i]) continue;
      if (!engine._cheerEffectiveColors(center, cheers[i], idx).has(specific[ci])) continue;
      used[i] = true;
      if (assign(ci + 1)) return true;
      used[i] = false;
    }
    return false;
  };
  assign(0);
  let needAny = anyCount;
  for (let i = 0; i < cheers.length && needAny > 0; i++) {
    if (!used[i]) { used[i] = true; needAny--; }
  }
  const paid = [];
  const remaining = [];
  for (let i = 0; i < cheers.length; i++) {
    if (used[i]) paid.push(cheers[i]);
    else remaining.push(cheers[i]);
  }
  return { paid, remaining };
}

/** バトンタッチ時の汎用誘発価値（推しステージスキル onBatonTouch + 移動元 onBatonMove） */
function batonTriggerValue(engine, idx, p, fromHolomem, toHolomem) {
  let v = 0;
  const oshiStage = engine._oshiStage(idx);
  if (oshiStage?.onBatonTouch) {
    const oText = p.oshi?.oshiStageText || '';
    const nameM = oText.match(/〈([^〉]+)〉がバトンタッチ/);
    const nameOk = !nameM || engine._nameIs(fromHolomem.stack[0], nameM[1]);
    if (nameOk) {
      if (/ホロパワー/.test(oText)) {
        if ((p.deck?.length || 0) > 0) {
          const res = oshiHoloPowerReserve(engine, idx, p);
          const needHp = (res.spCost > 0 && p.holoPower.length < res.spCost)
            || (res.threshold > 0 && p.holoPower.length < res.threshold);
          v += needHp ? 20 : 12;
        }
      } else {
        v += 14;
      }
    }
  }
  const mDef = engine.registry?.get?.(fromHolomem.stack[0].number);
  if (mDef?.triggers?.onBatonMove) {
    const kwText = (fromHolomem.stack[0].keywords || [])
      .filter((k) => /バトンタッチ/.test(k.text || ''))
      .map((k) => k.text || '').join(' ');
    if (/お休みさせる/.test(kwText)) v -= 10;
    else if (/アーツ[+＋]\d+/.test(kwText)) v += 14;
    else v += 10;
  }
  return v;
}

/**
 * 可変コスト [-X] 推しスキルの汎用発動・支払い枚数(payX)最適化。
 * テキスト構造（+perX*X、さらに閾値枚数以上で+thrBonus）を解析し、非公開情報は一切参照しない。
 */
function analyzeVariableCostOshiSkill(engine, idx, p, opp, skill, skillDef, { maxAvailOverride = null } = {}) {
  const text = skill?.text || '';
  const maxAvail = maxAvailOverride != null ? maxAvailOverride : (p?.holoPower?.length || 0);
  const spSkill = (p?.oshi?.oshiSkills || []).find((sk) => sk.sp);
  const spCostNum = !skill?.sp && spSkill && !p?.usedSpOshiSkillThisGame
    ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
    : 0;
  const spendableMax = Math.max(0, maxAvail - spCostNum);

  const perXM = text.match(/アーカイブしたホロパワー1枚につき[^。]*?アーツ[+＋]([0-9０-９]+)/);
  const perX = perXM ? toIntJa(perXM[1]) : 0;
  const thrM = text.match(/([0-9０-９]+)枚以上なら[^。]*?アーツ[+＋]([0-9０-９]+)/);
  const threshold = thrM ? toIntJa(thrM[1]) : 0;
  const thrBonus = thrM ? toIntJa(thrM[2]) : 0;
  const thrAllStage = !!(thrM && /全員/.test(thrM[0]));
  const thrNameM = thrM ? thrM[0].match(/〈([^〉]+)〉/) : null;
  const thrName = thrNameM ? thrNameM[1] : null;
  const targetNameM = text.match(/センター(?:ポジション)?の?〈([^〉]+)〉/);
  const centerTargetName = targetNameM ? targetNameM[1] : null;
  const isBuffSkill = perX > 0;

  if (!isBuffSkill) {
    // 非バフ型 [-X] スキル（例: 全色扱い対象数）
    if (typeof skillDef?.ai?.chooseX === 'function') {
      const cx = Number(skillDef.ai.chooseX({ engine, idx, player: p, opp, maxAvail, spendableMax })) || 1;
      const desiredX = Math.max(1, Math.min(spendableMax || maxAvail, Math.floor(cx)));
      return { isBuffSkill: false, hasAttacker: true, shouldUse: maxAvail >= 1, desiredX, activateScore: 18 };
    }
    if (/すべての色/.test(text)) {
      const oppStage = engine._stageHolomems(opp);
      const uncolored = oppStage.filter((h) => !engine._isTreatedAllColors(h)).length;
      const desiredX = Math.max(1, Math.min(spendableMax || maxAvail, uncolored || 1));
      return { isBuffSkill: false, hasAttacker: true, shouldUse: uncolored > 0 && maxAvail >= 1, desiredX, activateScore: uncolored > 0 ? 45 : -18 };
    }
    return { isBuffSkill: false, hasAttacker: true, shouldUse: spendableMax >= 1, desiredX: spendableMax >= 1 ? 1 : 0, activateScore: spendableMax >= 1 ? 18 : -18 };
  }

  const s = engine.state;
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
  const matchesName = (h, nm) => !nm || (h && engine._nameIs(h.stack[0], nm));
  const centerReady = !isFirstTurnGoingFirst && p.center && !p.center.rested
    && matchesName(p.center, centerTargetName)
    && (p.center.stack[0].arts || []).some((a) => canPayCheersPerf(engine, p.center.cheers, a.cost, p.center, idx));
  const collabReady = !isFirstTurnGoingFirst && thrAllStage && p.collab && !p.collab.rested
    && matchesName(p.collab, thrName)
    && (p.collab.stack[0].arts || []).some((a) => canPayCheersPerf(engine, p.collab.cheers, a.cost, p.collab, idx));
  const hasAttacker = !!(centerReady || collabReady);

  if (!hasAttacker || spendableMax <= 0) {
    return { isBuffSkill: true, hasAttacker, shouldUse: false, desiredX: 0, activateScore: -18 };
  }

  const oppCenter = opp?.center;
  const oppCollab = opp?.collab;
  const oppCRem = oppCenter ? Math.max(0, engine.effectiveHp(oppCenter) - oppCenter.damage) : 0;
  const oppLRem = oppCollab ? Math.max(0, engine.effectiveHp(oppCollab) - oppCollab.damage) : 0;
  const cBase = centerReady ? bestEffDmgVsOpp(engine, p.center, idx, opp) : { dmg: 0 };
  const lBase = collabReady ? bestEffDmgVsOpp(engine, p.collab, idx, opp) : { dmg: 0 };
  const cBaseVsC = centerReady && oppCenter ? Math.max(0, ...(p.center.stack[0].arts || []).filter((a) => canPayCheersPerf(engine, p.center.cheers, a.cost, p.center, idx)).map((a) => engine._artEffectiveDamage(p.center, a, idx, oppCenter.stack[0].color, oppCenter))) : 0;
  const cBaseVsL = centerReady && oppCollab ? Math.max(0, ...(p.center.stack[0].arts || []).filter((a) => canPayCheersPerf(engine, p.center.cheers, a.cost, p.center, idx)).map((a) => engine._artEffectiveDamage(p.center, a, idx, oppCollab.stack[0].color, oppCollab))) : 0;
  const lBaseVsC = collabReady && oppCenter ? Math.max(0, ...(p.collab.stack[0].arts || []).filter((a) => canPayCheersPerf(engine, p.collab.cheers, a.cost, p.collab, idx)).map((a) => engine._artEffectiveDamage(p.collab, a, idx, oppCenter.stack[0].color, oppCenter))) : 0;
  const lBaseVsL = collabReady && oppCollab ? Math.max(0, ...(p.collab.stack[0].arts || []).filter((a) => canPayCheersPerf(engine, p.collab.cheers, a.cost, p.collab, idx)).map((a) => engine._artEffectiveDamage(p.collab, a, idx, oppCollab.stack[0].color, oppCollab))) : 0;
  const cMatchesThr = centerReady && matchesName(p.center, thrName);
  const lMatchesThr = collabReady && matchesName(p.collab, thrName);

  const evalX = (x) => {
    const cAdd = (centerReady ? x * perX : 0) + (threshold > 0 && x >= threshold && cMatchesThr ? thrBonus : 0);
    const lAdd = threshold > 0 && x >= threshold && lMatchesThr ? thrBonus : 0;
    const cC = centerReady ? cBaseVsC + cAdd : 0;
    const cL = centerReady ? cBaseVsL + cAdd : 0;
    const lC = collabReady ? lBaseVsC + lAdd : 0;
    const lL = collabReady ? lBaseVsL + lAdd : 0;
    const singleKoC = oppCRem > 0 && (cC >= oppCRem || lC >= oppCRem);
    const comboKoC = oppCRem > 0 && (cC + lC >= oppCRem);
    const koC = singleKoC || comboKoC;
    const koL = oppLRem > 0 && (cL >= oppLRem || lL >= oppLRem);
    // 2面同時KOが可能か（別々のターゲットを1撃ずつで倒せる）
    const twoKO = oppCRem > 0 && oppLRem > 0 && ((cC >= oppCRem && lL >= oppLRem) || (lC >= oppCRem && cL >= oppLRem));
    const koCount = twoKO ? 2 : ((koC || koL) ? 1 : 0);
    const oppIdx = 1 - idx;
    const lifeSum = twoKO
      ? expectedLifeLossOf(oppCenter, engine, oppIdx) + expectedLifeLossOf(oppCollab, engine, oppIdx)
      : (koC ? expectedLifeLossOf(oppCenter, engine, oppIdx) : (koL ? expectedLifeLossOf(oppCollab, engine, oppIdx) : 0));
    const hitLethal = (opp?.life?.length || 99) > 0 && lifeSum >= opp.life.length;
    return { koCount, koC, koL, lifeSum, hitLethal, cAdd, lAdd, cDmg: cBase.dmg + cAdd, lDmg: lBase.dmg + lAdd };
  };

  const baseEval = evalX(0);
  // 既に x=0 で最終リーサル達成しているなら温存
  if (baseEval.hitLethal) {
    return { isBuffSkill: true, hasAttacker, shouldUse: false, desiredX: 0, activateScore: -18 };
  }

  let bestKo = null;
  let thrEval = null;
  for (let x = 1; x <= spendableMax; x++) {
    const ev = evalX(x);
    if (threshold > 0 && x === threshold) thrEval = ev;
    if (ev.koCount > baseEval.koCount || (ev.lifeSum > baseEval.lifeSum) || (ev.hitLethal && !baseEval.hitLethal)) {
      if (!bestKo
        || ev.hitLethal && !bestKo.ev.hitLethal
        || (ev.hitLethal === bestKo.ev.hitLethal && ev.lifeSum > bestKo.ev.lifeSum)
        || (ev.hitLethal === bestKo.ev.hitLethal && ev.lifeSum === bestKo.ev.lifeSum && ev.koCount > bestKo.ev.koCount)) {
        bestKo = { x, ev };
      }
    }
  }

  // (A) 閾値バースト到達時（ただしごく少ない X<=2 で同一以上のKO・リーサルが得られるなら余剰を温存）
  if (threshold > 0 && spendableMax >= threshold && thrEval) {
    if (bestKo && bestKo.x < threshold && bestKo.x <= 2
      && (bestKo.ev.hitLethal || (bestKo.ev.koCount >= thrEval.koCount && bestKo.ev.lifeSum >= thrEval.lifeSum))) {
      const sc = bestKo.ev.hitLethal ? 130 : 75 + bestKo.ev.lifeSum * 15;
      return { isBuffSkill: true, hasAttacker, shouldUse: true, desiredX: bestKo.x, activateScore: sc };
    }
    const sc = thrEval.hitLethal ? 150 : (100 + thrEval.koCount * 20 + (thrEval.koC ? 10 : 0));
    return { isBuffSkill: true, hasAttacker, shouldUse: true, desiredX: threshold, activateScore: sc };
  }

  // (B) 閾値未満でも最小の X で確定KO / リーサル / Buzz撃破が新たに成立するなら必要最小限の X で発動
  if (bestKo) {
    const sc = bestKo.ev.hitLethal ? 130 : (bestKo.ev.lifeSum >= 2 ? 95 : (bestKo.ev.koC ? 72 : 60));
    return { isBuffSkill: true, hasAttacker, shouldUse: true, desiredX: bestKo.x, activateScore: sc };
  }

  // (C) 端数バフを足してもKO成否が一切変わらない → 温存してホロパワー貯蓄
  return { isBuffSkill: true, hasAttacker, shouldUse: false, desiredX: 0, activateScore: -18 };
}

/** サポートプレイ時の手札純増枚数見積り（プレイ自身の-1を含む。リフレッシュ系は0） */
export function estimateSupportNetHandDelta(card) {
  if (!card || card.kind !== 'support') return 0;
  if (isRefreshSupport(card)) return 0;
  const text = card.supportText || '';
  if (!text) return 0;
  let drawGained = 0;
  for (const m of text.matchAll(/(?:自分の|それぞれの)?デッキを\s*([0-9０-９]+)\s*枚引/g)) {
    drawGained += toIntJa(m[1]);
  }
  let gained = drawGained;
  // サイコロ等の分岐で追加ドロー／サーチが見込まれる場合（例: みっころね24）
  if (drawGained > 0 && /(?:サイコロ|時).*?(?:枚引|手札に加える)/.test(text)) {
    gained += 1;
  }
  const sentences = text.split(/[。\n]/).map((s) => s.trim()).filter(Boolean);
  for (const sen of sentences) {
    if (/枚引/.test(sen) && !/手札に加える/.test(sen)) continue;
    if (/手札に加える/.test(sen)) {
      if (/1枚ずつ/.test(sen) && /と/.test(sen)) gained += 2;
      else {
        const mRange = sen.match(/(?:[0-9０-９]+[～〜\-−])?([0-9０-９]+)\s*枚[^。]*?手札に加える/);
        if (mRange) gained += toIntJa(mRange[1]);
        else if (/1枚/.test(sen)) gained += 1;
      }
    } else if (/アーカイブの[^。]*?手札に戻/.test(sen) && !/この(?:ツール|マスコット|ファン)/.test(sen)) {
      if (/1枚ずつ/.test(sen) && /と/.test(sen)) gained += 2;
      else {
        const mRet = sen.match(/(?:[0-9０-９]+[～〜\-−])?([0-9０-９]+)\s*枚[^。]*?手札に戻/);
        if (mRet) gained += toIntJa(mRet[1]);
      }
    }
  }
  let spent = 0;
  for (const sen of sentences) {
    // 任意戻し→追加ドロー（クマリン等）は戻す1枚も相殺して純増計算
    if (/戻したなら[^。]*?[0-9０-９]+枚引/.test(sen)) {
      spent += 1;
      continue;
    }
    if (/戻せる|アーカイブできる/.test(sen)) continue;
    for (const m of sen.matchAll(/(?<!相手の)手札[^。]*?([0-9０-９]+)\s*枚[^。]*?(?:アーカイブする|デッキの下に戻|デッキに戻)/g)) {
      spent += toIntJa(m[1]);
    }
  }
  return gained - spent - 1;
}

/**
 * 仮に手札純増サポート D を先に使うと canPlaySupportCard が false に落ちるサポート S の対応表を返す。
 * Map<drawOptId, Set<threatenedSupportOptId>>
 */
function findHandLimitLockoutPairs(engine, idx, options, scores = null, { checkDrawScore = true } = {}) {
  const result = new Map();
  const p = engine?.state?.players?.[idx];
  if (!p || !Array.isArray(options) || options.length < 2) return result;
  const supOpts = options.filter((o) => o.kind === 'support' && p.hand?.[o.handIndex]);
  if (supOpts.length < 2) return result;

  for (const dOpt of supOpts) {
    const dCard = p.hand[dOpt.handIndex];
    const delta = estimateSupportNetHandDelta(dCard);
    if (delta <= 0) continue;
    if (checkDrawScore && scores && (scores[dOpt.id] ?? 0) <= 0) continue;
    const candidates = supOpts.filter((sOpt) => {
      if (sOpt === dOpt) return false;
      if (scores && (scores[sOpt.id] ?? 0) <= 6) return false;
      return true;
    });
    if (candidates.length === 0) continue;
    const sCards = candidates.map((sOpt) => ({ sOpt, sCard: p.hand[sOpt.handIndex] }));
    const beforeOk = sCards.map(({ sCard }) => canPlaySupportCard(engine, idx, sCard));
    let pushed = 0;
    try {
      for (let k = 0; k < delta; k++) {
        p.hand.push(DUMMY_HAND_CARD);
        pushed++;
      }
      for (let i = 0; i < sCards.length; i++) {
        if (!beforeOk[i]) continue;
        if (!canPlaySupportCard(engine, idx, sCards[i].sCard)) {
          if (!result.has(dOpt.id)) result.set(dOpt.id, new Set());
          result.get(dOpt.id).add(sCards[i].sOpt.id);
        }
      }
    } finally {
      for (let k = 0; k < pushed; k++) p.hand.pop();
    }
  }
  return result;
}

/** lookahead.js 用: 手札上限条件付きサポートをロックアウトするドローサポート optionId -> 脅威対象ID集合 のマップ */
export function findHandLimitLockoutMap(engine, idx, options) {
  const sc = {};
  try {
    scoreMainActions(engine, idx, { type: 'main', player: idx, options }, sc);
  } catch {
    return new Map();
  }
  return findHandLimitLockoutPairs(engine, idx, options, sc, { checkDrawScore: false });
}

/** lookahead.js 用: 手札上限条件付きサポートをロックアウトするドローサポート optionId の集合 */
export function findHandLimitLockoutIds(engine, idx, options) {
  return new Set(findHandLimitLockoutMap(engine, idx, options).keys());
}

/** 装備テキストの「◆(レベル)?(〈名称〉)?に付いていたら」条件を汎用抽出 */
function parseAttachHostCond(card) {
  const txt = card?.supportText || '';
  if (!txt) return null;
  const m = txt.match(/◆\s*(?:(2nd|1st|Debut)(以上)?の?)?\s*(?:〈([^〉]+)〉)?に付いていた(?:ら|なら)/);
  if (!m) return null;
  const level = m[1] || null;
  const orHigher = !!m[2];
  const name = m[3] || null;
  if (!level && !name) return null;
  return { level, orHigher, name };
}

function hostMeetsAttachCond(engine, holomem, cond) {
  if (!cond || !holomem) return true;
  const top = holomem.stack?.[0];
  if (!top) return false;
  if (cond.name && !engine._nameIs(top, cond.name)) return false;
  if (cond.level) {
    if (cond.orHigher) {
      const rank = { Debut: 0, Spot: 0, '1st': 1, '2nd': 2 };
      const need = rank[cond.level] ?? 0;
      const cur = Math.max(
        rank[top.bloomLevel] ?? 0,
        engine._hasBloomLevel(holomem, '2nd') ? 2 : engine._hasBloomLevel(holomem, '1st') ? 1 : 0,
      );
      if (cur < need) return false;
    } else if (!engine._hasBloomLevel(holomem, cond.level)) {
      return false;
    }
  }
  return true;
}

/** 装備カード（ファン・マスコット・ツール）のホスト生存性・条件適性・進化＆シナジー評価 */
function scoreSupportAttach(engine, idx, p, opp, oppIdx, card, h, pos) {
  const def = engine.registry.get(card.number);
  const top = h.stack[0];
  const lvl = top.bloomLevel;
  const cheers = (h.cheers || []).length;
  const hpPlus = Math.max(0, def?.attached?.hpPlus?.(h, engine) || 0);
  const artsPlus = Math.max(0, def?.attached?.artsPlus?.(h, engine) || 0);
  const hasSpecialPlus = !!def?.attached?.specialDmgPlus;

  let score = 14;
  // 大型 hpPlus (+100〜+300) を段階スケールで適正評価（+50:22 / +100:26 / +300:42）
  if (hpPlus > 0) {
    score += hpPlus <= 50 ? 10 + hpPlus * 0.24 : 22 + Math.min(28, (hpPlus - 50) * 0.08);
  }
  if (artsPlus > 0) score += 10 + Math.min(10, artsPlus * 0.3);
  if (hasSpecialPlus) score += 14;
  if (def?.attached?.damageDelta || def?.attached?.damageImmune) score += 12;
  if (def?.attached?.onHostDown || def?.attached?.cheerArchiveReplace) score += 10;

  // ホスト適性チェック（◆ 進化段階／名称条件を満たさず、今ターン即進化予定もない場合は大幅減点）
  const attachCond = parseAttachHostCond(card);
  const condMetNow = !attachCond || hostMeetsAttachCond(engine, h, attachCond);
  if (attachCond && !condMetNow) {
    const canEvoEligibleNow = (p.hand || []).some((hc) => hc?.kind === 'holomen'
      && engine._canBloom(h, hc)
      && hostMeetsAttachCond(engine, { ...h, stack: [hc, ...(h.stack || [])] }, attachCond));
    if (!canEvoEligibleNow) {
      const hasOtherEligible = engine._stageHolomems(p).some((sh) => sh !== h && hostMeetsAttachCond(engine, sh, attachCond));
      const hasDownLifePenaltyText = /ダウンした時[^。]*ライフ[-−]\d+/.test(card.supportText || '');
      if (hasOtherEligible || (hpPlus === 0 && artsPlus === 0) || hasDownLifePenaltyText) {
        return Math.min(score - 90, -65);
      }
      return Math.min(score - 80, -60);
    }
  }

  // 装着前後の downLifeAdd / downLifeDelta 差分と canUseArts ロック検査
  const beforeLifeLoss = expectedLifeLossOf(h, engine, idx);
  let afterLifeLoss = beforeLifeLoss;
  let locksReadyHost = false;
  h.attachments = h.attachments || [];
  h.attachments.push(card);
  try {
    afterLifeLoss = expectedLifeLossOf(h, engine, idx);
    if (def?.attached?.canUseArts && (pos.zone === 'center' || pos.zone === 'collab') && !h.rested) {
      const hadPlayable = (top.arts || []).some((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx));
      const stillPlayable = (top.arts || []).some((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx) && def.attached.canUseArts(h, a, engine, idx));
      const hasCollabOption = !p.collab && !p.usedCollabThisTurn && (p.back || []).some((b) => b && !b.rested && !b.faceDown);
      if (hadPlayable && !stillPlayable && !hasCollabOption) locksReadyHost = true;
    }
  } finally {
    h.attachments.pop();
  }
  const lifeLossDelta = Math.max(0, afterLifeLoss - beforeLifeLoss);

  // ホスト生存性判定（次ターン確定ダウン圏内の前衛への装備を大幅減点。即リーサル成立時のみ例外）
  const remainHp = Math.max(0, engine.effectiveHp(h) - (h.damage || 0));
  const isFront = pos.zone === 'center' || pos.zone === 'collab';
  const hostOppThreat = isFront
    ? incomingDamageToCenter(engine, opp, oppIdx, h, {
      extraCheers: opponentExtraCheerProjection(engine, oppIdx),
      includeBackAttackers: true,
      includeHigherForms: false,
    })
    : 0;
  const isDoomedFront = isFront && hostOppThreat > 0 && (remainHp + hpPlus <= hostOppThreat);
  const isFragileCollab = pos.zone === 'collab' && (remainHp + hpPlus <= 90 || (hostOppThreat >= 40 && remainHp + hpPlus <= hostOppThreat + 20));

  let unlocksImmediateLethal = false;
  if (isDoomedFront && (artsPlus > 0 || hasSpecialPlus)) {
    const oppFronts = [opp.center, opp.collab].filter(Boolean);
    const dmgCheck = (target) => {
      if (!target) return { atk: 0, sp: 0 };
      const tEntry = { pos: { zone: opp.center === target ? 'center' : 'collab', index: 0 }, holomem: target, top: target.stack[0] };
      const atk = bestPayableEffDmg(engine, h, idx);
      const sp = engine.effects.specialDamageBonus(h, tEntry, idx);
      return { atk, sp };
    };
    const beforeMap = oppFronts.map((t) => ({ t, rem: Math.max(0, engine.effectiveHp(t) - (t.damage || 0)), ...dmgCheck(t) }));
    h.attachments = h.attachments || [];
    h.attachments.push(card);
    try {
      for (const rec of beforeMap) {
        if (rec.rem <= 0) continue;
        const after = dmgCheck(rec.t);
        const beforeTot = rec.atk + (hasSpecialPlus && /特殊ダメージ/.test(JSON.stringify(top.arts || '')) ? rec.sp : 0);
        const afterTot = after.atk + (hasSpecialPlus && /特殊ダメージ/.test(JSON.stringify(top.arts || '')) ? after.sp : 0);
        if (!h.rested && beforeTot < rec.rem && afterTot >= rec.rem) {
          unlocksImmediateLethal = true;
          break;
        }
      }
    } finally {
      h.attachments.pop();
    }
  }

  if (isDoomedFront && !unlocksImmediateLethal) {
    // どうせ次ターン倒されて装備ごとロストするため大幅減点し、投資/シナジー加点で正値に戻さない
    return Math.min(score - 65 - lifeLossDelta * 30, -8);
  } else if (isFragileCollab && !unlocksImmediateLethal) {
    score -= 16;
  } else if (pos.zone === 'back') {
    score += 6;
  } else if (pos.zone === 'center' && (hostOppThreat === 0 || remainHp + hpPlus >= hostOppThreat + 40)) {
    score += 6;
  } else if (pos.zone === 'collab' && !isFragileCollab) {
    score += 2;
  }
  if (locksReadyHost) score -= 28;
  // デメリットライフ喪失増加（低ライフで実際に倒され得る場合は重罰、高HP要塞で耐えられる場合は軽微）
  if (lifeLossDelta > 0) {
    const myLife = p?.life?.length ?? 99;
    if (myLife <= afterLifeLoss && hostOppThreat >= (remainHp + hpPlus) * 0.7) {
      score -= 80;
    } else if (hostOppThreat >= (remainHp + hpPlus) * 0.85) {
      score -= lifeLossDelta * 18;
    } else {
      score -= lifeLossDelta * 3;
    }
  }

  // 成長段階・投資エール・手札進化ライン評価
  if (lvl === '2nd') score += 16;
  else if (lvl === '1st') score += 12;
  else if (lvl === 'Debut' || lvl === 'Spot') score += 2;
  score += Math.min(12, cheers * 4);
  const hasEvoInHand = (p.hand || []).some((c) => c.kind === 'holomen'
    && engine._canBloom(h, c, { ignoreFirstTurn: true, ignorePlacedThisTurn: true, ignoreBloomedThisTurn: true }));
  if (hasEvoInHand) score += 14;

  // 装備参照シナジー評価（カード番号ハードコード無し）
  const textOf = (c) => JSON.stringify(c?.keywords || '') + (c?.arts || []).map((a) => a.text || '').join('');
  const hostText = textOf(top);
  if (card.name && hostText.includes(card.name)) score += 12;
  else if (card.supportType && hostText.includes(card.supportType)) score += 6;
  if (def?.attachRule?.canAttach) score += 8;
  const hDef = engine.registry.get(top.number);
  if (hDef?.ai?.synergyWith?.names?.some((n) => engine._nameIs(card, n))) score += 10;

  return score;
}

/** サイコロ出目固定（diceFixed: 例 幸運兎=6）の汎用期待値評価（空撃ち時は <= -20） */
function estimateDiceFixedValue(engine, idx, p, fixedVal) {
  const s = engine.state;
  const isFirstTurnGoingFirst = (engine._isFirstTurnGoingFirst
    ? engine._isFirstTurnGoingFirst(idx)
    : (s.firstPlayer != null && idx === s.firstPlayer && s.turn === 1)) && !p.forcePerformanceStep;
  if (isFirstTurnGoingFirst) return -20;

  const evalAttacker = (h, weight = 1) => {
    let best = 0;
    const top = h.stack[0];
    const kwText = (top.keywords || []).map((k) => k.text || '').join(' ');
    for (const a of (top.arts || [])) {
      const at = a?.text || '';
      if (!/サイコロ/.test(at)) continue;
      if (!canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) continue;
      const cntM = at.match(/サイコロを\s*([0-9０-９]+)\s*回/);
      const stackCnt = /重なっているホロメン1枚につき、?サイコロを1回/.test(at) ? Math.max(1, (h.stack?.length || 1) - 1) : 0;
      const nDice = cntM ? (toIntJa(cntM[1]) || 1) : (stackCnt || 1);
      const fixedSum = nDice * fixedVal;
      const sumGain = Math.max(0, fixedSum - nDice * 3.5);
      let val = 24;
      const perPipM = at.match(/合計数\s*1につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/);
      if (perPipM) val += sumGain * toIntJa(perPipM[1]) * 0.65;
      const drawUntilM = at.match(/合計数が\s*([0-9０-９]+)\s*以上なら[^。]*?手札が\s*([0-9０-９]+)\s*枚になるまで/);
      if (drawUntilM) {
        const thr = toIntJa(drawUntilM[1]);
        const tgt = toIntJa(drawUntilM[2]);
        if (fixedSum >= thr) {
          const drawGain = Math.min(Math.max(0, tgt - (p.hand?.length || 0)), Math.max(0, (p.deck?.length || 0) - 2));
          val += drawGain * 10;
        }
      } else {
        const drawFixM = at.match(/合計数が\s*([0-9０-９]+)\s*以上なら[^。]*?([0-9０-９]+)\s*枚引/);
        if (drawFixM && fixedSum >= toIntJa(drawFixM[1])) {
          val += Math.min(toIntJa(drawFixM[2]), Math.max(0, (p.deck?.length || 0) - 2)) * 12;
        }
      }
      if (/偶数なら[^。]*?([0-9０-９]+)\s*枚引/.test(kwText) && fixedSum % 2 === 0) {
        val += 22;
      }
      if (val * weight > best) best = val * weight;
    }
    return best;
  };

  let bestScore = 0;
  for (const f of [p.center, p.collab]) {
    if (!f || f.rested || f._artsUsedTurn === s.turn) continue;
    bestScore = Math.max(bestScore, evalAttacker(f, 1.0));
  }
  if (!p.collab && !p.usedCollabThisTurn) {
    for (const b of (p.back || [])) {
      if (!b || b.rested || b.faceDown) continue;
      bestScore = Math.max(bestScore, evalAttacker(b, 0.7));
    }
  }
  if (bestScore <= 0) return -20;
  return Math.max(45, Math.min(75, Math.round(bestScore)));
}

/** 未ヒント通常推しスキルの汎用評価（アーカイブエール全回収・相手エール押し付けドロー等） */
function estimateNormalOshiSkillValue(engine, idx, p, opp, skill, skillDef) {
  const text = skill?.text || '';
  if (!text) return 18;
  // アーカイブのエール全回収（天真爛漫なリス 等）
  if (/アーカイブの[^。]*?エールすべてを[^。]*?センター/.test(text)) {
    if (!p.center) return -10;
    const colMatch = text.match(/\[([白緑赤青紫黄]+)\]/);
    const allowedColors = colMatch ? [...colMatch[1]] : null;
    const archCheers = (p.archive || []).filter((c) => c.kind === 'cheer' && (!allowedColors || allowedColors.includes(c.color))).length;
    if (archCheers <= 0) return -10;
    let sc = 16 + Math.min(55, archCheers * 12);
    const stageTotal = engine._stageHolomems(p).reduce((s, h) => s + effectiveCheerCount(engine, h, idx, h.cheers), 0);
    if (/10枚以上/.test(text) && stageTotal + archCheers >= 10) sc += 25;
    return sc;
  }
  // 相手へエールを送ってドロー（運び屋のお仕事 等）＋ 相手エール枚数閾値・SP狙撃連動
  if (/相手のエールデッキの上から\s*([0-9０-９]+)\s*枚/.test(text) && /1枚につき[^。]*?1枚引/.test(text)) {
    const m = text.match(/相手のエールデッキの上から\s*([0-9０-９]+)\s*枚/);
    const n = Math.min(toIntJa(m[1]), opp?.cheerDeck?.length || 0, Math.max(0, (p.deck?.length || 0) - 1));
    if (n <= 0 || engine._stageHolomems(opp).length === 0) return -10;
    let sc = 18 + n * 12;
    const oppIdx = 1 - idx;
    const oppCheersNow = engine._stageHolomems(opp)
      .reduce((s, h) => s + (engine._cheerCountValue ? engine._cheerCountValue(h, oppIdx) : (h.cheers || []).length), 0);
    const crossedThr = new Set();
    let thrBonus = 0;
    const scanSrcs = [...engine._stageHolomems(p).map((h) => h.stack[0]), ...(p.hand || []).filter((c) => c?.kind === 'holomen')];
    for (const src of scanSrcs) {
      const sTxt = cardTextsForSynergy(src);
      for (const tm of sTxt.matchAll(/相手のステージに?エールが\s*([0-9０-９]+)\s*枚以上/g)) {
        const thr = toIntJa(tm[1]);
        if (thr > 0 && !crossedThr.has(thr) && oppCheersNow < thr && oppCheersNow + n >= thr) {
          crossedThr.add(thr);
          thrBonus += 22;
        }
      }
    }
    sc += Math.min(36, thrBonus);
    if (!p.usedSpOshiSkillThisGame && (p.oshi?.oshiSkills || []).some((sk) => sk.sp && /エール1枚につき[、,\s]*特殊ダメージ/.test(sk.text || ''))) {
      sc += 14;
    }
    return sc;
  }
  return 18;
}

/** 未ヒント SP 推しスキルの汎用評価（テキストから空撃ち防止・ダイス固定・可変倍率特殊ダメ・アーツ強化評価） */
function estimateSpOshiSkillValue(engine, idx, p, opp, skill, skillDef) {
  const text = skill?.text || '';
  if (!text) return 4;
  // ① サイコロ出目固定（幸運兎 等）
  const diceFixM = text.match(/サイコロの目の?数?(?:すべて)?を\s*([0-9０-９]+)\s*として扱う/);
  if (diceFixM) {
    return estimateDiceFixedValue(engine, idx, p, toIntJa(diceFixM[1]));
  }
  const stage = engine._stageHolomems(p);
  const spPlusMatch = text.match(/特殊ダメージ[+＋](\d+)/);
  if (spPlusMatch) {
    const bonus = Number(spPlusMatch[1]) || 0;
    const hasReadySpecial = stage.some((h) => {
      if (h.rested) return false;
      const t = h.stack[0];
      const hasArtSp = (t.arts || []).some((a) => /特殊ダメージ/.test(a.text || '') && canPayCheersPerf(engine, h.cheers, a.cost, h, idx));
      const hasCollabSp = engine._zoneOf(h) === 'back' && !p.usedCollabThisTurn && !p.collab
        && (t.keywords || []).some((k) => /コラボ/.test(k.subtype || '') && /特殊ダメージ/.test(k.text || ''))
        && collabValueOf(engine, p, t, h) > 0;
      return hasArtSp || hasCollabSp;
    });
    if (!hasReadySpecial) return -10;
    return 36 + Math.min(44, bonus * 0.4);
  }
  const artsPlusMatch = text.match(/アーツ[+＋](\d+)/);
  if (artsPlusMatch) {
    const bonus = Number(artsPlusMatch[1]) || 0;
    const hasReadyAttacker = [p.center, p.collab].some((h) => h && !h.rested
      && (h.stack[0].arts || []).some((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx)));
    if (!hasReadyAttacker) return -10;
    return 28 + Math.min(28, bonus * 0.3);
  }
  // ② 相手エール枚数比例の特殊ダメージ（お届けの報酬 等）
  const perCheerSpM = text.match(/エール1枚につき[、,\s]*特殊ダメージ\s*([0-9０-９]+)/);
  if (perCheerSpM) {
    const perCheer = toIntJa(perCheerSpM[1]);
    const oppIdx = 1 - idx;
    const oppEntries = [];
    if (opp?.center) oppEntries.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
    if (opp?.collab) oppEntries.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
    (opp?.back || []).forEach((b, bi) => {
      if (b) oppEntries.push({ pos: { zone: 'back', index: bi }, holomem: b, top: b.stack[0] });
    });
    if (oppEntries.length === 0) return -10;
    let best = -12;
    for (const te of oppEntries) {
      const chCnt = engine._cheerCountValue ? engine._cheerCountValue(te.holomem, oppIdx) : (te.holomem.cheers || []).length;
      if (chCnt <= 0) continue;
      const effDmg = previewSpecialDamage(engine, idx, null, true, p.oshi, te, chCnt * perCheer);
      const rem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
      let sc;
      if (rem > 0 && effDmg >= rem) {
        const lifeLoss = expectedLifeLossOf(te.holomem, engine, oppIdx);
        sc = 65 + lifeLoss * 25 + (opp.life.length <= lifeLoss ? 60 : 0) + (te.pos.zone === 'center' ? 12 : 0);
      } else if (effDmg <= 30) {
        sc = -12;
      } else if (effDmg <= 60) {
        sc = 8;
      } else {
        sc = 24 + Math.min(40, (effDmg - 60) * 0.4);
      }
      if (sc > best) best = sc;
    }
    return best;
  }
  const spDmgMatch = text.match(/特殊ダメージ(\d+)/);
  if (spDmgMatch) {
    if (engine._stageHolomems(opp).length === 0) return -10;
    return 24 + Math.min(36, Number(spDmgMatch[1]) * 0.35);
  }
  if (/[\d１２３４５６７８９]枚引/.test(text) || /デッキから/.test(text)) {
    // 未ヒントの汎用ドロー/サーチSPはゲーム1回の権利を温存するため通常スキル(最低4)より控えめ
    return 2;
  }
  return 2;
}

/** このホロメンを倒した時に相手が失うライフ枚数（Buzz=2 / 特殊指定 / 軽減 / downLifeAdd / downLifeDelta / ノーライフ を反映） */
function expectedLifeLoss(engine, h, ownerIdx = undefined) {
  return expectedLifeLossOf(h, engine, ownerIdx);
}

/** このホロメンのダウンで相手が得をする誘発(onDown)を持つか（同点時に倒す価値をやや下げる） */
function oppGainsOnDown(engine, h) {
  if (engine.registry.get(h.stack[0].number)?.triggers?.onDown) return true;
  return (h.attachments || []).some((a) => engine.registry.get(a.number)?.triggers?.onDown);
}

const PARTNER_ART_BONUS_RE = /このターンに自分の〈([^〉]+)〉がアーツを使っていたなら[^。]*?[+＋](\d+)/;
const CHEER_RELAY_RE = /エールを?[^。]*付け替え/;

/** このターン既に partnerName（別名含む）がアーツを使用済みか判定 */
function hasPartnerUsedArtThisTurn(engine, p, partnerName) {
  const used = p.artsUsedNamesThisTurn || [];
  if (used.length === 0) return false;
  if (used.includes(partnerName)) return true;
  // 別名ホロメン（FUWAMOCO等）がステージにいて、そのカード名でアーツ使用済みの場合も成立扱い
  return engine._stageHolomems(p).some((st) => used.includes(st.stack[0]?.name) && engine._nameIs(st.stack[0], partnerName));
}

/** アーツテキストから「相方名称アーツ使用条件ボーナス」を抽出 */
function parsePartnerArtBonus(art) {
  const m = (art?.text || '').match(PARTNER_ART_BONUS_RE);
  if (!m) return null;
  return { partnerName: m[1].trim(), bonus: Number(m[2]) || 0 };
}

/** アーツテキストから「アーツ後の自エール付け替え（リレー）」候補エールを抽出 */
function getRelayableCheers(engine, idx, h, art, other) {
  const text = art?.text || '';
  if (!text || !CHEER_RELAY_RE.test(text) || /相手/.test(text) || !other) return [];
  const cheers = h.cheers || [];
  if (cheers.length === 0) return [];
  // 受け手名称指定がある場合は一致チェック
  const destMatch = text.match(/付け替え[^\n。]*?〈([^〉]+)〉|自分の〈([^〉]+)〉[1１]人に付け替え/);
  const reqName = destMatch ? (destMatch[1] || destMatch[2] || '').trim() : null;
  if (reqName && !engine._nameIs(other.stack[0], reqName)) return [];
  if (/バック/.test(text) && other === engine.state.players[idx].center) return [];
  // 付け替え可能なエール色（赤→青エイリアス等の実効色に対応）
  const colorMatch = text.match(/([白緑赤青紫黄])エール/);
  let eligible = cheers;
  if (colorMatch) {
    const reqColor = colorMatch[1];
    const ctx = engine._effectContext(idx);
    eligible = cheers.filter((c) => ctx.cheerEffectiveColors(h, c).has(reqColor));
  }
  if (eligible.length === 0) return [];
  if (/好きな枚数/.test(text)) return eligible;
  const cntMatch = text.match(/エールを?([0-9０-９]+)\s*枚/);
  const maxN = cntMatch
    ? (Number(cntMatch[1].replace(/[０-９]/g, (ch) => String('０１２３４５６７８９'.indexOf(ch)))) || 1)
    : 1;
  return eligible.slice(0, maxN);
}

/** 指定エール配列を temporarily 付与した時の、相方 other の対 targetColor 最大実効ダメージ */
function bestArtDmgWithCheers(engine, other, extraCheers, idx, targetColor) {
  const saved = other.cheers;
  other.cheers = extraCheers.length > 0 ? [...(saved || []), ...extraCheers] : saved;
  let best = 0;
  try {
    for (const oa of (other.stack[0].arts || [])) {
      if (canPayCheersPerf(engine, other.cheers, oa.cost, other, idx)) {
        best = Math.max(best, engine._artEffectiveDamage(other, oa, idx, targetColor));
      }
    }
  } finally {
    other.cheers = saved;
  }
  return best;
}

/** 2面攻撃コンボ（相方アーツ条件ボーナス＋アーツ後エールリレー）の順序評価補正 */
function twoFrontOrderBonus(engine, idx, p, opp, zone, h, art, target, targetObj, dmg, remain) {
  if (zone !== 'center' && zone !== 'collab') return 0;
  const otherZone = zone === 'center' ? 'collab' : 'center';
  const other = p[otherZone];
  if (!other || other === h || other.rested || engine.state.perfUsed?.[otherZone]) return 0;
  if (other._artsUsedTurn === engine.state.turn) return 0;

  // 相手ステージ上の全ターゲット候補（自分の一撃後の残HPを算出するため）
  const oppEntries = [];
  if (opp.center) oppEntries.push({ zone: 'center', index: 0, h: opp.center, rem: Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage) });
  if (opp.collab) oppEntries.push({ zone: 'collab', index: 0, h: opp.collab, rem: Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage) });
  (opp.back || []).forEach((b, bi) => {
    if (b) oppEntries.push({ zone: 'back', index: bi, h: b, rem: Math.max(0, engine.effectiveHp(b) - b.damage) });
  });

  // 自分の後続相方 other が狙える相手対象（通常はセンター/コラボ、追加対象フックがあれば反映）
  const otherDef = engine.registry?.get?.(other.stack[0].number);
  const extraTargets = otherDef?.artTargetExtraTargets ? (otherDef.artTargetExtraTargets(other, engine, opp) || []) : [];
  const canOtherHit = (e) => e.zone === 'center' || e.zone === 'collab'
    || extraTargets.some((et) => et.zone === e.zone && et.index === e.index);

  const hitTargetKey = `${targetObj.zone}:${targetObj.index ?? 0}`;
  const remainAfterHit = Math.max(0, remain - dmg);
  const isThisKO = dmg >= remain;

  let orderBonus = 0;

  // (1) 相方名称アーツ条件ボーナス: other が「〈h〉がアーツ使用済みなら+N」を持つ
  let unlockBonusForOther = 0;
  let otherPartnerCond = null;
  for (const oa of (other.stack[0].arts || [])) {
    if (!canPayCheersPerf(engine, other.cheers, oa.cost, other, idx)) continue;
    const cond = parsePartnerArtBonus(oa);
    if (!cond) continue;
    if (engine._nameIs(h.stack[0], cond.partnerName) && !hasPartnerUsedArtThisTurn(engine, p, cond.partnerName)) {
      if (!otherPartnerCond || cond.bonus > otherPartnerCond.bonus) otherPartnerCond = cond;
    }
  }
  if (otherPartnerCond) {
    let unlockedNewKO = null;
    for (const e of oppEntries) {
      if (!canOtherHit(e)) continue;
      const eKey = `${e.zone}:${e.index ?? 0}`;
      const eRem = eKey === hitTargetKey ? (isThisKO ? 0 : remainAfterHit) : e.rem;
      if (eRem <= 0) continue;
      const oBase = bestArtDmgWithCheers(engine, other, [], idx, e.h.stack[0].color);
      const oBoosted = oBase + otherPartnerCond.bonus;
      if (oBase > 0 && oBase < eRem && oBoosted >= eRem) {
        const val = 55 + expectedLifeLoss(engine, e.h) * 20;
        if (!unlockedNewKO || val > unlockedNewKO) unlockedNewKO = val;
      }
    }
    unlockBonusForOther = unlockedNewKO != null
      ? unlockedNewKO
      : Math.min(30, otherPartnerCond.bonus * 0.45);
    orderBonus += unlockBonusForOther;
  }

  // (2) 逆順機会損失チェック: 自分が「〈other〉使用済みなら+N」を持っており、まだ未達成
  const selfCond = parsePartnerArtBonus(art);
  let selfLostBonus = 0;
  let selfLostDmg = 0;
  if (selfCond && engine._nameIs(other.stack[0], selfCond.partnerName) && !hasPartnerUsedArtThisTurn(engine, p, selfCond.partnerName)) {
    const otherCanAttackNow = (other.stack[0].arts || []).some((oa) => canPayCheersPerf(engine, other.cheers, oa.cost, other, idx));
    if (otherCanAttackNow) {
      selfLostDmg = selfCond.bonus;
      selfLostBonus = Math.min(30, selfCond.bonus * 0.45);
    }
  }

  // (3) アーツ後エールリレー評価: h のアーツ後にエールを other へ渡して打点増/コスト解放/新KO到達するか
  const relayCheers = getRelayableCheers(engine, idx, h, art, other);
  let relayBonus = 0;
  let relayBeatsSelfLoss = false;
  if (relayCheers.length > 0) {
    let bestRelayDmgGain = 0;
    let bestRelayKO = 0;
    let unlockedAttack = false;
    for (const e of oppEntries) {
      if (!canOtherHit(e)) continue;
      const eKey = `${e.zone}:${e.index ?? 0}`;
      const eRem = eKey === hitTargetKey ? (isThisKO ? 0 : remainAfterHit) : e.rem;
      if (eRem <= 0) continue;
      const oBefore = bestArtDmgWithCheers(engine, other, [], idx, e.h.stack[0].color);
      const oAfter = bestArtDmgWithCheers(engine, other, relayCheers, idx, e.h.stack[0].color);
      const gain = oAfter - oBefore;
      if (gain > bestRelayDmgGain) bestRelayDmgGain = gain;
      if (oBefore === 0 && oAfter > 0) unlockedAttack = true;
      if (oAfter >= eRem && oBefore < eRem) {
        // 逆順（other先撃ち→h後撃ち+ボーナス）でも同じ相手を倒せるならリレー優位は無い
        const reverseCanKill = eKey === hitTargetKey
          ? (oBefore + dmg + selfLostDmg >= remain)
          : false;
        if (!reverseCanKill) {
          const val = 55 + expectedLifeLoss(engine, e.h) * 20;
          if (val > bestRelayKO) bestRelayKO = val;
        }
      }
    }
    if (bestRelayKO > 0) {
      relayBonus = bestRelayKO;
      relayBeatsSelfLoss = true;
    } else if (unlockedAttack) {
      relayBonus = 30 + Math.min(25, bestRelayDmgGain * 0.25);
      relayBeatsSelfLoss = bestRelayDmgGain >= selfLostDmg;
    } else if (bestRelayDmgGain > 0) {
      relayBonus = Math.min(30, bestRelayDmgGain * 0.45);
      relayBeatsSelfLoss = bestRelayDmgGain > selfLostDmg;
    }
  }

  orderBonus += relayBonus;
  if (selfLostBonus > 0 && !relayBeatsSelfLoss) {
    orderBonus -= selfLostBonus;
  }
  return orderBonus;
}

/** アーツテキストから付随する条件満たし特殊ダメージ（相手センター／コラボ／バック／任意）を汎用抽出 */
function parseArtSpecialDamage(engine, idx, h, art, opp) {
  const text = art?.text || '';
  if (!text || !/特殊ダメージ/.test(text)) return null;
  if (/サイコロ|オーバーしていた|アーカイブできる|バトンタッチに必要な|ゲーム中に/.test(text)) return null;
  const cm = text.match(/このホロメンに([白緑赤青紫黄])エールが付いているなら/);
  if (cm && !(h.cheers || []).some((c) => engine._cheerEffectiveColors(h, c, idx).has(cm[1]))) return null;
  const cntM = text.match(/このホロメンに(?:([白緑赤青紫黄])|\[([白緑赤青紫黄]+)\])?エールが(?:合計)?\s*([0-9０-９]+)\s*枚以上付いているなら/);
  if (cntM) {
    const reqColor = cntM[1] || null;
    const reqColors = cntM[2] ? [...cntM[2]] : null;
    if (countMatchingCheersForThr(engine, h, idx, { reqColor, reqColors }) < toIntJa(cntM[3])) return null;
  }
  const noLifeOnDown = /ライフは減らない/.test(text);

  const mBoth = text.match(/相手のセンターホロメンとコラボホロメンに特殊ダメージ\s*([0-9０-９]+)/);
  if (mBoth) return { mode: 'bothFront', amount: toIntJa(mBoth[1]), noLifeOnDown };
  const mChooseFront = text.match(/相手のセンターホロメンかコラボホロメンに特殊ダメージ\s*([0-9０-９]+)/);
  if (mChooseFront) return { mode: 'chooseFront', amount: toIntJa(mChooseFront[1]), noLifeOnDown };
  const mCollabFallback = text.match(/相手のコラボホロメンに特殊ダメージ\s*([0-9０-９]+)[\s\S]*?コラボホロメンがいないなら/);
  if (mCollabFallback) return { mode: opp?.collab ? 'collab' : 'center', amount: toIntJa(mCollabFallback[1]), noLifeOnDown };
  const mCenter = text.match(/相手のセンターホロメンに特殊ダメージ\s*([0-9０-９]+)/);
  if (mCenter) return { mode: 'center', amount: toIntJa(mCenter[1]), noLifeOnDown };
  const mCollab = text.match(/相手のコラボホロメンに特殊ダメージ\s*([0-9０-９]+)/);
  if (mCollab) return { mode: 'collab', amount: toIntJa(mCollab[1]), noLifeOnDown };
  const mBack = text.match(/相手のバックホロメン(?:1人)?に特殊ダメージ\s*([0-9０-９]+)/);
  if (mBack) return { mode: 'back', amount: toIntJa(mBack[1]), noLifeOnDown };
  const mAny = text.match(/相手のホロメン(?:1人)?に特殊ダメージ\s*([0-9０-９]+)/);
  if (mAny) return { mode: 'any', amount: toIntJa(mAny[1]), noLifeOnDown };
  return null;
}

/** アーツ付随特殊ダメージの追加スコア（同一対象Exact KO・別対象追加KO・2面同時KO・リーサル到達） */
function estimateArtSpecialDamageBonus(engine, idx, h, art, opp, mainTargetObj, mainDmg, mainRemain, teamReach) {
  const mainAlreadyKO = mainDmg >= mainRemain;
  const downDamage = mainAlreadyKO && resolveHint(engine.registry.get(h.stack[0].number)?.ai?.onArtDownSpecialDamage,
    { engine, idx });
  const spec = downDamage > 0 ? { mode: 'any', amount: downDamage }
    : parseArtSpecialDamage(engine, idx, h, art, opp);
  if (!spec || spec.amount <= 0) return 0;

  const mainKey = `${mainTargetObj.zone}:${mainTargetObj.index ?? 0}`;
  const srcCard = h.stack[0];

  const evalSingleTarget = (te, extraKOBase) => {
    const tKey = `${te.pos.zone}:${te.pos.index ?? 0}`;
    const effSp = previewSpecialDamage(engine, idx, h, false, srcCard, te, spec.amount);
    if (effSp <= 0) return { score: 0, didKO: false, lifeLoss: 0 };
    const tTop = te.holomem.stack[0];
    const tRawRem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
    const isMain = tKey === mainKey;
    const remBeforeSp = isMain ? Math.max(0, mainRemain - mainDmg) : tRawRem;
    if (remBeforeSp <= 0) return { score: 0, didKO: false, lifeLoss: 0 };

    const restsNextTurn = te.pos.zone === 'collab';
    const threat = maxArtDmg(tTop) * (restsNextTurn ? 0.5 : 1);
    const lifeLoss = spec.noLifeOnDown ? 0 : expectedLifeLoss(engine, te.holomem);
    if (effSp >= remBeforeSp) {
      let s = effSp * 0.2;
      if (!spec.noLifeOnDown) {
        s += 70 + lifeLoss * 25 + (6 - opp.life.length) * 5 * Math.max(1, lifeLoss) + threat * 0.15;
        if (te.pos.zone === 'center') {
          s += 10;
          if (hasActiveCenterLifeBonus(engine, idx, h)) {
            s += 130 + (opp.life.length <= lifeLoss + 1 ? 120 : 0);
          }
        }
        if (lifeLoss > 0 && oppGainsOnDown(engine, te.holomem)) s -= 12;
      } else {
        s += 35 + threat * 0.1;
        if (te.pos.zone === 'center') s += 8;
      }
      if (!isMain && extraKOBase) s += 30; // メインKO + 付随特殊ダメKO の2面同時KOボーナス
      return { score: s, didKO: true, lifeLoss };
    }
    let s = effSp * 0.2;
    if (remBeforeSp - effSp <= teamReach) s += threat * 0.05;
    return { score: s, didKO: false, lifeLoss: 0 };
  };

  const oppFronts = [];
  if (opp.center) oppFronts.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
  if (opp.collab) oppFronts.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
  const oppBacks = [];
  (opp.back || []).forEach((b, bi) => {
    if (b) oppBacks.push({ pos: { zone: 'back', index: bi }, holomem: b, top: b.stack[0] });
  });

  if (spec.mode === 'bothFront') {
    let totalBonus = 0;
    let totalLife = mainAlreadyKO ? expectedLifeLoss(engine, engine._targetHolomem(opp, mainTargetObj)) : 0;
    let koCount = mainAlreadyKO ? 1 : 0;
    for (const te of oppFronts) {
      const r = evalSingleTarget(te, mainAlreadyKO || koCount > 0);
      totalBonus += r.score;
      if (r.didKO) { koCount++; totalLife += r.lifeLoss; }
    }
    if (koCount >= 2 && totalLife >= opp.life.length && opp.life.length > 0) totalBonus += 80;
    return totalBonus;
  }

  let candidates = [];
  if (spec.mode === 'center') {
    if (opp.center) candidates.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
  } else if (spec.mode === 'collab') {
    if (opp.collab) candidates.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
  } else if (spec.mode === 'chooseFront') {
    candidates = oppFronts;
  } else if (spec.mode === 'back') {
    candidates = oppBacks;
  } else {
    candidates = [...oppFronts, ...oppBacks];
  }

  let best = 0;
  for (const te of candidates) {
    const r = evalSingleTarget(te, mainAlreadyKO);
    if (r.didKO && downDamage > 0) {
      const primary = engine._targetHolomem(opp, mainTargetObj);
      const extraLife = mainTargetObj.zone === 'center' && hasActiveCenterLifeBonus(engine, idx, h) ? 1 : 0;
      const life = r.lifeLoss + expectedLifeLossOf(primary, engine, 1 - idx) + extraLife;
      if (opp.life.length > 0 && life >= opp.life.length) r.score += 80;
    }
    best = Math.max(best, r.score);
  }
  return best;
}

/** アーツ選択時にも、人数依存の任意加算で届くダウンを候補に入れる。 */
function optionalArtDownDamage(engine, idx, h, art, dmg, remain) {
  if (dmg >= remain) return dmg;
  for (const cost of parseArtCheerThresholds(art)) {
    if (cost.kind !== 'discard' || !cost.perTagName || !meetsThresholdOshi(engine, idx, cost)) continue;
    if (countMatchingCheersForThr(engine, h, idx, cost) < cost.minCount) continue;
    const stage = engine._stageHolomems(engine.state.players[idx]);
    const bonus = stage.filter((member) => member.stack[0].tags?.includes(cost.perTagName)).length * cost.perTagBonus;
    if (dmg + bonus >= remain) return dmg + bonus;
  }
  return dmg;
}

/** アーツテキストから再行動付与仕様（同アーツ再アーツ / 別アーツ再アーツ）を汎用抽出 */
function parseReArtsSpec(art) {
  const text = art?.text || '';
  if (!text) return null;
  if (/異なるアーツ名のアーツをもう\s*1\s*回使える/.test(text)) return { diffName: true };
  if (/同じアーツをもう\s*1\s*回使える/.test(text)) return { diffName: false };
  return null;
}

/** 同一ホロメンの「同じアーツ再アーツ [ターン1]」が既に使用済みか判定 */
function hasOncePerTurnReArtsUsed(engine, idx, h) {
  if (!h || h.uid == null) return false;
  const suffix = `:${h.uid}`;
  return (engine.state.modifiers || []).some((m) => m.kind === 'oncePerTurnUsed'
    && m.ownerIdx === idx
    && String(m.key || '').includes(':reArts:')
    && String(m.key).endsWith(suffix));
}

/** アーツテキストが「N回目のアーツ」条件ボーナスを持つか */
function hasNthArtText(art) {
  return /[0-9０-９]+\s*回目のアーツ/.test(art?.text || '');
}

/** 指定ターン内アーツ回数（artsUsedCountThisTurn）を一時適用して実効ダメージを算出（副作用なし） */
function evalArtDmgAtCount(engine, p, h, art, idx, targetColor, target, artCount) {
  const saved = p.artsUsedCountThisTurn;
  p.artsUsedCountThisTurn = artCount;
  try {
    return engine._artEffectiveDamage(h, art, idx, targetColor, target);
  } finally {
    p.artsUsedCountThisTurn = saved;
  }
}

/** 今支払えるアーツの中に「N回目のアーツ」ボーナス持ちがあるか */
function hasPayableNthArt(engine, idx, h) {
  if (!h || h.rested) return false;
  return (h.stack?.[0]?.arts || []).some((a) => hasNthArtText(a) && canPayCheersPerf(engine, h.cheers, a.cost, h, idx));
}

/** このホロメンが残り実行可能なアーツ回数（1回、有効な reArts 付与アーツがあれば 2回） */
function remainingArtHitsOf(engine, idx, h) {
  if (!h || h.rested) return 0;
  const arts = h.stack?.[0]?.arts || [];
  const payable = arts.filter((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx));
  if (payable.length === 0) return 0;
  const hasUsableReArt = payable.some((a) => {
    const spec = parseReArtsSpec(a);
    if (!spec) return false;
    if (spec.diffName) return payable.some((oa) => oa.name !== a.name);
    return !hasOncePerTurnReArtsUsed(engine, idx, h);
  });
  return hasUsableReArt ? 2 : 1;
}

/** 強制退避＋次リセットアクティブ不可（スタンコンボ！等）の汎用テンポロック加点 */
function estimateForcedRetreatLockBonus(engine, p, art, target, targetObj, dmg, remain) {
  const text = art?.text || '';
  if (!text || !/バックポジションに移動/.test(text) || !/アクティブにならない/.test(text)) return 0;
  if (/前の相手のターンに自分のホロメンがダウンしていたなら/.test(text)
    && (p.downedCardsLastOppTurn || []).length === 0) {
    return 0;
  }
  if (targetObj.zone !== 'center' && targetObj.zone !== 'collab') return 0;
  if (dmg <= 0 || dmg >= remain) return 0;
  const tCheers = (target.cheers || []).length;
  const lvl = target.stack?.[0]?.bloomLevel;
  const lvlBonus = lvl === '2nd' ? 26 : lvl === '1st' ? 16 : 8;
  const threatBonus = Math.min(20, maxArtDmg(target.stack?.[0]) * 0.12);
  const zoneBonus = targetObj.zone === 'center' ? 14 : 6;
  return 28 + Math.min(48, tCheers * 12) + lvlBonus + threatBonus + zoneBonus;
}

/** reArts 多段再行動＆「N回目アーツ」順序探索スコア補正（完全汎用） */
function reArtsAndNthOrderBonus(engine, idx, p, opp, zone, h, art, opt, target, targetObj, dmg, remain) {
  const nextCount = (p.artsUsedCountThisTurn || 0) + 1;
  const targetColor = target.stack?.[0]?.color;
  const spec = parseReArtsSpec(art);
  let bonus = 0;

  if (opt.reArts) {
    // 無料の再アーツ権利を捨てないための補助（0ダメ時でも回数進め・onArtsNth 誘発があるなら実行）
    const stageHasNth = /[0-9０-９]+\s*回目のアーツ/.test(p.oshi?.oshiStageText || '');
    const otherZone = zone === 'center' ? 'collab' : 'center';
    const other = p[otherZone];
    const otherHasNth = other && !other.rested && !engine.state.perfUsed?.[otherZone] && other._artsUsedTurn !== engine.state.turn
      && hasPayableNthArt(engine, idx, other);
    if (dmg <= 0 && (stageHasNth || otherHasNth)) bonus += 15;
    return bonus;
  }

  // ① 同一ホロメン内の再行動アーツ先撃ち優位（diffName: どんどん行こうか → ずっと、ぼターン！ / same: ラッシュ！×2）
  if (spec) {
    const arts = h.stack?.[0]?.arts || [];
    if (spec.diffName) {
      let bestOther = null;
      let bestOtherDmg = 0;
      for (const oa of arts) {
        if (oa.name === art.name) continue;
        if (!canPayCheersPerf(engine, h.cheers, oa.cost, h, idx)) continue;
        const od = evalArtDmgAtCount(engine, p, h, oa, idx, targetColor, target, nextCount + 1);
        if (!bestOther || od > bestOtherDmg) { bestOther = oa; bestOtherDmg = od; }
      }
      if (bestOther) {
        bonus += 60 + Math.min(80, bestOtherDmg * 0.4);
        if (hasNthArtText(bestOther)) {
          bonus += 55;
          const matchesNth = [...(bestOther.text || '').matchAll(/([0-9０-９]+)\s*回目のアーツ/g)]
            .some((m) => toIntJa(m[1]) === nextCount + 1);
          if (matchesNth) bonus += 40;
        }
        if (dmg < remain && dmg + bestOtherDmg >= remain) {
          bonus += 70 + expectedLifeLoss(engine, target, 1 - idx) * 25;
        }
      }
    } else if (!hasOncePerTurnReArtsUsed(engine, idx, h)) {
      const dmg2 = evalArtDmgAtCount(engine, p, h, art, idx, targetColor, target, nextCount + 1);
      bonus += 45 + Math.min(50, dmg2 * 0.4);
      if (dmg < remain && dmg + dmg2 >= remain) {
        bonus += 70 + expectedLifeLoss(engine, target, 1 - idx) * 25;
      }
    }
  }

  // ② 複数ホロメン間のカウント順序（コラボ等の非Nth連撃を先に撃ち切り、Nthフィニッシャーを最後に撃つ）
  if (!engine.state.reArtsPending && (zone === 'center' || zone === 'collab')) {
    const otherZone = zone === 'center' ? 'collab' : 'center';
    const other = p[otherZone];
    const otherReady = other && other !== h && !other.rested
      && !engine.state.perfUsed?.[otherZone] && other._artsUsedTurn !== engine.state.turn;
    if (otherReady && remainingArtHitsOf(engine, idx, other) > 0) {
      const selfNth = hasPayableNthArt(engine, idx, h);
      const otherNth = hasPayableNthArt(engine, idx, other);
      const isInstantGameWin = dmg >= remain && (
        expectedLifeLoss(engine, target, 1 - idx) >= (opp?.life?.length ?? 99)
        || engine._stageCount(opp) <= 1
      );
      if (selfNth && !otherNth && !isInstantGameWin) {
        bonus -= 220;
      } else if (!selfNth && otherNth) {
        bonus += 180 + (spec ? 40 : 0);
      }
    }
  }

  return bonus;
}

/**
 * パフォーマンス（アタック）のスコア。倒せる相手を最優先しつつ、倒す価値を実態に寄せる:
 *   ライフ圧（Buzz=2等のライフ損失量）・脅威除去・相手の残ライフ・センター除去のテンポ。
 *   ダウンで相手が得をする(onDown)相手は同点時に控えめ。倒せない時は脅威の高い相手を優先的に削る。
 *   さらに付随特殊ダメージ（同一対象Exact KO／2面同時KO）、2面攻撃コンボ順序、
 *   reArts 多段再行動＆N回目アーツ順序、強制退避レストロックを織り込む。
 */
function scorePerformance(engine, idx, pending, out) {
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
  const fronts = [p.center, p.collab].filter(Boolean);
  const teamReach = Math.max(0, ...fronts.map((x) => bestPayableEffDmg(engine, x, idx)));
  const nextArtCount = (p.artsUsedCountThisTurn || 0) + 1;
  for (const opt of pending.options) {
    if (opt.kind !== 'art') { out[opt.id] = 0; continue; } // pass / declineReArts 等は 0
    const h = p[opt.zone];
    // 対象は zone+index で解決する（back は配列なので opp['back'] では取れない）
    const target = engine._targetHolomem(opp, opt.target);
    if (!h || !target) { out[opt.id] = -Infinity; continue; }
    // 借用アーツ（hBP07-048）は artObj を使う。通常は自分のアーツ配列から引く。
    const art = opt.artObj || h.stack[0].arts?.[opt.artIndex];
    if (!art) { out[opt.id] = -Infinity; continue; }
    const targetTop = target.stack[0];
    // 実行時のターン内アーツ回数(nextArtCount)を仮適用し、効果加算・装着/継続修正・特攻を含む実効ダメージで判定する。
    const dmg = evalArtDmgAtCount(engine, p, h, art, idx, targetTop.color, target, nextArtCount);
    let effDmgWithMirror = dmg;
    if (dmg > 0 && hasDamageMirrorGift(h.stack[0])) {
      const te = { pos: opt.target, holomem: target, top: targetTop };
      effDmgWithMirror += previewSpecialDamage(engine, idx, h, false, h.stack[0], te, (target.damage || 0) + dmg);
    }
    const remain = engine.effectiveHp(target) - target.damage;
    const boostedDamage = optionalArtDownDamage(engine, idx, h, art, dmg, remain);
    const needsCost = boostedDamage > dmg;
    effDmgWithMirror = Math.max(effDmgWithMirror, boostedDamage);
    // 脅威の即時性: コラボは次の相手ターンにお休み（バックへ移動）＝次ターンは攻撃できない＝即時脅威が低い。
    // センターは毎ターン攻撃してくる持続的脅威。よって「倒せるなら脅威度の高いセンター」を優先して除去する。
    const restsNextTurn = opt.target.zone === 'collab';
    const threat = maxArtDmg(targetTop) * (restsNextTurn ? 0.5 : 1); // 倒せば消せる相手の脅威（即時性で割引）
    let score = effDmgWithMirror * 0.2;
    if (effDmgWithMirror >= remain) {
      // 倒せる: ライフ圧（Buzz=2等）・脅威除去・相手の残ライフ・センター除去を反映
      const lifeLoss = expectedLifeLoss(engine, target);
      score += 70 + lifeLoss * 25;
      score += (6 - opp.life.length) * 5 * Math.max(1, lifeLoss); // 相手のライフが少ないほど致命的
      // 倒す＝その相手の火力(脅威)を永久に除去する価値。強い相手（1発で倒してくる大技持ち2nd等）ほど倒す価値が高い。
      // ＝「倒せる強いセンター2nd」を、休むだけのコラボや些末な体より優先して倒す。
      score += threat * 0.15;
      if (opt.target.zone === 'center') {
        score += 10;              // センター除去は前衛入替を強制（テンポ）
        if (hasActiveCenterLifeBonus(engine, idx, h)) {
          score += 130 + (opp.life.length <= lifeLoss + 1 ? 120 : 0);
        }
      }
      if (lifeLoss > 0 && oppGainsOnDown(engine, target)) score -= 12; // ダウンで相手が得をするなら控えめ
      if (needsCost && opp.life.length > lifeLoss) score -= 30;
    } else {
      // 倒せない時は「脅威の高い相手（毎ターン殴ってくるセンター）」を優先的に削る（次ターンのKO＝脅威除去に繋げる）。
      score += threat * 0.08 + target.damage * 0.05;
      if (opt.target.zone === 'center') score += 5;
      // この一撃で相手が「自軍の到達火力で次に倒せる残HP」まで落ちるなら、脅威除去の布石として加点（高HPの大型脅威を崩す価値）。
      if (remain - effDmgWithMirror <= teamReach && remain > effDmgWithMirror) score += threat * 0.05;
    }
    score += estimateArtSpecialDamageBonus(engine, idx, h, art, opp, opt.target, boostedDamage, remain, teamReach);
    score += estimateForcedRetreatLockBonus(engine, p, art, target, opt.target, dmg, remain);
    score += twoFrontOrderBonus(engine, idx, p, opp, opt.zone, h, art, target, opt.target, dmg, remain);
    score += reArtsAndNthOrderBonus(engine, idx, p, opp, opt.zone, h, art, opt, target, opt.target, dmg, remain);
    out[opt.id] = score;
  }
}

/** 効果で「得る/選ぶ」カードの価値（種類を問わず同じ物差しで比較する） */
function cardGainValue(engine, idx, card, purpose = 'search') {
  if (!card) return 0;
  const p = engine.state.players[idx];
  const def = engine.registry?.get?.(card.number);
  const searchPriority = resolveHint(def?.ai?.searchPriority, { engine, player: p, card, purpose }) ?? 0;
  if (card.kind === 'holomen') {
    let v = holomenValue(card);
    const order = { Debut: 0, Spot: 0, '1st': 1, '2nd': 2 };
    const lvl = order[card.bloomLevel] ?? 0;
    const sameName = (a, b) => engine._nameIs(a, b.name) || engine._nameIs(b, a.name);
    const bodies = engine._stageCount(p);
    if (lvl === 0) {
      // Debut/Spot は手札からそのまま盤面に出せる＝土台/壁の確保。
      // 盤面が薄いほど不足＝価値↑。ほぼ埋まっていれば余剰＝価値↓（足りているDebutをわざわざ持ってこない）。
      if (bodies < 4) v += 30;
      else if (bodies >= 5) v *= 0.5;
    } else {
      // 1st/2nd は「今ブルームできる同名の土台（より低いBloomレベル）」が盤面に無ければ手札で腐る＝即戦力でない。
      const hasBase = engine._stageHolomems(p).some((h) => {
        const t = h.stack[0];
        return (order[t.bloomLevel] ?? 0) < lvl && sameName(t, card);
      });
      if (!hasBase) {
        v *= 0.3; // 土台が無く今は出せない
      } else {
        // 土台あり＝即戦力。ただし同名のブルーム札を既に手札に持っているなら冗長＝価値↓（足りているものは持ってこない）。
        const dupInHand = p.hand.some((c) => c !== card && c.kind === 'holomen'
            && (gamePlanOf(engine, idx).profile?.developmentTag
              ? c.bloomLevel === card.bloomLevel
              : (order[c.bloomLevel] ?? 0) >= 1) && sameName(c, card));
        if (dupInHand) v *= 0.6;
      }
    }
    // デッキプロファイルのキーカード（主役ラインの部材等）はサーチ/取得で優先
    if (gamePlanOf(engine, idx).profile?.keyCards?.includes(card.number)) v += 15;
    // ペア名称デッキでステージに欠けている片割れ（または控えゼロの1体目Debut）を優先確保
    const pi = pairInfoFor(engine, idx);
    for (const pn of pi.pairNames) {
      if (!engine._nameIs(card, pn)) continue;
      const sCnt = pi.stageCount.get(pn) || 0;
      const hCnt = pi.handCount.get(pn) || 0;
      if (sCnt === 0) { v += lvl === 0 ? 45 : 20; break; }
      if (sCnt === 1 && hCnt === 0 && lvl === 0) { v += 12; break; }
    }
    return v + searchPriority;
  }
  if (card.kind === 'support') {
    // デッキプロファイルのキーカードはサーチ/取得で優先（テーマの要を先に確保する）
    const prof = gamePlanOf(engine, idx).profile;
    const bonus = prof?.keyCards?.includes(card.number) ? 15 : 0;
    return supportValue(engine, p, card) + bonus + searchPriority;
  }
  if (card.kind === 'cheer') return scoreCheerPick(engine, idx, card, null, []);
  return 12 + searchPriority;
}

const CHEER_DIVERSITY_RE = /(?<!アーカイブ(?:した|の))エール[がの]?(?:\d+|[１-９一-九])?色(?:につき|以上)|異なる色のエール|\d+色以上付い|色数/;

function cardTextsForSynergy(card) {
  if (!card) return '';
  const parts = [];
  for (const a of (card.arts || [])) if (a?.text) parts.push(a.text);
  for (const k of (card.keywords || [])) if (k?.text) parts.push(k.text);
  for (const sk of (card.oshiSkills || [])) if (sk?.text) parts.push(sk.text);
  if (card.oshiStageText) parts.push(card.oshiStageText);
  if (card.supportText) parts.push(card.supportText);
  return parts.join('\n');
}

/** 公開盤面＋自手札＋自推しに「エール色多様性」シナジーが存在するか判定（カード番号ハードコード無し） */
function hasColorDiversitySynergy(engine, ownerIdx, p, allowOwnHand = true) {
  if (p?.oshi && CHEER_DIVERSITY_RE.test(cardTextsForSynergy(p.oshi))) return true;
  for (const h of engine._stageHolomems(p)) {
    if (CHEER_DIVERSITY_RE.test(cardTextsForSynergy(h.stack[0]))) return true;
    for (const att of (h.attachments || [])) {
      if (CHEER_DIVERSITY_RE.test(cardTextsForSynergy(att))) return true;
    }
  }
  if (allowOwnHand) {
    for (const c of (p?.hand || [])) {
      if (c?.kind === 'holomen' && CHEER_DIVERSITY_RE.test(cardTextsForSynergy(c))) return true;
    }
  }
  return false;
}

/** ホロメンのアーツ群（現在＋手札進化先＋higherFormArts）に不足している有色エール集合を返す */
function missingColoredSymbolsForArt(engine, idx, h, cheers, art) {
  const need = new Map();
  for (const col of (art?.cost || [])) {
    if (!col || col === COLORLESS) continue;
    need.set(col, (need.get(col) || 0) + 1);
  }
  if (need.size === 0) return need;
  const effList = (cheers || []).map((c) => {
    const set = h
      ? engine.effects.cheerEffectiveColors(h, c, idx)
      : new Set(c?.color ? [c.color] : []);
    return [...set].filter((x) => x && x !== COLORLESS);
  });
  // 単色エール→エイリアス複数色エールの順で必要色を消化
  effList.sort((a, b) => a.length - b.length);
  for (const cols of effList) {
    const hit = cols.find((col) => (need.get(col) || 0) > 0);
    if (hit) {
      const next = need.get(hit) - 1;
      if (next <= 0) need.delete(hit);
      else need.set(hit, next);
    }
  }
  return need;
}

/** エールの実効色集合（送り先候補が決まっている場合は推しステージスキル/装着エイリアスを反映） */
function candidateEffectiveColors(engine, idx, card, host) {
  if (host) {
    const set = engine.effects.cheerEffectiveColors(host, card, idx);
    set.delete(COLORLESS);
    if (set.size > 0) return set;
  }
  return new Set(card?.color && card.color !== COLORLESS ? [card.color] : []);
}

/**
 * エール選択採点（intent: 'cheerPick' および cardGainValue のエールフォールバック）。
 * 非公開領域（未公開の deck / cheerDeck 等）は一切参照せず、公開済み候補 card と自盤面・自手札・選択中カードのみで採点。
 */
function scoreCheerPick(engine, idx, card, req = null, selectedCards = []) {
  if (!card) return 0;
  const p = engine.state.players[idx];
  const def = engine.registry?.get?.(card.number);
  const searchPriority = resolveHint(def?.ai?.searchPriority, { engine, player: p, card, purpose: 'cheerPick' }) ?? 0;
  const base = 15 + searchPriority;
  if (!card.color || card.color === COLORLESS) return base;

  const ownerIdx = req?.side === 'opp' ? 1 - idx : idx;
  const owner = engine.state.players[ownerIdx];
  if (!owner) return base;

  const destHost = req?.cheerDestHolomem
    || (req?.cheerDestPos ? engine._holomemAt(owner, req.cheerDestPos) : null);
  let hosts;
  if (destHost) {
    hosts = [destHost];
  } else if (Array.isArray(req?.cheerTargetPositions) && req.cheerTargetPositions.length > 0) {
    hosts = req.cheerTargetPositions.map((pos) => engine._holomemAt(owner, pos)).filter(Boolean);
    if (hosts.length === 0) hosts = engine._stageHolomems(owner);
  } else {
    hosts = engine._stageHolomems(owner);
  }

  const pickedCheers = (selectedCards || []).filter((c) => c?.kind === 'cheer');
  let score = base;

  const canSeeOwnerHand = ownerIdx === idx;
  // ① アーツ必要色の不足補完ボーナス（+25〜+32）
  let bestNeedBonus = 0;
  const handEvoArtsOf = (h) => {
    if (!canSeeOwnerHand) return [];
    const outArts = [];
    for (const hc of (owner.hand || [])) {
      if (hc?.kind !== 'holomen') continue;
      if (engine._canBloom(h, hc, { ignoreFirstTurn: true, ignorePlacedThisTurn: true, ignoreBloomedThisTurn: true })) {
        for (const a of (hc.arts || [])) outArts.push(a);
      }
    }
    return outArts;
  };
  const checkHostNeed = (h) => {
    const effColors = candidateEffectiveColors(engine, ownerIdx, card, h);
    if (effColors.size === 0) return 0;
    const zone = engine._zoneOf(h);
    const isFixedOrFront = !!destHost || zone === 'center' || zone === 'collab';
    const simCheers = destHost ? [...(h.cheers || []), ...pickedCheers] : [...(h.cheers || [])];
    let bonus = 0;
    const checkArts = (arts, w) => {
      for (const a of arts) {
        const miss = missingColoredSymbolsForArt(engine, ownerIdx, h, simCheers, a);
        for (const col of effColors) {
          if ((miss.get(col) || 0) > 0) {
            if (w > bonus) bonus = w;
          }
        }
      }
    };
    checkArts(h.stack[0].arts || [], isFixedOrFront ? 32 : 28);
    checkArts(handEvoArtsOf(h), isFixedOrFront ? 29 : 26);
    checkArts(engine._higherFormArts(h.stack[0]) || [], 25);
    return bonus;
  };
  for (const h of hosts) {
    // 複数枚同時選択で送り先未確定時でも、既に選ばれた同色エールで不足色要求が消化済みかを控えめに考慮
    const b = checkHostNeed(h);
    if (b > bestNeedBonus) bestNeedBonus = b;
  }
  if (!destHost && bestNeedBonus > 0 && pickedCheers.some((c) => c.color === card.color)) {
    const sameNeeded = hosts.filter((h) => checkHostNeed(h) > 0).length;
    const samePicked = pickedCheers.filter((c) => c.color === card.color).length;
    if (samePicked >= sameNeeded) bestNeedBonus = 0;
  }
  score += bestNeedBonus;

  // ② エール色多様性（未所持色）ボーナス（色数参照シナジー検出時）
  const stageColorCounts = new Map();
  for (const h of engine._stageHolomems(owner)) {
    for (const c of (h.cheers || [])) {
      for (const col of engine.effects.cheerEffectiveColors(h, c, ownerIdx)) {
        if (col && col !== COLORLESS) stageColorCounts.set(col, (stageColorCounts.get(col) || 0) + 1);
      }
    }
  }
  const pickedSameColorCount = pickedCheers.filter((c) => c.color === card.color).length;
  const effStageCount = (stageColorCounts.get(card.color) || 0) + pickedSameColorCount;

  const diversitySynergy = hasColorDiversitySynergy(engine, ownerIdx, owner, canSeeOwnerHand);
  if (diversitySynergy) {
    const primaryColors = candidateEffectiveColors(engine, ownerIdx, card, destHost || hosts[0] || null);
    const anyStageMissing = [...primaryColors].some((col) => {
      const cnt = (stageColorCounts.get(col) || 0) + pickedCheers.filter((c) => c.color === col).length;
      return cnt === 0;
    });
    if (anyStageMissing) score += 26;

    const hostHasColor = (h) => {
      const cols = new Set();
      for (const c of (h.cheers || [])) {
        for (const col of engine.effects.cheerEffectiveColors(h, c, ownerIdx)) {
          if (col && col !== COLORLESS) cols.add(col);
        }
      }
      if (destHost && h === destHost) {
        for (const c of pickedCheers) {
          for (const col of engine.effects.cheerEffectiveColors(h, c, ownerIdx)) {
            if (col && col !== COLORLESS) cols.add(col);
          }
        }
      }
      return [...primaryColors].every((col) => cols.has(col));
    };
    if (destHost) {
      if (!hostHasColor(destHost)) score += 14;
    } else if (hosts.some((h) => !hostHasColor(h))) {
      // 複数枚選択で stage 未所持色を既に pick 済みなら 2 枚目で同色を重ねない
      if (anyStageMissing || pickedSameColorCount === 0) {
        const synergyHosts = hosts.filter((h) => CHEER_DIVERSITY_RE.test(cardTextsForSynergy(h.stack[0]))
          || (owner.oshi && CHEER_DIVERSITY_RE.test(cardTextsForSynergy(owner.oshi))));
        const checkSet = synergyHosts.length > 0 ? synergyHosts : hosts;
        if (checkSet.some((h) => !hostHasColor(h))) score += 14;
      }
    }
  } else {
    // ③ 色数シナジー無し多色デッキ向けの控えめなタイブレーク（同点先頭依存を解消）
    if (effStageCount === 0) {
      const matchesLineColor = hosts.some((h) => engine._hasColor(h, card.color)
        || (canSeeOwnerHand && planNeedsColor(engine, ownerIdx, h.stack[0], card.color)))
        || (canSeeOwnerHand && (owner.hand || []).some((c) => c?.kind === 'holomen' && engine._hasColorCard(c, card.color)));
      score += matchesLineColor ? 6 : 2;
    } else {
      score -= Math.min(4, effStageCount * 0.5);
    }
  }
  return score;
}

const BLOOM_LEVEL_RANK = { Debut: 0, Spot: 0, '1st': 1, '2nd': 2 };

/** 同スキル内の「手札アーカイブ→直後アーカイブからBloom」コンボ破棄か判定 */
function isArchiveBloomDiscardRequest(engine, idx, req) {
  if (!req) return false;
  if (req.discardForArchiveBloom) return true;
  const srcNum = req.sourceNumber || req.sourceMeta?.cardNumber;
  if (!srcNum) return false;
  const p = engine.state.players[idx];
  if (p?.oshi && p.oshi.number === srcNum) {
    const spText = (p.oshi.oshiSkills || []).map((s) => s.text || '').join('\n');
    if (/手札.*アーカイブ/.test(spText) && /アーカイブ.*Bloom/.test(spText)) return true;
  }
  return false;
}

/**
 * 「アーカイブに落として即Bloom」コンボ破棄ボーナス。
 * 手札の対応2nd（または1st）を1枚アーカイブに落とすことで、直後のアーカイブBloomでタダ進化＋サポート/装備温存を図る。
 */
function archiveBloomDiscardBonus(engine, idx, card, req, selectedCards = []) {
  if (!card || card.kind !== 'holomen' || !isArchiveBloomDiscardRequest(engine, idx, req)) return 0;
  const p = engine.state.players[idx];
  const rank = BLOOM_LEVEL_RANK[card.bloomLevel] ?? 0;
  if (rank <= 0) return 0;
  const picked = (selectedCards || []).filter((c) => c?.kind === 'holomen');
  // 既に選択中カードの中に同じか上位の「今アーカイブBloom可能なカード」があれば、
  // 1回蘇生枠（蘇るオリー等）を消費し切っているため2枚目は無駄捨てしない
  const stage = engine._stageHolomems(p);
  const canBloomAnyNow = (c) => stage.some((h) => engine._canBloom(h, c, { ownerIdx: idx }));
  if (!canBloomAnyNow(card)) return 0;
  const pickedBestRank = picked.reduce((m, c) => (canBloomAnyNow(c) ? Math.max(m, BLOOM_LEVEL_RANK[c.bloomLevel] ?? 0) : m), -1);
  if (pickedBestRank >= rank) return 0;

  // 既にアーカイブに同ランク以上のBloom可能候補がある対象ホストは除外
  const uncoveredHosts = stage.filter((h) => {
    if (!engine._canBloom(h, card, { ownerIdx: idx })) return false;
    const archHasBetter = (p.archive || []).some((ac) => ac?.kind === 'holomen'
      && engine._canBloom(h, ac, { ownerIdx: idx })
      && (BLOOM_LEVEL_RANK[ac.bloomLevel] ?? 0) >= rank);
    if (archHasBetter) return false;
    const pickedHasBetter = picked.some((pc) => engine._canBloom(h, pc, { ownerIdx: idx })
      && (BLOOM_LEVEL_RANK[pc.bloomLevel] ?? 0) >= rank);
    return !pickedHasBetter;
  });
  if (uncoveredHosts.length === 0) return 0;

  const keep = cardKeepValue(card, engine, idx);
  return rank >= 2 ? keep + 55 : keep + 30;
}

/** 破棄/戻し時の明示的な ai.discardCost 補正（未指定なら 0） */
function explicitDiscardCost(engine, idx, card) {
  if (!card) return 0;
  const p = engine.state.players[idx];
  const def = engine.registry?.get?.(card.number);
  return resolveHint(def?.ai?.discardCost, { engine, idx, player: p, card }) ?? 0;
}

/**
 * エール剥がし元スコア（高 = 剥がしてよい / 相手側なら符号反転して主力から剥がす）。
 * 余剰エール・お休み中・バック・低レベルを優先し、アーツ必要枚数ちょうどのアクティブ前衛（特にセンター）を保護する。
 */
export function scoreCheerSource(engine, viewerIdx, ownerIdx, holomem, pos, cheer = null) {
  if (!holomem) return -Infinity;
  const owner = engine.state.players[ownerIdx];
  const top = holomem.stack[0];
  const arts = top.arts || [];
  const allArts = [...arts, ...engine._higherFormArts(top)];
  const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
  const cheers = holomem.cheers || [];
  const zone = pos?.zone || engine._zoneOf(holomem);
  const isFront = zone === 'center' || zone === 'collab';
  const lvl = top.bloomLevel;

  // 余剰・打点低下判定
  let score = 0;
  const effCheersNow = effectiveCheerCount(engine, holomem, ownerIdx, cheers);
  if (effCheersNow > cap) {
    score += 80 + (effCheersNow - cap) * 15;
  }
  const bestEff = (arr) => {
    const saved = holomem.cheers; holomem.cheers = arr; let d = 0;
    try {
      for (const a of arts) {
        if (canPayCheersPerf(engine, arr, a.cost, holomem, ownerIdx)) d = Math.max(d, engine._artEffectiveDamage(holomem, a, ownerIdx));
      }
    } finally { holomem.cheers = saved; }
    return d;
  };
  const dmgNow = bestEff(cheers);
  const payableCosts = arts.filter((a) => canPayCheersPerf(engine, cheers, a.cost, holomem, ownerIdx)).map((a) => (a.cost || []).length);
  const maxPayableCost = payableCosts.length ? Math.max(...payableCosts) : 0;

  let dmgDrop = 0;
  let breaksNeededColor = false;
  if (cheer && cheers.includes(cheer)) {
    const ci = cheers.indexOf(cheer);
    const without = [...cheers.slice(0, ci), ...cheers.slice(ci + 1)];
    dmgDrop = Math.max(0, dmgNow - bestEff(without));
    const bestArt = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
    if (bestArt && unmetCostFor(engine, without, bestArt.cost, holomem, ownerIdx) > unmetCostFor(engine, cheers, bestArt.cost, holomem, ownerIdx)) {
      breaksNeededColor = true;
    }
  } else if (cheers.length > 0) {
    // 任意1枚を外した時の最良ケース（最悪にならない最小打点低下）
    const drops = cheers.map((_, ci) => {
      const without = [...cheers.slice(0, ci), ...cheers.slice(ci + 1)];
      return Math.max(0, dmgNow - bestEff(without));
    });
    dmgDrop = Math.min(...drops);
  }

  // 攻撃不能（お休み・バック）なら剥がしやすい
  if (holomem.rested) score += 35;
  else if (zone === 'back') score += 20;
  else if (zone === 'collab') score += 2;
  else if (zone === 'center') score -= 30;

  // 成長段階: 育成中1st/2ndの燃料は残し、Debut/Spotを優先して剥がす
  if (lvl === 'Debut' || lvl === 'Spot') score += 12;
  else if (lvl === '2nd') score -= 18;
  else if (lvl === '1st') score -= 6;

  // 余剰エールあり（最大払えるコストより多い）なら剥がしやすい
  if (effCheersNow > maxPayableCost && maxPayableCost > 0 && dmgDrop === 0) score += 25;
  // 確定ダウン間近（相手ターンで落とされそう）なら優先的に救出
  if (ownerIdx === viewerIdx && owner.center === holomem && engine.state.turnPlayer !== ownerIdx) {
    const opp = engine.state.players[1 - ownerIdx];
    const threat = incomingDamageToCenter(engine, opp, 1 - ownerIdx, holomem,
      { extraCheers: opponentExtraCheerProjection(engine, 1 - ownerIdx), includeBackAttackers: true });
    if (threat > 0 && threat >= engine.effectiveHp(holomem) - holomem.damage) score += 45;
  }

  // 剥がすとアーツが撃てなくなる／火力が落ちるなら大幅減点（特にアクティブ前衛！）
  if (dmgDrop > 0) {
    score -= (isFront && !holomem.rested ? 40 : 12) + Math.min(50, dmgDrop * 0.45);
  } else if (breaksNeededColor && effCheersNow <= cap) {
    score -= (zone === 'center' && !holomem.rested ? 18 : 8);
  }
  return ownerIdx === viewerIdx ? score : -score;
}

/**
 * エール付け替え先スコア（高 = 付けたい先 / 相手側なら符号反転して弱い・余剰先へ押し付ける）。
 */
function scoreCheerTargetHost(engine, viewerIdx, ownerIdx, holomem, pos) {
  if (!holomem) return -Infinity;
  const top = holomem.stack[0];
  const arts = top.arts || [];
  const includeHandOwner = ownerIdx === viewerIdx;
  const allArts = [...arts, ...knownHigherFormArtsFor(engine, holomem, ownerIdx, { includeHand: includeHandOwner })];
  const cap = effectiveCheerCapFor(engine, holomem, ownerIdx, [], { includeHand: includeHandOwner });
  const cheers = holomem.cheers || [];
  const effCheersNow = effectiveCheerCount(engine, holomem, ownerIdx, cheers);
  const thrInfo = ownerIdx === viewerIdx
    ? cheerThresholdStepInfo(engine, holomem, cheers, [...cheers, { kind: 'cheer', color: top.color }], ownerIdx, allArts)
    : { advanced: false, bonus: 0, justReached: false };
  const zone = pos?.zone || engine._zoneOf(holomem);
  const val = holomenValue(top);
  let score = 10 + val * 0.04;
  if (effCheersNow >= cap && cap > 0 && !thrInfo.advanced) {
    score -= 80 + (effCheersNow - cap) * 15;
  } else if (effCheersNow < cap) {
    score += 18;
    const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
    if (big && effCheersNow < (big.cost || []).length) score += 12;
  }
  if (thrInfo.advanced) {
    score += thrInfo.justReached ? 32 : 20;
  }
  const inPerf = ownerIdx === viewerIdx && engine.state.step === 'performance';
  const alreadyAttacked = inPerf && (holomem._artsUsedTurn === engine.state.turn || !!engine.state.perfUsed?.[zone]);
  if (zone === 'center') score += (holomem.rested || alreadyAttacked) ? 8 : 25;
  else if (zone === 'collab') {
    // パフォーマンス中に既に攻撃済みのコラボは次ターンお休みになるため送り先優先度を大きく下げる
    score += alreadyAttacked ? -18 : holomem.rested ? 2 : 15;
  } else if (zone === 'back') {
    score += top.bloomLevel === '2nd' ? 14 : top.bloomLevel === '1st' ? 10 : 2;
  }
  if (!alreadyAttacked && effCheersNow < cap && arts.some((a) => !canPayCheersPerf(engine, cheers, a.cost, holomem, ownerIdx) && (a.cost || []).length === effCheersNow + 1)) {
    score += 18; // あと1枚でアーツ起動
  }
  if (ownerIdx !== viewerIdx) {
    let oppScore = -score;
    const viewer = engine.state.players[viewerIdx];
    const perCheerSpSk = !viewer?.usedSpOshiSkillThisGame
      ? (viewer?.oshi?.oshiSkills || []).find((sk) => sk.sp && /エール1枚につき[、,\s]*特殊ダメージ\s*([0-9０-９]+)/.test(sk.text || ''))
      : null;
    if (perCheerSpSk) {
      const m = perCheerSpSk.text.match(/エール1枚につき[、,\s]*特殊ダメージ\s*([0-9０-９]+)/);
      const perCheer = toIntJa(m[1]);
      const rem = Math.max(0, engine.effectiveHp(holomem) - (holomem.damage || 0));
      const chCnt = engine._cheerCountValue ? engine._cheerCountValue(holomem, ownerIdx) : cheers.length;
      if (rem > 0 && chCnt * perCheer < rem && (chCnt + 2) * perCheer >= rem) {
        oppScore += 20;
      }
    }
    return oppScore;
  }
  return score;
}

/**
 * アーツ後・任意エール移動（intent: 'cheerTransfer'）で、もう1枚 card を srcHost → destHost へ渡すべきかのスコア。
 *   - 受け手が今ターン未攻撃の前衛なら打点増/コスト解放が続く限り正値（上限到達・オーバーキルで停止）
 *   - 受け手が既に攻撃済みコラボ（次ターンお休み）なら負値（渡さない）
 *   - 自分がコラボ（次ターンお休み）または確定ダウン寸前で受け手が次ターン生存センター/バックなら適切に退避
 */
function scoreCheerTransferCard(engine, idx, srcHost, srcPos, destHost, destPos, card, pickedValues = []) {
  if (!srcHost || !destHost || !card) return -10;
  const opp = engine.state.players[1 - idx];
  const oppIdx = 1 - idx;
  const srcZone = srcPos?.zone || engine._zoneOf(srcHost);
  const destZone = destPos?.zone || engine._zoneOf(destHost);
  const destCheers = destHost.cheers || [];
  const srcCheers = srcHost.cheers || [];
  const destCountBefore = effectiveCheerCount(engine, destHost, idx, [...destCheers, ...pickedValues]);
  const srcRemainAfter = srcCheers.length - pickedValues.length - 1;

  const destArts = destHost.stack[0].arts || [];
  const destHigher = engine._higherFormArts(destHost.stack[0]);
  const destAllArts = [...destArts, ...destHigher];
  const destCap = effectiveCheerCapFor(engine, destHost, idx, destHigher);
  const srcHigher = engine._higherFormArts(srcHost.stack[0]);
  const srcArts = srcHost.stack[0].arts || [];
  const srcCap = effectiveCheerCapFor(engine, srcHost, idx, srcHigher);

  const destAlreadyAttacked = destHost._artsUsedTurn === engine.state.turn || !!engine.state.perfUsed?.[destZone];
  const destCanAttackNow = engine.state.step === 'performance'
    && (destZone === 'center' || destZone === 'collab')
    && !destHost.rested
    && !destAlreadyAttacked;

  const simBefore = [...destCheers, ...pickedValues];
  const simAfter = [...simBefore, card];
  const destThr = cheerThresholdStepInfo(engine, destHost, simBefore, simAfter, idx, destAllArts);
  const dmgBefore = bestArtDmgWithCheers(engine, destHost, pickedValues, idx, opp?.center?.stack?.[0]?.color);
  const dmgAfter = bestArtDmgWithCheers(engine, destHost, [...pickedValues, card], idx, opp?.center?.stack?.[0]?.color);
  const dmgGain = dmgAfter - dmgBefore;

  if (destCanAttackNow) {
    // 既に全前衛をワンパンできるなら無理に過剰譲渡しない
    const maxOppFrontRem = Math.max(
      opp?.center ? Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage) : 0,
      opp?.collab ? Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage) : 0,
    );
    if (dmgBefore > 0 && maxOppFrontRem > 0 && dmgBefore >= maxOppFrontRem && !destThr.advanced) return -12;
    if (dmgGain > 0) return 25 + Math.min(40, dmgGain * 0.5) + (destThr.justReached ? 18 : 0);
    if (destThr.advanced) return 22 + Math.min(30, destThr.bonus * 0.6);
    if (destCountBefore < destCap) {
      const unlocks = destArts.some((a) => !canPayCheersPerf(engine, simBefore, a.cost, destHost, idx) && canPayCheersPerf(engine, simAfter, a.cost, destHost, idx));
      return unlocks ? 32 : 18;
    }
    return -15;
  }

  // 受け手は既に攻撃済み、またはバック/お休み中
  if (destZone === 'collab') {
    // 次ターンお休みになるコラボへアクティブ/バックから渡すのは悪手
    if (srcZone === 'center' || srcZone === 'back') return -30;
    return -10;
  }

  const oppExtra = opponentExtraCheerProjection(engine, oppIdx);
  const srcDoomed = srcZone === 'center'
    && incomingDamageToCenter(engine, opp, oppIdx, srcHost, { extraCheers: oppExtra, includeBackAttackers: true })
      >= Math.max(0, engine.effectiveHp(srcHost) - srcHost.damage);
  const destDoomed = destZone === 'center'
    && incomingDamageToCenter(engine, opp, oppIdx, destHost, { extraCheers: oppExtra, includeBackAttackers: true })
      >= Math.max(0, engine.effectiveHp(destHost) - destHost.damage);

  if (srcZone === 'collab' || srcDoomed) {
    if (destDoomed && destZone !== srcZone) return -25;
    if (destThr.advanced) return 22 + Math.min(20, destThr.bonus * 0.4);
    if (destCountBefore < destCap) return 18;
    if (dmgGain > 0) return destCountBefore < Math.max(destCap + 2, 5) ? 14 : -10;
    return -12;
  }

  // 自分が健全なセンター（次ターンも殴る）で受け手が攻撃済み/バックなら、余剰分のみ渡す
  const srcBeforeLoss = bestArtDmgWithCheers(engine, srcHost, [], idx, opp?.center?.stack?.[0]?.color);
  const remainingSrcCheers = srcCheers.filter((c) => c !== card && !pickedValues.includes(c));
  const saved = srcHost.cheers;
  let srcAfterDmg = 0;
  try {
    srcHost.cheers = remainingSrcCheers;
    for (const sa of srcArts) {
      if (canPayCheersPerf(engine, remainingSrcCheers, sa.cost, srcHost, idx)) {
        srcAfterDmg = Math.max(srcAfterDmg, engine._artEffectiveDamage(srcHost, sa, idx, opp?.center?.stack?.[0]?.color));
      }
    }
  } finally {
    srcHost.cheers = saved;
  }
  if (srcRemainAfter < srcCap || srcAfterDmg < srcBeforeLoss) return -18;
  return destCountBefore < destCap ? 12 : -18;
}

/** request.sourceHolomemUid / sourceHolomemPos からライブホロメンを解決 */
function resolveSourceHolomem(engine, ownerIdx, req) {
  const p = engine.state.players[ownerIdx];
  if (!p) return null;
  if (req?.sourceHolomemUid != null) {
    const found = engine._stageHolomems(p).find((h) => h.uid === req.sourceHolomemUid);
    if (found) return found;
  }
  if (req?.sourceHolomemPos) {
    return engine._holomemAt(p, req.sourceHolomemPos) || null;
  }
  return null;
}

/** 副作用なしで実効特殊ダメージを算出（layers.js / context.js dealSpecialDamage と完全一致） */
function previewSpecialDamage(engine, viewerIdx, sourceHolomem, sourceIsOshi, sourceCard, targetEntry, baseAmount) {
  let total = Number(baseAmount) || 0;
  if (sourceHolomem) {
    total += engine.effects.specialDamageBonus(sourceHolomem, targetEntry, viewerIdx);
  } else if (sourceIsOshi) {
    total += engine.effects.specialDamageBonusForOshi(targetEntry, viewerIdx, sourceCard);
  }
  const holomem = targetEntry.holomem;
  const zone = targetEntry.pos?.zone || engine._zoneOf(holomem);
  const noReduce = !!engine.effects?.hasNoReduceModifier?.(sourceHolomem || null, viewerIdx, holomem, 'special');
  const imm = engine.effects.damageImmuneInfo(holomem, zone, 'special', sourceHolomem || null);
  if (imm.immune && !(noReduce && imm.ignoreByNoReduce)) return 0;
  const thr = engine.effects.isBlockedBySingleHitThreshold(holomem, total, zone, 'special', sourceHolomem || null);
  if (thr.blocked && !noReduce) return 0;
  let delta = engine.effects.damageReceivedDelta(holomem, zone, 'special', sourceHolomem || null);
  if (noReduce && delta < 0) delta = 0;
  return Math.max(0, total + delta);
}

/** 特殊ダメージ対象選択スコア（実効特殊ダメージ・確定KO・Buzz・noLifeOnDown・同ターン追撃リーサル） */
function scoreSpecialDamageTarget(engine, viewerIdx, req, opt) {
  const { holomem, pos } = opt.value;
  const p = engine.state.players[viewerIdx];
  const opp = engine.state.players[1 - viewerIdx];
  const side = opt.side || req.side || 'opp';
  const srcH = resolveSourceHolomem(engine, viewerIdx, req);
  const srcCard = req.sourceIsOshi ? p.oshi : (srcH?.stack?.[0] || (req.sourceNumber ? { number: req.sourceNumber } : null));
  const targetEntry = { pos, holomem, top: holomem.stack[0] };
  const baseAmount = req.specialAmountByPos?.[`${pos.zone}:${pos.index ?? 0}`] ?? req.specialAmount ?? 0;
  const effDmg = previewSpecialDamage(engine, viewerIdx, srcH, !!req.sourceIsOshi, srcCard, targetEntry, baseAmount);
  const remain = Math.max(0, engine.effectiveHp(holomem) - (holomem.damage || 0));
  const cheers = (holomem.cheers || []).length;
  const lifeLoss = expectedLifeLoss(engine, holomem);
  const top = holomem.stack[0];
  const stageBonus = top.bloomLevel === '2nd' ? 24 : top.bloomLevel === '1st' ? 14 : 6;

  // 自陣への特殊ダメージ（hBP10-003等）は被害最小化
  if (side === 'self') {
    if (effDmg <= 0) return 20;
    if (remain > 0 && effDmg >= remain) return -(200 + lifeLoss * 120 + cheers * 20 + stageBonus);
    return -(effDmg * 0.8 + cheers * 8 + stageBonus * 0.3);
  }
  if (effDmg <= 0) return 0.5;

  const isNoLife = !!req.noLifeOnDown || lifeLoss <= 0;
  let followUpReach = 0;
  let teamMaxSingleReach = 0;
  const targetColor = top.color;
  const bestVsTarget = (fh) => {
    let best = 0;
    for (const a of (fh.stack[0].arts || [])) {
      if (canPayCheersPerf(engine, fh.cheers, a.cost, fh, viewerIdx)) {
        best = Math.max(best, engine._artEffectiveDamage(fh, a, viewerIdx, targetColor, holomem));
      }
    }
    return best;
  };
  for (const fz of ['center', 'collab']) {
    const fh = p[fz];
    if (!fh) continue;
    const d = bestVsTarget(fh);
    if (d > teamMaxSingleReach) teamMaxSingleReach = d;
    if ((pos.zone === 'center' || pos.zone === 'collab') && !fh.rested && !engine.state.perfUsed?.[fz] && fh._artsUsedTurn !== engine.state.turn) {
      followUpReach += d;
    }
  }
  if (req.pendingArtTargetPos && req.pendingArtTargetPos.zone === pos.zone && (req.pendingArtTargetPos.index ?? 0) === (pos.index ?? 0)) {
    followUpReach += Number(req.pendingArtDmg) || 0;
  }

  // ① 確定KO
  if (remain > 0 && effDmg >= remain) {
    if (!isNoLife) {
      const koBase = lifeLoss >= 2 ? 320 + (lifeLoss - 2) * 100 : 190;
      let s = koBase + cheers * 18 + stageBonus + maxArtDmg(top) * 0.15;
      if (pos.zone === 'center') {
        s += 12;
        if (hasActiveCenterLifeBonus(engine, viewerIdx, srcH)) {
          s += 130 + (opp.life.length <= lifeLoss + 1 ? 120 : 0);
        }
      } else if (pos.zone === 'collab') s += 6;
      if (opp.life.length <= lifeLoss) s += 200;
      if (oppGainsOnDown(engine, holomem)) s -= 14;
      return s;
    }
    let s = 95 + cheers * 18 + stageBonus + maxArtDmg(top) * 0.12;
    if (pos.zone === 'center') s += 10;
    else if (pos.zone === 'collab') s += 5;
    if ((pos.zone === 'center' || pos.zone === 'collab') && followUpReach >= remain) {
      s -= 35; // ライフ奪取できる自前衛で既に倒せる別対象との役割分担
    }
    return s;
  }

  // ② 同ターン追撃リーサル圏内化
  if (followUpReach > 0 && followUpReach < remain && followUpReach + effDmg >= remain) {
    const comboBase = !isNoLife && lifeLoss >= 2 ? 155 : !isNoLife ? 135 : 125;
    return comboBase + effDmg * 0.6 + cheers * 10 + stageBonus * 0.5 + (pos.zone === 'center' ? 12 : 0);
  }

  // ③ 非KO時の削り優先度（実効ダメージ＋投資エール主力＋次ターンKO圏内化・無エール高HP壁は抑える）
  let s = effDmg * 0.8 + cheers * 12 + stageBonus * 0.8;
  if (pos.zone === 'center') s += 10;
  else if (pos.zone === 'collab') s += 4;
  if (teamMaxSingleReach > 0 && remain - effDmg <= teamMaxSingleReach) s += 22;
  if (cheers === 0 && remain > 120) s -= 18;
  s -= Math.max(0, remain - effDmg) * 0.12;
  return s;
}

/** 誘発推しスキル確認（onDownOshiSkill 等）の SP 温存ガード */
function scoreOshiSkillConfirm(engine, idx, p, req, sourceDef) {
  const skillObj = req.oshiSkillKey && sourceDef?.[req.oshiSkillKey];
  const skillDef = Array.isArray(skillObj)
    ? (skillObj.find((s) => s && (s.title === req.title || s.name === req.sourceMeta?.skillName)) || skillObj[0])
    : skillObj;
  const explicitCv = resolveHint(
    skillDef?.ai?.confirmValue ?? sourceDef?.ai?.confirmValue,
    { engine, idx, player: p, opp: engine.state.players[1 - idx], request: req },
  );
  if (explicitCv != null) return explicitCv;
  const effCost = Number(req.oshiSkillCost) || 0;
  if (!req.isSpOshiSkill && effCost > 0) {
    const opp = engine.state.players[1 - idx];
    // 反応型の特殊ダメージ推しスキルが確定KO／リーサルを生むなら、SP温存ガードより優先して発動する
    if (req.oshiSkillKey === 'onSpecialDamageDealtOshiSkill' && opp) {
      const skText = (p.oshi?.oshiSkills || []).filter((sk) => !sk.sp).map((sk) => sk.text || '').join(' ');
      const spM = skText.match(/特殊ダメージ\s*([0-9０-９]+)/);
      const amt = spM ? toIntJa(spM[1]) : 0;
      if (amt > 0) {
        const bothFront = /センターホロメンとコラボホロメン/.test(skText);
        const cands = [];
        if (opp.center) cands.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
        if (opp.collab) cands.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
        let koLife = 0;
        let maxSingleKO = 0;
        for (const te of cands) {
          const rem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
          const eff = previewSpecialDamage(engine, idx, null, true, p.oshi, te, amt);
          if (rem > 0 && eff >= rem) {
            const ll = expectedLifeLoss(engine, te.holomem, 1 - idx);
            if (bothFront) koLife += ll;
            else maxSingleKO = Math.max(maxSingleKO, ll);
          }
        }
        const totalKoLife = bothFront ? koLife : maxSingleKO;
        if (totalKoLife > 0) {
          if (opp.life.length <= totalKoLife) return 200;
          return 75 + Math.max(0, totalKoLife - 1) * 30;
        }
      }
    }
    const spSkill = (p.oshi?.oshiSkills || []).find((sk) => sk.sp);
    const spUnusable = isCheerDeckRampSpUnusable(engine, p);
    const spCostNum = spSkill && !p.usedSpOshiSkillThisGame && !spUnusable
      ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
      : 0;
    if (spCostNum > 0 && p.holoPower.length - effCost < spCostNum) {
      return -18;
    }
  }
  return 10;
}

/** 反応型エール破棄推しスキル（onCheerArchivedBatchOshiSkill / onCheerArchivedOshiSkill）の期待特殊ダメージ価値 */
function reactiveCheerArchiveOshiValue(engine, idx, p, opp, srcH, archivedEffCount, req) {
  if (!p?.oshi || archivedEffCount <= 0 || !srcH) return { score: 0, ko: false, dmg: 0 };
  const odef = engine.registry?.get?.(p.oshi.number);
  const batchOd = odef?.onCheerArchivedBatchOshiSkill;
  const singleOd = !batchOd ? odef?.onCheerArchivedOshiSkill : null;
  const od = batchOd || singleOd;
  if (!od) return { score: 0, ko: false, dmg: 0 };
  const used = od.sp ? p.usedSpOshiSkillThisGame : (p.usedOshiSkillThisTurn >= engine._oshiSkillCap(idx));
  if (used || (p.holoPower?.length || 0) < (od.cost || 0)) return { score: 0, ko: false, dmg: 0 };
  const info = batchOd ? { count: archivedEffCount, source: srcH } : { source: srcH, cheer: srcH.cheers?.[0] };
  if (od.canUse && !od.canUse(engine, idx, info)) return { score: 0, ko: false, dmg: 0 };

  const skText = (p.oshi.oshiSkills || [])
    .filter((sk) => !!sk.sp === !!od.sp)
    .map((sk) => sk.text || '').join(' ');
  const perM = skText.match(/アーカイブしたエール1枚につき[、,\s]*特殊ダメージ\s*([0-9０-９]+)/);
  const fixM = !perM ? skText.match(/特殊ダメージ\s*([0-9０-９]+)/) : null;
  const totalDmg = perM ? toIntJa(perM[1]) * archivedEffCount : (fixM ? toIntJa(fixM[1]) : 0);
  if (totalDmg <= 0) return { score: 15, ko: false, dmg: 0 };

  const targets = [];
  if (opp?.center) targets.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
  if (opp?.collab) targets.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
  if (targets.length === 0) return { score: 0, ko: false, dmg: 0 };

  let bestScore = 0;
  let anyKO = false;
  let bestEffDmg = 0;
  for (const te of targets) {
    const effDmg = previewSpecialDamage(engine, idx, null, true, p.oshi, te, totalDmg);
    if (effDmg > bestEffDmg) bestEffDmg = effDmg;
    let rem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
    if (req?.pendingArtTargetPos && req.pendingArtTargetPos.zone === te.pos.zone && (req.pendingArtTargetPos.index ?? 0) === (te.pos.index ?? 0)) {
      rem = Math.max(0, rem - (Number(req.pendingArtDmg) || 0));
    }
    const lifeLoss = expectedLifeLoss(engine, te.holomem, 1 - idx);
    if (rem > 0 && effDmg >= rem) {
      anyKO = true;
      const s = lifeLoss >= 2 ? 95 : 70;
      if (s > bestScore) bestScore = s;
    } else {
      const s = Math.min(40, Math.round(effDmg * 0.45));
      if (s > bestScore) bestScore = s;
    }
  }
  return { score: bestScore, ko: anyKO, dmg: bestEffDmg };
}

/** 任意コスト確認（condMet === false 防止 ＆ costReward リターン連動評価） */
function scoreOptionalCostConfirm(engine, idx, p, opp, req, sourceDef) {
  if (req.condMet === false) return -50;
  const cr = req.costReward;
  if (!cr) {
    const cv = resolveHint(sourceDef?.ai?.confirmValue, { engine, idx, player: p, opp, request: req });
    return cv != null ? cv : 10;
  }
  if (cr.reduceOppLife) {
    return 120;
  }
  if (cr.specialDmgEach) {
    const oppIdx = 1 - idx;
    const pool = [];
    const addIfOk = (zone, index, h) => {
      if (!h) return;
      if (cr.excludeLevel && engine._hasBloomLevel(h, cr.excludeLevel)) return;
      pool.push({ pos: { zone, index }, holomem: h, top: h.stack[0] });
    };
    addIfOk('center', 0, opp?.center);
    addIfOk('collab', 0, opp?.collab);
    (opp?.back || []).forEach((b, bi) => addIfOk('back', bi, b));
    if (pool.length === 0) return -50;
    const srcH = resolveSourceHolomem(engine, idx, req) || p.center;
    const srcCard = srcH?.stack?.[0] || null;
    const vals = pool.map((te) => {
      const eff = previewSpecialDamage(engine, idx, srcH, false, srcCard, te, cr.specialDmgEach);
      const rem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
      if (rem > 0 && eff >= rem) return 55 + expectedLifeLoss(engine, te.holomem, oppIdx) * 20;
      return eff * 0.25;
    }).sort((a, b) => b - a);
    const takeN = Math.max(1, Number(cr.specialDmgTargets) || 1);
    return Math.round(vals.slice(0, takeN).reduce((s, x) => s + x, 0));
  }
  if (cr.bonusArtDmgPerCard) {
    const t = req.pendingArtTargetPos ? engine._targetHolomem(opp, req.pendingArtTargetPos) : opp?.center;
    const baseDmg = Number(req.pendingArtDmg) || 0;
    const rem = t ? Math.max(0, engine.effectiveHp(t) - (t.damage || 0)) : 0;
    if (rem > 0 && baseDmg >= rem) return -40; // 既に素点でKO可能なら温存
    const maxExtra = Math.max(1, Number(req.costMax || req.costMin) || 1) * Number(cr.bonusArtDmgPerCard);
    if (rem > 0 && baseDmg < rem && baseDmg + maxExtra >= rem) {
      return 85 + Math.max(0, expectedLifeLoss(engine, t, 1 - idx) - 1) * 25;
    }
    return 25;
  }
  if (cr.drawCards) {
    if ((p.deck?.length || 0) <= 2) return -40;
    return 20 + Number(cr.drawCards) * 10;
  }
  return 10;
}

/** 任意エール破棄コスト（payCost optional selfCheer/stageCheer 等）の攻撃維持・ドロー・反応SP連動評価 */
function scoreOptionalCheerCost(engine, idx, p, opp, req, sourceDef) {
  if (req.condMet === false) return -50;
  const explicitCv = resolveHint(
    sourceDef?.ai?.confirmValue,
    { engine, idx, player: p, opp, request: req },
  );
  if (explicitCv != null) return explicitCv;
  const costCount = Math.max(1, Number(req.cheerCostCount) || 1);
  const srcH = resolveSourceHolomem(engine, idx, req) || (req.cheerCostType === 'selfCheer' ? p.center : null);
  const srcCard = srcH?.stack?.[0] || null;
  const selfCheers = srcH ? (srcH.cheers || []).length : 0;

  // 主力アーツ必要エール数（現エールで払える最大コスト）
  let mainArtNeed = 0;
  if (srcH && srcCard) {
    const payable = (srcCard.arts || []).filter((a) => canPayCheersPerf(engine, srcH.cheers, a.cost, srcH, idx));
    if (payable.length > 0) {
      mainArtNeed = Math.max(...payable.map((a) => (a.cost || []).length));
    } else if ((srcCard.arts || []).length > 0) {
      mainArtNeed = Math.min(...(srcCard.arts || []).map((a) => (a.cost || []).length));
    }
  }

  let hasSurplus = false;
  if (req.cheerCostType === 'stageCheer') {
    const stage = engine._stageHolomems(p);
    let surplusCount = 0;
    for (const h of stage) {
      const cap = effectiveCheerCapFor(engine, h, idx, null, { includeHand: true });
      const effCnt = effectiveCheerCount(engine, h, idx, h.cheers);
      if (effCnt > cap) surplusCount += effCnt - cap;
      else if (h.rested && (h.cheers || []).length > 0 && h !== p.center) surplusCount += 1;
    }
    hasSurplus = surplusCount >= costCount;
  } else {
    hasSurplus = srcH != null && selfCheers - costCount >= mainArtNeed;
  }

  // 自前衛が次ターン相手打点で倒されるなら、道連れ前にエールをダメージへ変換
  // エール山枯渇時は仮想上振れ(oneStepHigherForm+oppExtra)で誤って確定ダウン扱いしないよう現実打点で判定
  const srcZone = srcH ? engine._zoneOf(srcH) : null;
  const cdEmpty = (p.cheerDeck?.length || 0) === 0;
  const srcRemainHp = srcH ? Math.max(0, engine.effectiveHp(srcH) - (srcH.damage || 0)) : 0;
  const srcDoomed = !!(srcH && (srcZone === 'center' || srcZone === 'collab') && (
    cdEmpty
      ? (() => {
        const reach = estimateOppReachDamage(engine, opp, 1 - idx, srcCard, { extraCheers: 1, includeBackAttackers: true });
        return Math.max(reach.maxSingle, reach.maxTurnTotal) >= srcRemainHp;
      })()
      : incomingDamageToCenter(engine, opp, 1 - idx, srcH, {
        extraCheers: opponentExtraCheerProjection(engine, 1 - idx),
        includeBackAttackers: true,
      }) >= srcRemainHp
  ));

  const cr = req.costReward || null;
  const bonusSp = Number(req.bonusSpecialDamage ?? cr?.bonusSpecialDmg) || 0;
  const bonusArt = Number(req.bonusArtsDamage ?? cr?.bonusArtDmgFlat) || 0;
  const titleDrawM = (req.title || '').match(/([0-9０-９]+)\s*枚引/);
  const drawCards = Number(cr?.drawCards) || (titleDrawM ? toIntJa(titleDrawM[1]) : 0);

  // SPバフ中（specialDmgPlus >= 50）等の特大リターンチェック
  if (srcH && bonusSp > 0) {
    const oppEntries = [];
    if (opp.center && !req.backOnlyTarget) oppEntries.push({ pos: { zone: 'center', index: 0 }, holomem: opp.center, top: opp.center.stack[0] });
    if (opp.collab && !req.backOnlyTarget && !req.centerOnlyTarget) oppEntries.push({ pos: { zone: 'collab', index: 0 }, holomem: opp.collab, top: opp.collab.stack[0] });
    if (!req.centerOnlyTarget) {
      (opp.back || []).forEach((b, bi) => {
        if (b) oppEntries.push({ pos: { zone: 'back', index: bi }, holomem: b, top: b.stack[0] });
      });
    }
    let bestScore = null;
    for (const te of oppEntries) {
      const spBonus = engine.effects.specialDamageBonus(srcH, te, idx);
      const effDmg = previewSpecialDamage(engine, idx, srcH, false, srcCard, te, bonusSp);
      const rem = Math.max(0, engine.effectiveHp(te.holomem) - (te.holomem.damage || 0));
      const lifeLoss = expectedLifeLoss(engine, te.holomem, 1 - idx);
      if (rem > 0 && effDmg >= rem) {
        const s = lifeLoss >= 2 ? 95 : 70;
        if (bestScore == null || s > bestScore) bestScore = s;
      } else if (spBonus >= 50 && effDmg >= 50) {
        const s = 85;
        if (bestScore == null || s > bestScore) bestScore = s;
      } else if (req.pendingArtTargetPos && req.pendingArtTargetPos.zone === te.pos.zone && (req.pendingArtTargetPos.index ?? 0) === (te.pos.index ?? 0)) {
        const pDmg = Number(req.pendingArtDmg) || 0;
        if (pDmg > 0 && pDmg < rem && pDmg + effDmg >= rem) {
          const s = lifeLoss >= 2 ? 88 : 65;
          if (bestScore == null || s > bestScore) bestScore = s;
        }
      }
    }
    if (bestScore != null) return bestScore;
  }

  if (bonusArt > 0 && req.pendingArtTargetPos) {
    const t = engine._targetHolomem(opp, req.pendingArtTargetPos);
    if (t) {
      const rem = Math.max(0, engine.effectiveHp(t) - (t.damage || 0));
      const pDmg = Number(req.pendingArtDmg) || 0;
      const lifeLoss = expectedLifeLoss(engine, t, 1 - idx);
      const centerBonus = req.pendingArtTargetPos.zone === 'center' && hasActiveCenterLifeBonus(engine, idx, srcH) ? 1 : 0;
      const nextGap = (() => {
        if (!srcH || costCount < 5 || hasSurplus) return 0;
        let paid = 0;
        const remaining = srcH.cheers.filter((cheer) => {
          if (paid >= costCount || (cr?.cheerCostColor && !engine._cheerEffectiveColors(srcH, cheer, idx).has(cr.cheerCostColor))) return true;
          paid++;
          return false;
        });
        const nextAttackers = [p.center, ...p.back].filter((h) => h && !h.rested && !h.faceDown && !(h === srcH && srcDoomed));
        return Math.min(Infinity, ...nextAttackers.map((h) => attackCheerGap(engine, idx, h, h === srcH ? remaining : h.cheers)));
      })();
      if (rem > 0 && pDmg >= rem) {
        return -45; // 素点・特攻のみで既に確定KOできるなら重い任意エール破棄を回避（オーバーキル防止）
      }
      if (pDmg < rem && pDmg + bonusArt >= rem) {
        const finishes = opp.life.length <= lifeLoss + centerBonus;
        if (!finishes && costCount >= 5 && !srcDoomed && !hasSurplus && engine.state.step === 'performance') {
          const otherZone = srcH === p.center ? 'collab' : 'center';
          const followUp = engine._performanceActions().some((o) => o.kind === 'art' && o.zone === otherZone
            && o.target.zone === req.pendingArtTargetPos.zone && o.target.index === req.pendingArtTargetPos.index
            && pDmg + o.artMeta.predictedDmg >= rem);
          if (followUp) return -35;
        }
        return 95 + Math.max(0, lifeLoss - 1) * 25 + (finishes ? 100 : 0);
      }
      // 非KOでも重い破棄（>=5枚）は大打点＋次ターンKO圏内化または撤退前のみ許容
      if (costCount >= 5) {
        if (srcDoomed && bonusArt >= 40) return 55;
        if (bonusArt >= 80 && rem - (pDmg + bonusArt) <= 100) return nextGap <= 1 ? 28 : 8;
        return -18;
      }
    }
  }

  // ドロー報酬 ＆ 反応型推しスキル（onCheerArchivedBatchOshiSkill 等）の合算評価
  const effArchivedCount = srcH
    ? (srcH.cheers || []).slice(0, costCount).reduce((s, c) => s + effectiveCheerMult(engine, srcH, idx, c), 0)
    : costCount;
  const reactInfo = reactiveCheerArchiveOshiValue(engine, idx, p, opp, srcH, effArchivedCount, req);
  let drawVal = 0;
  if (drawCards > 0) {
    const deckLen = p.deck?.length || 0;
    if (deckLen <= drawCards + 1) drawVal = -45;
    else if (deckLen <= drawCards + 2) drawVal = -18;
    else {
      drawVal = Math.min(drawCards, Math.max(0, deckLen - 1)) * 14 + Math.max(0, 5 - (p.hand?.length || 0)) * 3;
      if ((p.hand?.length || 0) >= 6) drawVal -= 18;
    }
  }
  if (drawCards > 0 || reactInfo.score > 0) {
    const inActiveArt = engine.state.step === 'performance';
    const recoverRe = /アーカイブ[^。]*エール[^。]*(送|付|つけ)/;
    const hasArchiveRecover = !!(p.oshi && recoverRe.test(
      (p.oshi.oshiStageText || '') + (p.oshi.oshiSkills || []).map((sk) => sk.text || '').join(' '),
    )) || (p.hand || []).some((hc) => hc?.kind === 'holomen' && (hc.keywords || []).some((kw) => /ブルーム/.test(kw.subtype || '') && recoverRe.test(kw.text || '')));
    const otherReady = engine._stageHolomems(p).some((h) => h !== srcH && !h.rested
      && (h.stack[0].arts || []).some((a) => canPayCheersPerf(engine, h.cheers, a.cost, h, idx)));
    const strandedPenalty = (!hasSurplus && !srcDoomed && !hasArchiveRecover && !otherReady && costCount >= 3 && (cdEmpty || (p.hand?.length || 0) >= 3))
      ? (cdEmpty ? 40 : 14)
      : 0;
    const cheerOpportunityCost = (hasSurplus || srcDoomed)
      ? 0
      : Math.max(4, costCount * (hasArchiveRecover ? 6 : 10) - (inActiveArt ? 4 : 0)) + strandedPenalty;
    const total = drawVal + reactInfo.score - cheerOpportunityCost;
    if (reactInfo.ko) return Math.max(total, reactInfo.score);
    if (total !== 0) return total;
  }

  if (hasSurplus) return bonusSp > 0 || bonusArt > 0 ? 45 : 30;
  if (srcDoomed) return bonusSp > 0 || bonusArt > 0 ? 45 : 30;
  return -15;
}

/** 任意破棄（手札アイテム破棄・エール破棄等）で得られる打点加算リターン（KO到達で大幅プラス／過剰破棄は負値停止） */
function scoreOptionalDiscardCardForReward(engine, idx, p, opp, req, card, pickedValues = [], ms = null) {
  const srcH = resolveSourceHolomem(engine, idx, req) || (engine.state.step === 'performance' ? (p.center || null) : null);
  let bonusPerCard = Number(req.costReward?.bonusArtDmgPerCard) || 0;
  let respectMult = !!req.costReward?.respectCheerMultiplier;
  let isCheerCost = !!req.costReward?.isCheerCost || card?.kind === 'cheer';
  if (bonusPerCard <= 0 && req.title) {
    const tm = req.title.match(/アーツ[+＋]\s*([0-9０-９]+)/);
    if (tm) bonusPerCard = toIntJa(tm[1]);
    if (/エール/.test(req.title) && card?.kind === 'cheer') {
      respectMult = true;
      isCheerCost = true;
    }
  }
  if (bonusPerCard <= 0 && srcH) {
    for (const a of (srcH.stack[0]?.arts || [])) {
      const m = (a.text || '').match(/アーカイブした[^。]*?1枚につき[^。]*?アーツ[+＋]\s*([0-9０-９]+)/);
      if (m) {
        bonusPerCard = toIntJa(m[1]);
        if (/エール/.test(a.text || '') && card?.kind === 'cheer') respectMult = true;
        break;
      }
    }
  }
  if (bonusPerCard <= 0) return 0;

  const weightOf = (c) => (isCheerCost && respectMult && srcH
    ? effectiveCheerMult(engine, srcH, idx, c)
    : 1);
  const pickedWeight = (pickedValues || []).reduce((s, c) => s + weightOf(c), 0);
  const thisWeight = weightOf(card);
  const deltaDmg = thisWeight * bonusPerCard;

  const tPos = req.pendingArtTargetPos || { zone: 'center', index: 0 };
  const target = engine._targetHolomem(opp, tPos) || opp?.center;
  let baseArtDmg = Number(req.pendingArtDmg);
  if (!Number.isFinite(baseArtDmg) && srcH) {
    const art = (srcH.stack[0]?.arts || []).find((a) => /アーツ[+＋]/.test(a.text || '')) || srcH.stack[0]?.arts?.[0];
    if (art) baseArtDmg = engine._artEffectiveDamage(srcH, art, idx, target?.stack?.[0]?.color, target);
  }
  if (!Number.isFinite(baseArtDmg)) baseArtDmg = 0;

  const targetRem = target ? Math.max(0, engine.effectiveHp(target) - (target.damage || 0)) : 0;
  const currDmg = baseArtDmg + pickedWeight * bonusPerCard;
  const nextDmg = currDmg + deltaDmg;
  const lifeLoss = target ? expectedLifeLoss(engine, target, 1 - idx) : 1;

  // 既にKOライン到達済みなら過剰破棄を厳禁（confirm / skip でピタリ止める）
  if (targetRem > 0 && currDmg >= targetRem) {
    return -60;
  }

  // 反応型エール破棄推しスキル（hSD11-001 等）の追加ダメージも加味
  const reactInfo = (isCheerCost && srcH)
    ? reactiveCheerArchiveOshiValue(engine, idx, p, opp, srcH, thisWeight, req)
    : { score: 0, ko: false, dmg: 0 };

  // この1枚で新たに確定KOライン到達！
  if (targetRem > 0 && nextDmg >= targetRem) {
    return 155 + lifeLoss * 25 + (reactInfo.ko ? 15 : 0);
  }

  // 複数枚選択（max 残り）を併用すれば確定KOラインに届くケース
  if (targetRem > 0 && ms && ms.max > (pickedValues?.length || 0) + 1) {
    const remSlots = ms.max - (pickedValues?.length || 0);
    const maxPerCard = isCheerCost && respectMult ? Math.max(thisWeight, 1) * bonusPerCard : bonusPerCard;
    if (currDmg + remSlots * maxPerCard >= targetRem) {
      return 125 + Math.min(40, deltaDmg * 0.45) + Math.max(0, lifeLoss - 1) * 20;
    }
  }

  // 非KO時の有効打点伸び（エール破棄はコストが軽いため高HP削りでも積極的に変換、手札PC等は stageCount >= 4 等の余剰時）
  if (isCheerCost) {
    return Math.round(deltaDmg * 0.65) + Math.min(24, reactInfo.score);
  }
  return Math.round(deltaDmg * 0.6);
}

/** 特殊ダメージ+N バフ付与対象の汎用採点（!noLifeOnDown & 攻撃/効果発動可能な主力を最優先） */
function scoreSpecialDmgBuffTarget(engine, idx, p, holomem, pos) {
  const top = holomem.stack[0];
  const arts = top.arts || [];
  const lifeArts = arts.filter((a) => /特殊ダメージ/.test(a.text || '') && !/ライフは減らない/.test(a.text || ''));
  const noLifeArts = arts.filter((a) => /特殊ダメージ/.test(a.text || '') && /ライフは減らない/.test(a.text || ''));
  const hasPayableLifeArt = lifeArts.some((a) => canPayCheersPerf(engine, holomem.cheers, a.cost, holomem, idx));
  const hasPayableNoLifeArt = noLifeArts.some((a) => canPayCheersPerf(engine, holomem.cheers, a.cost, holomem, idx));
  const isFrontReady = (pos.zone === 'center' || pos.zone === 'collab') && !holomem.rested;
  const colKws = (top.keywords || []).filter((k) => /コラボ/.test(k.subtype || '') && /特殊ダメージ/.test(k.text || ''));
  const collabNoLife = colKws.length > 0 && colKws.every((k) => /ライフは減らない/.test(k.text || ''));
  const hasUsableCollabSp = pos.zone === 'back' && !holomem.rested && !p.usedCollabThisTurn && !p.collab
    && colKws.length > 0 && collabValueOf(engine, p, top, holomem) > 0;

  let score = -10;
  if (isFrontReady && hasPayableLifeArt) score = 120;
  else if (hasUsableCollabSp && !collabNoLife) score = 95;
  else if (hasUsableCollabSp && collabNoLife) score = 42;
  else if (isFrontReady && hasPayableNoLifeArt) score = 30;
  else if (isFrontReady && lifeArts.length > 0) score = 20;
  else if (lifeArts.length > 0 || noLifeArts.length > 0) score = 5;

  score += holomenValue(top) * 0.04;
  if (pos.zone === 'center') score += 8;
  else if (pos.zone === 'collab') score += 6;
  if (top.bloomLevel === '2nd') score += 12;
  else if (top.bloomLevel === '1st') score += 6;
  return score;
}

/**
 * カード効果内の選択スコア。効果の「意図」(pending.request.intent) を見て、
 * 相手を狙う/自分の利益/自分を失う・得る/捨てる/エール元・先/特殊ダメージ を区別して選ぶ。
 * intent は共通プリミティブ(ctx.chooseCard/chooseHolomem/confirm)が付与（既定: 相手=damage, 自分=benefit,
 * デッキサーチ=gain）。個別カードは intent 引数で上書きできる。
 */
function scoreEffect(engine, idx, pending, out) {
  const req = pending.request || {};
  const kind = req.kind;
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
  const sourceDef = req.sourceNumber ? engine.registry?.get?.(req.sourceNumber) : null;
  // 複数選択(chooseCards): 望ましいカードをトグルで選び、枚数条件を満たしたら確定。
  // intent: gain=価値の高いものを選ぶ / discard・sacrifice・returnToDeck=価値の低い（不要な）ものを選ぶ / cheerSource=余剰・非主力から剥がす。
  if (kind === 'chooseCards') {
    const ms = pending.multiSelect || { min: 0, max: pending.options.length, selected: [] };
    const discard = req.intent === 'discard' || req.intent === 'sacrifice' || req.intent === 'returnToDeck';
    const isCheerSource = req.intent === 'cheerSource';
    const isCheerTransfer = req.intent === 'cheerTransfer';
    const isCheerPick = req.intent === 'cheerPick';
    const srcOwnerIdx = req.side === 'opp' ? 1 - idx : idx;
    const srcOwner = engine.state.players[srcOwnerIdx];
    const byId = new Map(pending.options.map((o) => [o.id, o.value]));
    const pickedValues = ms.selected.map((id) => byId.get(id)).filter((v) => v !== undefined);
    const usedKeys = ms.distinctBy
      ? new Set(pickedValues.map((c) => distinctKeyOf(c, ms.distinctBy)).filter((k) => k !== null && k !== undefined))
      : null;
    const validNow = isMultiSelectionValid(ms, pending.options);
    const needMore = !validNow && (ms.selected.length < ms.min || !!ms.validateSelection);
    const wantOf = (card, optIdx) => {
      if (isCheerTransfer) {
        const sPos = req.cheerSourcePos?.[optIdx] || req.cheerSourcePos?.[0];
        const dPos = req.cheerDestPos;
        const srcHost = sPos ? engine._holomemAt(srcOwner, sPos) : null;
        const destHost = dPos ? engine._holomemAt(srcOwner, dPos) : null;
        if (srcHost && destHost) return scoreCheerTransferCard(engine, idx, srcHost, sPos, destHost, dPos, card, pickedValues);
      }
      if (isCheerSource) {
        const pos = req.cheerSourcePos?.[optIdx];
        const host = pos ? engine._holomemAt(srcOwner, pos) : null;
        if (host) return scoreCheerSource(engine, idx, srcOwnerIdx, host, pos, card);
      }
      if (isCheerPick) {
        return scoreCheerPick(engine, idx, card, req, pickedValues);
      }
      if (discard) {
        const comboBonus = req.intent === 'discard' ? archiveBloomDiscardBonus(engine, idx, card, req, pickedValues) : 0;
        const rewardBonus = req.intent === 'discard' ? scoreOptionalDiscardCardForReward(engine, idx, p, opp, req, card, pickedValues, ms) : 0;
        return rewardBonus - cardKeepValue(card, engine, idx) + explicitDiscardCost(engine, idx, card) + comboBonus;
      }
      return cardGainValue(engine, idx, card, req.intent || 'gain');
    };
    let cardOptIdx = 0;
    for (const opt of pending.options) {
      if (opt.id === 'skip') {
        out[opt.id] = (ms.selected.length === 0 && (ms.min === 0 || ms.allowEmpty)) ? 0 : -Infinity;
        continue;
      }
      if (opt.confirm) {
        out[opt.id] = validNow ? 0 : -Infinity;
        continue;
      }
      const curCardIdx = cardOptIdx++;
      if (ms.selected.includes(opt.id) || ms.selected.length >= ms.max) {
        out[opt.id] = -Infinity;
        continue;
      }
      if (usedKeys) {
        const k = distinctKeyOf(opt.value, ms.distinctBy);
        if (k !== null && k !== undefined && usedKeys.has(k)) {
          out[opt.id] = -Infinity;
          continue;
        }
      }
      if (typeof ms.validateSelection === 'function' && ms.selected.length + 1 === ms.max) {
        if (!ms.validateSelection([...pickedValues, opt.value])) {
          out[opt.id] = -Infinity;
          continue;
        }
      }
      const w = wantOf(opt.card, curCardIdx);
      let adjW = w;
      // ステージ複数展開（2枚出したなら手札1枚をデッキ下に戻す等）で2枚目を選ぶ際、
      // 盤面に空きが2枠以上かつ手札に余剰がある（または盤面薄い）場合はしっかり2枚展開する
      if (!discard && !isCheerSource && !isCheerTransfer && !isCheerPick
        && req.deckSearch && ms.selected.length === 1 && ms.max >= 2
        && req.sourceMeta?.cardNumber && /2枚出したなら[\s\S]*?手札1枚をデッキの下に戻/.test(
          (p.hand || []).find((c) => c?.number === req.sourceMeta.cardNumber)?.supportText
          || (p.archive || []).find((c) => c?.number === req.sourceMeta.cardNumber)?.supportText
          || engine.cardLibrary?.getByNumber?.(req.sourceMeta.cardNumber)?.supportText || '',
        )) {
        const stageCnt = engine._stageCount(p);
        if (stageCnt >= 3 && (p.hand || []).length === 1) {
          adjW = w - cardKeepValue(p.hand[0], engine, idx);
        }
      }
      // まだ必須条件（min や validateSelection）を満たしていない時は、負の価値のカードでも選べるよう最低スコアを底上げせず、
      // 単純に最もマシな候補が選ばれるよう confirm(-Infinity) より大きく保つ
      out[opt.id] = needMore ? adjW + 1000 : adjW;
    }
    return;
  }
  if (kind === 'confirm') {
    let yesVal;
    if (req.intent === 'payXContinue') {
      const skillKey = req.oshiSkillKey || (req.isSpOshiSkill ? 'spOshiSkill' : 'oshiSkill');
      const skill = (p.oshi?.oshiSkills || []).find((sk) => (req.isSpOshiSkill ? sk.sp : !sk.sp));
      const skillDef = sourceDef?.[skillKey];
      const paidSoFar = Number(req.paidSoFar) || 1;
      const remHp = req.remainingHoloPower != null ? Number(req.remainingHoloPower) : (p.holoPower?.length || 0);
      const plan = analyzeVariableCostOshiSkill(engine, idx, p, opp, skill, skillDef, { maxAvailOverride: paidSoFar + remHp });
      yesVal = paidSoFar < plan.desiredX ? 50 : -50;
    } else if (req.condMet === false) {
      yesVal = -50;
    } else if (req.intent === 'oshiSkillConfirm') {
      yesVal = scoreOshiSkillConfirm(engine, idx, p, req, sourceDef);
    } else if (req.intent === 'optionalCheerCost') {
      yesVal = scoreOptionalCheerCost(engine, idx, p, opp, req, sourceDef);
    } else if (req.costReward) {
      yesVal = scoreOptionalCostConfirm(engine, idx, p, opp, req, sourceDef);
    } else {
      // カード定義 ai.confirmValue（数値または関数）があれば発動価値を計算（負なら見送り）。無ければ既定で発動。
      const cv = resolveHint(sourceDef?.ai?.confirmValue, { engine, idx, player: p, opp, request: req });
      yesVal = cv != null ? cv : 10;
    }
    for (const o of pending.options) out[o.id] = o.value ? yesVal : 0;
    return;
  }
  if (kind === 'chooseNumber') {
    const lo = req.min != null ? Number(req.min) : Math.min(...pending.options.map((o) => Number(o.value) || 0));
    const hi = req.max != null ? Number(req.max) : Math.max(...pending.options.map((o) => Number(o.value) || 0));
    let targetVal = null;
    if (req.intent === 'payX') {
      const skillKey = req.oshiSkillKey || (req.isSpOshiSkill ? 'spOshiSkill' : 'oshiSkill');
      const skill = (p.oshi?.oshiSkills || []).find((sk) => (req.isSpOshiSkill ? sk.sp : !sk.sp));
      const skillDef = sourceDef?.[skillKey];
      const plan = analyzeVariableCostOshiSkill(engine, idx, p, opp, skill, skillDef, { maxAvailOverride: hi });
      targetVal = Math.max(lo, Math.min(hi, plan.desiredX || lo));
    } else {
      const custom = resolveHint(sourceDef?.ai?.chooseNumber, { engine, idx, player: p, opp, request: req, min: lo, max: hi });
      if (custom != null) targetVal = Math.max(lo, Math.min(hi, Math.round(custom)));
      else targetVal = req.intent === 'gain' ? hi : lo;
    }
    for (const o of pending.options) {
      const n = Number(o.value);
      out[o.id] = Number.isFinite(n) ? (100 - Math.abs(n - targetVal)) : 0;
    }
    return;
  }
  if (kind === 'chooseHolomem') {
    const intent = req.intent;
    const isSpecialBuffTarget = intent === 'specialDmgBuffTarget'
      || (intent === 'benefit' && /特殊ダメージ[+＋]/.test(req.sourceMeta?.skillName || ''));
    for (const opt of pending.options) {
      if (!opt.value) { out[opt.id] = 0; continue; } // 「選ばない」
      const { holomem, pos } = opt.value;
      const remain = engine.effectiveHp(holomem) - holomem.damage;
      const val = holomenValue(holomem.stack[0]);
      const side = opt.side || (intent === 'damage' || intent === 'specialDamage' ? 'opp' : 'self');
      const ownerIdx = side === 'opp' ? 1 - idx : idx;
      let score;
      if (intent === 'specialDamage') {
        score = scoreSpecialDamageTarget(engine, idx, req, opt);
      } else if (isSpecialBuffTarget && side === 'self') {
        score = scoreSpecialDmgBuffTarget(engine, idx, p, holomem, pos);
      } else if (intent === 'cheerSource') {
        score = scoreCheerSource(engine, idx, ownerIdx, holomem, pos);
      } else if (intent === 'cheerTarget') {
        score = scoreCheerTargetHost(engine, idx, ownerIdx, holomem, pos);
      } else if (side === 'opp' || intent === 'damage') {
        // 相手を狙う。お休みでない前衛(センター/コラボ)の対象色込み実効火力合計でKO判定し、
        // Buzz(2ライフ損失)や脅威度・投資エールを反映する。
        const me = engine.state.players[idx];
        const targetColor = holomem.stack[0].color;
        const myReach = [me.center, me.collab].filter((h) => h && !h.rested).reduce((s, h) => {
          let d = 0;
          for (const a of (h.stack[0].arts || [])) {
            if (canPayCheersPerf(engine, h.cheers, a.cost, h, idx)) {
              d = Math.max(d, engine._artEffectiveDamage(h, a, idx, targetColor));
            }
          }
          return s + d;
        }, 0);
        const lifeLoss = expectedLifeLoss(engine, holomem);
        const cheers = (holomem.cheers || []).length;
        if (remain > 0 && myReach >= remain) {
          score = 200 + lifeLoss * 60 + maxArtDmg(holomem.stack[0]) * 0.2 + cheers * 8;
        } else {
          score = 120 - remain * 0.4 + cheers * 4 + (lifeLoss - 1) * 15;
        }
        if (pos.zone === 'center') score += 10;
      } else if (intent === 'sacrifice' || intent === 'returnToDeck') {
        // 自分を失う系＝価値が低く負傷した余剰無エールDebutを差し出し、育成済み1st/2nd・ペア最後の1体・エール付き個体を残す
        score = 80 - val * 0.12 + holomem.damage * 0.2;
        if (pos.zone === 'back') score += 6;
        score -= (holomem.cheers || []).length * 35;
        score -= (holomem.attachments || []).length * 15;
        const lvl = holomem.stack[0]?.bloomLevel;
        if (lvl === '2nd') score -= 40;
        else if (lvl === '1st') score -= 20;
        const pi = pairInfoFor(engine, idx);
        if (pi.pairNames.some((pn) => engine._nameIs(holomem.stack[0], pn) && (pi.stageCount.get(pn) || 0) <= 1)) {
          score -= 90;
        }
      } else {
        // 自分への利益（回復/強化/エール送り等）＝主力（前衛・高価値・負傷）を選ぶ
        score = 10 + val * 0.05 + holomem.damage * 0.1;
        if (pos.zone === 'center') score += 25;
        else if (pos.zone === 'collab') score += 18;
        if ((holomem.stack[0].arts || []).some((a) => canPayCheersPerf(engine, holomem.cheers, a.cost, holomem, ownerIdx))) score += 8;
      }
      // §4.6 targetScore ヒント（発生源カードの ai.targetScore）を加味
      const targetBonus = resolveHint(sourceDef?.ai?.targetScore, {
        engine,
        player: p,
        targetEntry: opt.value,
        side,
        intent,
      });
      if (targetBonus != null) score += targetBonus;
      out[opt.id] = score;
    }
    return;
  }
  if (kind === 'chooseCard') {
    const intent = req.intent; // 'gain' | 'discard' | 'returnToDeck' | 'cheerSource' | 'cheerPick' | undefined
    const isDiscard = intent === 'discard' || intent === 'sacrifice' || intent === 'returnToDeck';
    const isCheerSource = intent === 'cheerSource';
    const isCheerPick = intent === 'cheerPick';
    const srcOwnerIdx = req.side === 'opp' ? 1 - idx : idx;
    const srcOwner = engine.state.players[srcOwnerIdx];
    let cardOptIdx = 0;
    for (const opt of pending.options) {
      if (!opt.card) { out[opt.id] = isCheerSource ? 0 : -1; continue; } // cheerSource の任意スキップは 0
      if (isCheerSource) {
        const pos = req.cheerSourcePos?.[cardOptIdx++];
        const host = pos ? engine._holomemAt(srcOwner, pos) : null;
        out[opt.id] = host ? scoreCheerSource(engine, idx, srcOwnerIdx, host, pos, opt.card) : 0;
        continue;
      }
      cardOptIdx++;
      if (isCheerPick) {
        out[opt.id] = scoreCheerPick(engine, idx, opt.card, req, []);
      } else if (isDiscard) {
        const comboBonus = intent === 'discard' ? archiveBloomDiscardBonus(engine, idx, opt.card, req, []) : 0;
        const rewardBonus = intent === 'discard' ? scoreOptionalDiscardCardForReward(engine, idx, p, opp, req, opt.card, [], null) : 0;
        out[opt.id] = rewardBonus - cardKeepValue(opt.card, engine, idx) + explicitDiscardCost(engine, idx, opt.card) + comboBonus;
      } else {
        out[opt.id] = cardGainValue(engine, idx, opt.card, intent || 'gain');
      }
    }
    return;
  }
  if (kind === 'chooseOption') {
    // 汎用の順序/択一選択（同時ダウンの処理順・付け上限超過のkeep・同時誘発の解決順 等）。
    // 選択肢がカード参照(opt.card)を持つ場合は価値の高いカードを残す/選ぶ。順序系は0のまま（先頭=従来挙動）。
    for (const opt of pending.options) out[opt.id] = opt.card ? cardGainValue(engine, idx, opt.card, req.intent || 'gain') : 0;
    return;
  }
  for (const o of pending.options) out[o.id] = 0;
}

/**
 * 最善の選択肢ID。pass/done（=何もしない基準）を初期値にして、それを「上回る」行動だけ選ぶ
 * （従来の「正のスコアの行動のみ実行、無ければパス」を踏襲）。
 */
export function bestOptionId(engine, idx, pending = engine.state.pending) {
  if (!pending || !pending.options || pending.options.length === 0) return null;
  const scores = scoreOptions(engine, idx, pending);
  const opts = pending.options;
  const baseline = opts.find((o) => o.kind === 'pass' || o.id === 'done');
  let bestId = baseline ? baseline.id : opts[0].id;
  let bestScore = scores[bestId] ?? 0;
  for (const o of opts) {
    const sc = scores[o.id] ?? -Infinity;
    if (sc > bestScore) { bestScore = sc; bestId = o.id; }
  }
  return bestId;
}
