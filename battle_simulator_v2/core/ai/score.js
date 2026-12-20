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
  cheerBudgetThisTurn,
  opponentExtraCheerProjection,
  expectedLifeLossOf,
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
    if (engine._canPayCheers(h.cheers, a.cost)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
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
  }
  if (engine && idx >= 0) {
    const p = engine.state.players[idx];
    const def = engine.registry?.get?.(card.number);
    const kv = resolveHint(def?.ai?.keepValue, { engine, idx, player: p, card });
    if (kv != null) v = kv;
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

/** 手札全戻し・リフレッシュ系サポートか（マネちゃん・ギリわるロボ等） */
export function isRefreshSupport(card) {
  if (!card || card.kind !== 'support') return false;
  const text = card.supportText || '';
  return /手札[^。]*(戻|引き直)/.test(text);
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

/** 手札Debutの place 優先スコア（高HP・有効コラボ効果持ちを先に出す） */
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

/** サポートカードの価値（デッキプロファイルのヒント ＞ カード定義 ai.playValue / ai.supportValue ＞ テキスト汎用評価） */
function supportValue(engine, p, card) {
  const def = engine.registry.get(card.number);
  const idx = engine.state.players.indexOf(p);
  const opp = idx >= 0 ? engine.state.players[1 - idx] : null;
  // デッキプロファイルの「使いどころ」ヒント（デッキ文脈はカード単体ヒントより強い）
  const prof = gamePlanOf(engine, idx).profile;
  const hint = prof?.supportHints?.[card.number];
  let score;
  if (hint != null) score = typeof hint === 'function' ? hint({ engine, player: p, card, opp }) : hint;
  else {
    const pv = resolveHint(def?.ai?.playValue, { engine, player: p, card, opp });
    if (pv != null) score = pv;
    else if (def?.ai?.supportValue) score = def.ai.supportValue({ engine, player: p, card, opp });
  }
  // 手札全戻し・リフレッシュ系（マネちゃん・ギリわるロボ等）:
  // 先に使える Debut / 装着サポート(Boros等) / パソコン系が残っている間は必ず後回し
  if (isRefreshSupport(card) && hasUsableBeforeRefresh(engine, p, card)) {
    return -1;
  }
  if (score != null) return score;
  const text = card.supportText || '';
  // 用途ゲート（ポケカAI Decision Gate の移植・ホロカ流に調整。docs/AI_REFERENCE_POKEMON.md ②）:
  // 引きずり出し系（相手のセンターとバックを交代させる。じゃあ敵だね等）の価値は
  //   ①引き出した相手を今KOできる（最高値）
  //   ②相手の育った（エールの乗った）センターを退かす妨害（KOできなくても価値あり）
  // の合成。どちらも無い早撃ちは温存する（LIMITED枠の浪費）。
  if (/相手の.*ホロメン.*交代/.test(text)) {
    const fronts = [p.center, p.collab].filter(Boolean);
    const canKOPulled = (opp.back || []).some((b) => {
      const remain = engine.effectiveHp(b) - b.damage;
      if (remain <= 0) return false;
      return fronts.some((f) => !f.rested && (f.stack[0].arts || []).some((a) =>
        engine._canPayCheers(f.cheers, a.cost) && engine._artEffectiveDamage(f, a, idx, b.stack[0].color) >= remain));
    });
    if (canKOPulled) return 46;
    // 妨害価値: 相手センターの投資（エール枚数）が大きいほど、退かすテンポ価値が上がる
    const oppCenterCheers = opp.center ? (opp.center.cheers || []).length : 0;
    return Math.min(30, 8 + oppCenterCheers * 6);
  }
  score = 12;
  if (/[\d１２３４５６７８９]枚引/.test(text)) score = 24 + Math.max(0, 6 - p.hand.length) * 3;
  if (/デッキから/.test(text) && /(手札に加える|公開し)/.test(text)) score = Math.max(score, 26);
  if (/ステージに出す/.test(text)) score = Math.max(score, engine._stageCount(p) < 4 ? 30 : 8);
  if (/交代/.test(text)) score = Math.max(score, 16);
  const sd = text.match(/特殊ダメージ(\d+)/); // 特殊ダメージ系は火力ぶん価値を上げる
  if (sd) score = Math.max(score, 18 + Number(sd[1]) * 0.4);
  if (/回復/.test(text)) score = Math.max(score, 14);
  return score;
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
  if (/エール/.test(text) && /(付ける|送る|アタッチ)/.test(text)) v = Math.max(v, 18);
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
  if (kw) return estimateEffectText(kw.text, engine, p);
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
    case 'placementCenter':
      for (const o of pending.options) {
        const card = p.hand[o.handIndex];
        let v = holomenValue(card);
        // コラボエフェクト持ちはバックに温存したい（コラボはバック→コラボ位置への移動で誘発するため、
        // センターに置くと活かせない）。同程度のステータスなら効果無しをセンターへ回す。
        if (engine.registry.get(card.number)?.collabEffect) v -= 25;
        // デッキプロファイルのセンター優先名（初期配置から持続アタッカーのラインをセンターに据える）
        const prefer = gamePlanOf(engine, idx).profile?.centerPreferNames;
        const names = [card.name, ...(card.nameAliases || [])];
        if (prefer?.some((n) => names.includes(n))) v += 30;
        out[o.id] = v;
      }
      break;
    case 'placementPenalty':
      for (const o of pending.options) out[o.id] = -cardKeepValue(p.hand[o.handIndex], engine, idx);
      break;
    case 'placementBack': {
      const pi = pairInfoFor(engine, idx);
      for (const o of pending.options) {
        if (o.id === 'done') { out[o.id] = 0; continue; }
        const card = p.hand[o.handIndex];
        let v = holomenValue(card);
        if (engine.registry.get(card.number)?.collabEffect) v += 25; // コラボ候補はバックに置く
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
    const saved = h.cheers; h.cheers = cheers; let d = 0;
    try {
      for (const a of (h.stack[0].arts || [])) {
        if (engine._canPayCheers(cheers, a.cost)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
      }
    } finally { h.cheers = saved; }
    return d;
  };

  for (const opt of pending.options) {
    const h = engine._holomemAt(p, opt.pos);
    if (!h) { out[opt.id] = -Infinity; continue; }
    const top = h.stack[0];
    const arts = top.arts || [];
    const allArts = [...arts, ...engine._higherFormArts(top)];
    const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
    const afterCheers = cheer ? [...h.cheers, cheer] : [...h.cheers];
    const dmgNow = bestEffDmg(h, h.cheers);
    const dmgAfter = cheer ? bestEffDmg(h, afterCheers) : dmgNow;
    const gain = Math.max(0, dmgAfter - dmgNow);
    const hpRemain = Math.max(0, engine.effectiveHp(h) - h.damage);
    const lifeLoss = expectedLifeLossOf(h);
    const zone = opt.pos.zone;
    const lvl = top.bloomLevel;
    const isFollowupDanger = (zone === 'center' || zone === 'collab') && (
      incomingDamageToCenter(engine, opp, oppIdx, h, { extraCheers: engine.state.turnPlayer === oppIdx ? 0 : oppExtra, includeBackAttackers: engine.state.turnPlayer !== oppIdx }) >= hpRemain
      || hpRemain <= 80
    );

    let score = 0;
    // 上限超過・エール禁止は最優先で回避
    if (cheer && h.cheers.length >= cap && gain === 0) {
      score -= 100 + (h.cheers.length - cap) * 20;
      out[opt.id] = score;
      continue;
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
    if (big && cheer && unmetCost(afterCheers, big.cost) < unmetCost(h.cheers, big.cost)) {
      score += 4 + Math.min(18, (big.dmg || 0) * 0.08);
    }
    if (cheer && afterCheers.length <= cap && planNeedsColor(engine, idx, top, cheer.color)) {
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
    const thr = incomingDamageToCenter(engine, opp, 1 - idx, h, { extraCheers: oppExtra, includeBackAttackers: true });
    return thr > 0 && thr >= rem;
  };
  const myCenterDoomed = isDoomedHost(p.center);
  const myCollabDoomed = isDoomedHost(p.collab);
  const artDmgVs = (h, a) => {
    let v = (a.dmg || 0) + Math.max(0, engine.effects.artsBonus(h, idx));
    for (const tk of a.tokkou || []) if (oppColor === tk.color) v += tk.value;
    return v;
  };
  // 指定エール構成で「今払えるアーツ」の最大実効火力（dmgBonus=枚数依存等を含む。カード番号は見ない）。
  // h.cheers を一時的に差し替えて engine._artEffectiveDamage で評価し、必ず元に戻す。
  const bestEffDmg = (h, cheers) => {
    const saved = h.cheers; h.cheers = cheers; let d = 0;
    try {
      for (const a of (h.stack[0].arts || [])) {
        if (engine._canPayCheers(cheers, a.cost)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
      }
    } finally { h.cheers = saved; }
    return d;
  };
  // 最善の色であと extra 枚足せば撃てるアーツも含めた最大火力（今ターン到達可能火力。budgetリーサル用の概算）
  const bestReachableDmg = (h, cheers, extra) => {
    let d = 0;
    for (const a of (h.stack[0].arts || [])) {
      if (engine._canPayCheers(cheers, a.cost) || unmetCost(cheers, a.cost) <= extra) d = Math.max(d, artDmgVs(h, a));
    }
    return d;
  };
  // 今ターン効果で足せるエール枚数（自分の手札・盤面のみ。リーサル準備の見積りに使う）
  const budget = cheerBudgetThisTurn(engine, idx);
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
      // 使い切れるエール上限(cap)＝現フォーム＋同名ブルーム後フォームのアーツの最大コスト枚数。
      // これを超えるエールは（火力が伸びる/色が前進する等のメリットが無い限り）純粋な過剰付与。
      const allArts = [...arts, ...engine._higherFormArts(top)];
      const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
      let useful = false;
      // 実効火力の伸び（解放＋枚数依存スケールを一般的に捕捉。カード番号は見ない）
      const dmgNow = bestEffDmg(h, h.cheers);
      const dmgAfter = bestEffDmg(h, afterCheers);
      const gain = dmgAfter - dmgNow;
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
          reverseKOBonus = 60 + Math.max(0, expectedLifeLossOf(oppCenter) - 1) * 25;
        } else if (opp.collab) {
          const oppCollabRem = Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage);
          if (dmgAfter >= oppCollabRem && dmgNow < oppCollabRem) {
            unlocksReverseKO = true;
            reverseKOBonus = 45 + Math.max(0, expectedLifeLossOf(opp.collab) - 1) * 25;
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
      } else {
        let advanced = false;
        for (const a of allArts) {
          if (engine._canPayCheers(h.cheers, a.cost)) continue;
          if (unmetCost(afterCheers, a.cost) < unmetCost(h.cheers, a.cost)) { advanced = true; break; }
        }
        if (advanced) {
          useful = true;
          score += isActive ? (isDoomed && !unlocksReverseKO ? 2 : 12) : 5;
        } else if (h.cheers.length >= cap) {
          score -= 100 + (h.cheers.length - cap) * 20;
        } else {
          score += 2 - h.cheers.length * 0.3;
        }
      }

      // 確定ダウン寸前の前衛（逆転KOにならない場合）は位置ボーナス・集約・planLineをカットし重罰
      if (isDoomed && !unlocksReverseKO) {
        score -= 35 * Math.max(1, expectedLifeLossOf(h));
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
        if (opt.pos.zone === 'center' && afterCheers.length <= cap && !alreadyLethal) {
          const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
          if (big && unmetCost(afterCheers, big.cost) < unmetCost(h.cheers, big.cost)) score += 12;
        }
        // バック育成: 10点Debutではなく「次ターン2ndに乗れる本命1st／大技持ち2nd」へ優先先貼り
        // （ただし前衛がまだ未充足で投資を必要としている時は、前衛の集中投資を優先するバランス）
        if (opt.pos.zone === 'back' && afterCheers.length <= cap) {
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
          if (big && unmetCost(afterCheers, big.cost) < unmetCost(h.cheers, big.cost)) {
            score += Math.min(10, (big.dmg || 0) * 0.04);
          }
          score += Math.min(4, Math.max(0, hpRemain - 70) * 0.04);
        }
        const noCheer = gamePlanOf(engine, idx).profile?.noCheerNames?.includes(top.name);
        if (noCheer) {
          score -= 8;
        } else if (afterCheers.length <= cap && planNeedsColor(engine, idx, top, cheer?.color)) {
          const lvlW = top.bloomLevel === '2nd' ? 1 : top.bloomLevel === '1st' ? 0.9 : 0.45;
          score += planLineBonus(engine, idx, top, 12, 7) * lvlW;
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
  // 相手の脅威は「次ターンに（基本＋見えている効果で）エールを付け、バックからもう1体コラボ」する前提（防御不足を防ぐ）
  const oppThreat = incomingDamageToCenter(engine, opp, oppIdx, myCenter,
    { extraCheers: opponentExtraCheerProjection(engine, oppIdx), includeBackAttackers: true });
  const underLethal = !!myCenter && oppThreat > 0 && oppThreat >= myCenterRemain;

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
          try { for (const a of (arts || [])) if (engine._canPayCheers(h.cheers, a.cost)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx)); }
          finally { h.stack[0] = saved; }
          return d;
        };
        const immediateGain = Math.max(0, bestEff(newCard, newCard.arts) - bestEff(top, top.arts));
        const futureGain = Math.max(0, maxArtDmg(newCard) - maxArtDmg(top));
        // 「今ターン攻撃に使える前衛(センター/コラボ・お休みでない)」へのブルームだけ、火力の伸びを満額評価する。
        // 撃てないバック/お休みのホロメンをブルームしても、その火力は今は使えない＝即時火力をほぼ計上しない
        // （撃てない体をHPを下げてまで2ndにする“無駄ブルーム”を抑制。前衛強化＝攻撃に直結するブルームは満額）。
        const canAttackNow = (h === myCenter || h === p.collab) && !h.rested;
        const immW = canAttackNow ? 1 : 0.1;     // 即時火力の伸び: 後衛は撃てないのでほぼ計上しない
        const futW = canAttackNow ? 0.15 : 0.05; // 火力上限(将来)の伸び: 後衛はさらに将来ぶんへ割引
        score = hpGain * 0.4 + immediateGain * 0.4 * immW + futureGain * futW + effVal;
        // ゲームプラン一致ボーナス: 主役ラインのBloom（勝ち筋の完成）を「他の同格Bloomより」優先する。
        // あくまで正の価値があるBloom同士の順位付けであり、利益ゼロ/負のBloomを実行させる加点にはしない。
        if (score > 0) score += planLineBonus(engine, idx, newCard, 10, 6);
        if (h.damage > 0 && hpGain > 0) score += 10;
        if (underLethal && h === myCenter) {
          const newRemain = (newCard.hp || 0) - h.damage;
          if (newRemain > oppThreat) score += 80;
        }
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

        // ② 今ターン実際にアーツで攻撃でき、KO獲得／有効打点に貢献する
        const rawCollabAtk = bestPayableEffDmg(engine, h, idx);
        const collabAtk = canAttackThisTurn ? rawCollabAtk : 0;
        if (collabAtk > 0) {
          ret += 14 + Math.min(40, collabAtk * 0.18);
          if (opp.center) {
            const oppCRem = Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage);
            const cLife = expectedLifeLossOf(opp.center);
            const centerAtk = (myCenter && !myCenter.rested) ? bestPayableEffDmg(engine, myCenter, idx) : 0;
            if (collabAtk >= oppCRem || (centerAtk < oppCRem && centerAtk + collabAtk >= oppCRem)) {
              ret += 18 + Math.max(0, cLife - 1) * 15;
            }
          }
          if (opp.collab) {
            const oppLRem = Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage);
            if (collabAtk >= oppLRem) {
              ret += 14 + Math.max(0, expectedLifeLossOf(opp.collab) - 1) * 15;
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
          .some((a) => (engine._canPayCheers(x.cheers, a.cost) || unmetCost(x.cheers, a.cost) <= oppBasicExtra)
            && (a.tokkou || []).some((tk) => tk.color === top.color)));
        const tokkouAddon = hasReachableTokkouMatch
          ? 0
          : estimateTokkouThreatAddon(engine, opp, oppIdx, top.color, threatOpts);
        const threatWithTokkou = oppBasicThreat > 0 ? oppBasicThreat + tokkouAddon : 0;
        let oneShotRisk = 0;
        if (collabRemain > 0) {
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
        const lifeLoss = expectedLifeLossOf(h);
        const restTempoCost = (top.bloomLevel === '2nd' ? 11 : top.bloomLevel === '1st' ? 9 : 8);
        let risk = oneShotRisk * 32 * Math.max(1, lifeLoss) + restTempoCost;

        // 重要ガード: 窓外コラボ効果持ち（hBP07-050等）を効果不発かつ低打点で晒す悪手を確実に <= -15 に抑える
        const cdef = engine.registry.get(top.number);
        if (cdef?.collabEffect && curCollab <= 0) {
          const collabCanUse = !cdef.collabEffect.canUse
            || cdef.collabEffect.canUse(engine._effectContext(idx, { sourceCard: top, sourceHolomem: h }));
          if (!canAttackThisTurn || (!collabCanUse && maxArtDmg(top) <= 20)) {
            risk += 14;
          }
        }

        score = ret - risk;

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
        // プレイ順序: 圧縮展開サポート(92/78) → 非LIMITED山確認サーチ(82) → 純ドロー(70) → リフレッシュ(<= -1 while usableFirst)
        const pv = resolveHint(def.ai?.playValue, { engine, player: p, card, opp });
        if (pv != null) {
          score = (isRefreshSupport(card) && hasUsableBeforeRefresh(engine, p, card)) ? -1 : pv;
        } else if (isRefreshSupport(card) && hasUsableBeforeRefresh(engine, p, card)) {
          score = -1;
        } else if (isDevelopSupport(engine, card) && p.deck.length > 0 && engine._stageCount(p) < 6) {
          score = engine._stageCount(p) < 5 ? 92 : 78;
        } else if (isNonLimitedLookSearchSupport(engine, card) && p.deck.length > 0) {
          const sv = supportValue(engine, p, card);
          score = sv <= 6 ? sv : 82;
        } else if (isFreePlaySupport(engine, card) && p.deck.length > 0) {
          score = 70;
        } else {
          score = supportValue(engine, p, card);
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
        const centerRemain = engine.effectiveHp(p.center) - p.center.damage;
        const back = p.back[opt.backIndex];
        if (!back) break;
        const backRemain = engine.effectiveHp(back) - back.damage;
        // バトンの「正当な理由」による便益。理由が無ければ benefit=0（＝この後コストを引いて負になる）。
        let benefit = 0;
        if (underLethal && backRemain > oppThreat && backRemain > centerRemain) benefit = 70;
        // ※壁交代（育ったセンターを下げて安い体を差し出す退避）は2026-07に実装を試みたが、
        //   A/Bで大幅悪化（2/12）し撤去。理由: underLethal は劣勢中ほぼ毎ターン成立し、退避が
        //   連鎖してバトンコストのエールを毎ターン垂れ流す（壁は次ターン倒され、また退避…の中毒）。
        //   単発の退避は正しくても「繰り返し」の損を1手のスコアでは表現できない。やるなら回数制限や
        //   先読み側での評価が必要（docs/AI_AUDIT_2026-07.md 追補4）。
        else {
          // 明確に強いアタッカーがアクティブなバックにいるなら、センターへ据えて毎ターン殴る。
          const backOff = bestPayableEffDmg(engine, back, idx);
          const centerOff = bestPayableEffDmg(engine, p.center, idx);
          // 「大技に向けてエール投資が進んでいるセンター」はバトンで捨てない。
          const centerInvesting = (p.center.cheers || []).length >= 2 && (p.center.stack[0].arts || []).some((a) => {
            const need = a.cost.length || 0; if (need === 0) return false;
            const unmet = unmetCost(p.center.cheers, a.cost);
            return unmet > 0 && (need - unmet) / need >= 0.5 && (a.dmg || 0) >= backOff;
          });
          if (!back.rested && backOff >= centerOff + 60 && !centerInvesting) benefit = 30;
        }
        // バトンは「センターのエールをコスト払い＋攻撃役の入替」。正当な理由が無ければエールを捨てるだけの損。
        // ① 捨てる有用エールのコストは常に差し引く（理由の有無に関わらず実損）。
        // ② 理由がゼロのバトン（攻撃もできない/脅威も無いのに入替＝1ターン目の無駄バトン等）は基礎ペナルティで明確に負へ。
        const cArts = p.center.stack[0].arts || [];
        const cap = Math.max(0, ...cArts.map((a) => (a.cost || []).length));
        const usefulOnCenter = Math.min((p.center.cheers || []).length, cap);
        const batonCostLen = (p.center.stack[0].batonTouch || []).length;
        const cheerCost = Math.min(batonCostLen, usefulOnCenter) * 10;
        score = benefit - cheerCost - (benefit > 0 ? 0 : 10);
        break;
      }
      case 'oshiSkill': {
        const skill = p.oshi.oshiSkills?.[opt.skillIndex];
        const odef = engine.registry.get(p.oshi.number);
        const skillDef = skill?.sp ? odef?.spOshiSkill : odef?.oshiSkill;
        const skipFn = skillDef?.aiSkip || skillDef?.ai?.aiSkip || odef?.ai?.aiSkip;
        if (skipFn && (typeof skipFn === 'function' ? skipFn(engine, idx, skill) : !!skipFn)) break;
        // カード定義 ai.playValue / ai.value（数値または関数）優先。無ければ既定:
        //   通常推しスキル(ターンに1回・再利用可)=18 / SP推しスキル(ゲームに1回・温存したい)=12。
        const sv = resolveHint(skillDef?.ai?.playValue ?? skillDef?.ai?.value, { engine, idx, player: p, opp, card: p.oshi });
        if (sv != null) {
          score = sv;
        } else if (skill?.sp) {
          score = estimateSpOshiSkillValue(engine, idx, p, opp, skill, skillDef);
        } else {
          // 汎用SP温存ガード: 未消費SPがあり、この通常スキル消費で holoPower < spCost になるなら抑制（ただし未ヒントSPよりは上）
          const spSkill = (p.oshi.oshiSkills || []).find((sk) => sk.sp);
          const spCostNum = spSkill && !p.usedSpOshiSkillThisGame
            ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
            : 0;
          const effCost = skill?.cost === 'X' ? 1 : engine._effectiveOshiCost(skill, idx);
          if (spCostNum > 0 && p.holoPower.length - effCost < spCostNum && p.hand.length >= 2) {
            score = Math.max(4, 18 - effCost * 4);
          } else {
            score = 18;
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
}

const DUMMY_HAND_CARD = Object.freeze({
  uid: '__dummy_hand_limit_check__',
  kind: 'cheer',
  color: '白',
  name: 'dummy',
  number: '__DUMMY__',
});

/** サポートプレイ時の手札純増枚数見積り（プレイ自身の-1を含む。リフレッシュ系/純展開系は0） */
export function estimateSupportNetHandDelta(card) {
  if (!card || card.kind !== 'support') return 0;
  if (isRefreshSupport(card)) return 0;
  const text = card.supportText || '';
  if (!text) return 0;
  const toInt = (s) => Number(String(s).replace(/[０-９]/g, (ch) => String('０１２３４５６７８９'.indexOf(ch)))) || 0;
  let gained = 0;
  for (const m of text.matchAll(/(?:デッキを|自分のデッキを)\s*([0-9０-９]+)\s*枚引/g)) {
    gained += toInt(m[1]);
  }
  // サイコロ等の分岐で追加ドロー／サーチが見込まれる場合（例: みっころね24）
  if (gained > 0 && /(?:サイコロ|時).*?(?:枚引|手札に加える)/.test(text)) {
    gained += 1;
  }
  if (gained <= 0) return 0;
  let spent = 0;
  for (const m of text.matchAll(/手札\s*([0-9０-９]+)\s*枚.*?(?:アーカイブ|デッキの下に戻|デッキに戻)/g)) {
    spent += toInt(m[1]);
  }
  return Math.max(0, gained - spent - 1);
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

/** 装備カード（ファン・マスコット・ツール）のホスト生存性・進化＆シナジー評価 */
function scoreSupportAttach(engine, idx, p, opp, oppIdx, card, h, pos) {
  const def = engine.registry.get(card.number);
  const top = h.stack[0];
  const lvl = top.bloomLevel;
  const cheers = (h.cheers || []).length;
  const hpPlus = Math.max(0, def?.attached?.hpPlus?.(h, engine) || 0);
  const artsPlus = Math.max(0, def?.attached?.artsPlus?.(h, engine) || 0);
  const hasSpecialPlus = !!def?.attached?.specialDmgPlus;

  let score = 14;
  if (hpPlus > 0) score += 10 + Math.min(12, hpPlus * 0.25);
  if (artsPlus > 0) score += 10 + Math.min(10, artsPlus * 0.3);
  if (hasSpecialPlus) score += 14;
  if (def?.attached?.damageDelta || def?.attached?.damageImmune) score += 12;
  if (def?.attached?.onHostDown || def?.attached?.cheerArchiveReplace) score += 10;

  // ホスト生存性判定（次ターン確定ダウン圏内の前衛への装備を大幅減点。即リーサル成立時のみ例外）
  const remainHp = Math.max(0, engine.effectiveHp(h) - (h.damage || 0));
  const isFront = pos.zone === 'center' || pos.zone === 'collab';
  const hostOppThreat = isFront
    ? incomingDamageToCenter(engine, opp, oppIdx, h, {
      extraCheers: opponentExtraCheerProjection(engine, oppIdx),
      includeBackAttackers: true,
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
    return Math.min(score - 65, -8);
  } else if (isFragileCollab && !unlocksImmediateLethal) {
    score -= 16;
  } else if (pos.zone === 'back') {
    score += 6;
  } else if (pos.zone === 'center' && (hostOppThreat === 0 || remainHp + hpPlus >= hostOppThreat + 40)) {
    score += 6;
  } else if (pos.zone === 'collab' && !isFragileCollab) {
    score += 2;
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

/** 未ヒント SP 推しスキルの汎用評価（テキストから空撃ち防止・特殊ダメ/アーツ強化評価） */
function estimateSpOshiSkillValue(engine, idx, p, opp, skill, skillDef) {
  const text = skill?.text || '';
  if (!text) return 4;
  const stage = engine._stageHolomems(p);
  const spPlusMatch = text.match(/特殊ダメージ[+＋](\d+)/);
  if (spPlusMatch) {
    const bonus = Number(spPlusMatch[1]) || 0;
    const hasReadySpecial = stage.some((h) => {
      if (h.rested) return false;
      const t = h.stack[0];
      const hasArtSp = (t.arts || []).some((a) => /特殊ダメージ/.test(a.text || '') && engine._canPayCheers(h.cheers, a.cost));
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
      && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    if (!hasReadyAttacker) return -10;
    return 28 + Math.min(28, bonus * 0.3);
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

/** このホロメンを倒した時に相手が失うライフ枚数（Buzz=2 / 特殊指定 / 軽減 / ノーライフ を反映） */
function expectedLifeLoss(engine, h) {
  if (h.noLifeOnDown) return 0;
  const card = h.stack[0];
  const base = card.extraLifeLossOnDown ?? (card.buzz ? 2 : 1);
  return Math.max(0, base - (h.lifeReductionOnDown || 0));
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
      if (engine._canPayCheers(other.cheers, oa.cost)) {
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
    if (!engine._canPayCheers(other.cheers, oa.cost)) continue;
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
    const otherCanAttackNow = (other.stack[0].arts || []).some((oa) => engine._canPayCheers(other.cheers, oa.cost));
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

/**
 * パフォーマンス（アタック）のスコア。倒せる相手を最優先しつつ、倒す価値を実態に寄せる:
 *   ライフ圧（Buzz=2等のライフ損失量）・脅威除去・相手の残ライフ・センター除去のテンポ。
 *   ダウンで相手が得をする(onDown)相手は同点時に控えめ。倒せない時は脅威の高い相手を優先的に削る。
 *   さらに同一ターン内に攻撃可能な前衛が2体残っている時は、相方アーツ条件ボーナスおよび
 *   アーツ後エールリレーによる最適攻撃順・ターゲット選定を織り込む。
 */
function scorePerformance(engine, idx, pending, out) {
  const p = engine.state.players[idx];
  const opp = engine.state.players[1 - idx];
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
    // 素の火力だけでなく、効果による加算(dmgBonus／枚数・色数スケール)・装着/継続修正・特攻(対象の色)を含む実効ダメージで判定する。
    const dmg = engine._artEffectiveDamage(h, art, idx, targetTop.color);
    const remain = engine.effectiveHp(target) - target.damage;
    // 脅威の即時性: コラボは次の相手ターンにお休み（バックへ移動）＝次ターンは攻撃できない＝即時脅威が低い。
    // センターは毎ターン攻撃してくる持続的脅威。よって「倒せるなら脅威度の高いセンター」を優先して除去する。
    const restsNextTurn = opt.target.zone === 'collab';
    const threat = maxArtDmg(targetTop) * (restsNextTurn ? 0.5 : 1); // 倒せば消せる相手の脅威（即時性で割引）
    let score = dmg * 0.2;
    if (dmg >= remain) {
      // 倒せる: ライフ圧（Buzz=2等）・脅威除去・相手の残ライフ・センター除去を反映
      const lifeLoss = expectedLifeLoss(engine, target);
      score += 70 + lifeLoss * 25;
      score += (6 - opp.life.length) * 5 * Math.max(1, lifeLoss); // 相手のライフが少ないほど致命的
      // 倒す＝その相手の火力(脅威)を永久に除去する価値。強い相手（1発で倒してくる大技持ち2nd等）ほど倒す価値が高い。
      // ＝「倒せる強いセンター2nd」を、休むだけのコラボや些末な体より優先して倒す。
      score += threat * 0.15;
      if (opt.target.zone === 'center') score += 10;              // センター除去は前衛入替を強制（テンポ）
      if (lifeLoss > 0 && oppGainsOnDown(engine, target)) score -= 12; // ダウンで相手が得をするなら控えめ
    } else {
      // 倒せない時は「脅威の高い相手（毎ターン殴ってくるセンター）」を優先的に削る（次ターンのKO＝脅威除去に繋げる）。
      score += threat * 0.08 + target.damage * 0.05;
      if (opt.target.zone === 'center') score += 5;
      // この一撃で相手が「自軍の到達火力で次に倒せる残HP」まで落ちるなら、脅威除去の布石として加点（高HPの大型脅威を崩す価値）。
      const fronts = [p.center, p.collab].filter(Boolean);
      const teamReach = Math.max(0, ...fronts.map((x) => bestPayableEffDmg(engine, x, idx)));
      if (remain - dmg <= teamReach && remain > dmg) score += threat * 0.05;
    }
    score += twoFrontOrderBonus(engine, idx, p, opp, opt.zone, h, art, target, opt.target, dmg, remain);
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
          && (order[c.bloomLevel] ?? 0) >= 1 && sameName(c, card));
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
  if (cheers.length > cap) {
    score += 80 + (cheers.length - cap) * 15;
  }
  const bestEff = (arr) => {
    const saved = holomem.cheers; holomem.cheers = arr; let d = 0;
    try {
      for (const a of arts) {
        if (engine._canPayCheers(arr, a.cost)) d = Math.max(d, engine._artEffectiveDamage(holomem, a, ownerIdx));
      }
    } finally { holomem.cheers = saved; }
    return d;
  };
  const dmgNow = bestEff(cheers);
  const payableCosts = arts.filter((a) => engine._canPayCheers(cheers, a.cost)).map((a) => (a.cost || []).length);
  const maxPayableCost = payableCosts.length ? Math.max(...payableCosts) : 0;

  let dmgDrop = 0;
  let breaksNeededColor = false;
  if (cheer && cheers.includes(cheer)) {
    const ci = cheers.indexOf(cheer);
    const without = [...cheers.slice(0, ci), ...cheers.slice(ci + 1)];
    dmgDrop = Math.max(0, dmgNow - bestEff(without));
    const bestArt = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
    if (bestArt && unmetCost(without, bestArt.cost) > unmetCost(cheers, bestArt.cost)) {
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
  if (cheers.length > maxPayableCost && maxPayableCost > 0 && dmgDrop === 0) score += 25;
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
  } else if (breaksNeededColor && cheers.length <= cap) {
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
  const allArts = [...arts, ...engine._higherFormArts(top)];
  const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
  const cheers = holomem.cheers || [];
  const zone = pos?.zone || engine._zoneOf(holomem);
  const val = holomenValue(top);
  let score = 10 + val * 0.04;
  if (cheers.length >= cap && cap > 0) {
    score -= 80 + (cheers.length - cap) * 15;
  } else if (cheers.length < cap) {
    score += 18;
    const big = allArts.reduce((m, a) => ((a.dmg || 0) > ((m && m.dmg) || 0) ? a : m), null);
    if (big && cheers.length < (big.cost || []).length) score += 12;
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
  if (!alreadyAttacked && cheers.length < cap && arts.some((a) => !engine._canPayCheers(cheers, a.cost) && (a.cost || []).length === cheers.length + 1)) {
    score += 18; // あと1枚でアーツ起動
  }
  return ownerIdx === viewerIdx ? score : -score;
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
  const destCountBefore = destCheers.length + pickedValues.length;
  const srcRemainAfter = srcCheers.length - pickedValues.length - 1;

  const destArts = destHost.stack[0].arts || [];
  const destCap = Math.max(0, ...[...destArts, ...engine._higherFormArts(destHost.stack[0])].map((a) => (a.cost || []).length));
  const srcArts = srcHost.stack[0].arts || [];
  const srcCap = Math.max(0, ...[...srcArts, ...engine._higherFormArts(srcHost.stack[0])].map((a) => (a.cost || []).length));

  const destAlreadyAttacked = destHost._artsUsedTurn === engine.state.turn || !!engine.state.perfUsed?.[destZone];
  const destCanAttackNow = engine.state.step === 'performance'
    && (destZone === 'center' || destZone === 'collab')
    && !destHost.rested
    && !destAlreadyAttacked;

  const simBefore = [...destCheers, ...pickedValues];
  const simAfter = [...simBefore, card];
  const dmgBefore = bestArtDmgWithCheers(engine, destHost, pickedValues, idx, opp?.center?.stack?.[0]?.color);
  const dmgAfter = bestArtDmgWithCheers(engine, destHost, [...pickedValues, card], idx, opp?.center?.stack?.[0]?.color);
  const dmgGain = dmgAfter - dmgBefore;

  if (destCanAttackNow) {
    // 既に全前衛をワンパンできるなら無理に過剰譲渡しない
    const maxOppFrontRem = Math.max(
      opp?.center ? Math.max(0, engine.effectiveHp(opp.center) - opp.center.damage) : 0,
      opp?.collab ? Math.max(0, engine.effectiveHp(opp.collab) - opp.collab.damage) : 0,
    );
    if (dmgBefore > 0 && maxOppFrontRem > 0 && dmgBefore >= maxOppFrontRem) return -12;
    if (dmgGain > 0) return 25 + Math.min(40, dmgGain * 0.5);
    if (destCountBefore < destCap) {
      const unlocks = destArts.some((a) => !engine._canPayCheers(simBefore, a.cost) && engine._canPayCheers(simAfter, a.cost));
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
      if (engine._canPayCheers(remainingSrcCheers, sa.cost)) {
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
      if (engine._canPayCheers(fh.cheers, a.cost)) {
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
      if (pos.zone === 'center') s += 12;
      else if (pos.zone === 'collab') s += 6;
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
    const spSkill = (p.oshi?.oshiSkills || []).find((sk) => sk.sp);
    const spCostNum = spSkill && !p.usedSpOshiSkillThisGame
      ? (spSkill.cost === 'X' ? 4 : Math.max(1, Number(spSkill.cost) || 3))
      : 0;
    if (spCostNum > 0 && p.holoPower.length - effCost < spCostNum) {
      return -18;
    }
  }
  return 10;
}

/** 任意エール破棄コスト（payCost optional selfCheer/stageCheer 等）の次ターン攻撃維持ガード */
function scoreOptionalCheerCost(engine, idx, p, opp, req, sourceDef) {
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
    const payable = (srcCard.arts || []).filter((a) => engine._canPayCheers(srcH.cheers, a.cost));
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
      const arts = h.stack[0].arts || [];
      const cap = Math.max(0, ...arts.map((a) => (a.cost || []).length));
      if ((h.cheers || []).length > cap) surplusCount += (h.cheers || []).length - cap;
      else if (h.rested && (h.cheers || []).length > 0 && h !== p.center) surplusCount += 1;
    }
    hasSurplus = surplusCount >= costCount;
  } else {
    hasSurplus = srcH != null && selfCheers - costCount >= mainArtNeed;
  }

  // 自前衛が次ターン相手打点で倒されるなら、道連れ前にエールをダメージへ変換
  const srcZone = srcH ? engine._zoneOf(srcH) : null;
  const srcDoomed = !!(srcH && (srcZone === 'center' || srcZone === 'collab')
    && incomingDamageToCenter(engine, opp, 1 - idx, srcH, {
      extraCheers: opponentExtraCheerProjection(engine, 1 - idx),
      includeBackAttackers: true,
    }) >= Math.max(0, engine.effectiveHp(srcH) - (srcH.damage || 0)));

  const bonusSp = Number(req.bonusSpecialDamage) || 0;
  const bonusArt = Number(req.bonusArtsDamage) || 0;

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
      const lifeLoss = expectedLifeLoss(engine, te.holomem);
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
      if (pDmg < rem && pDmg + bonusArt >= rem) {
        return expectedLifeLoss(engine, t) >= 2 ? 95 : 72;
      }
    }
  }

  if (hasSurplus) return bonusSp > 0 || bonusArt > 0 ? 45 : 30;
  if (srcDoomed) return bonusSp > 0 || bonusArt > 0 ? 45 : 30;
  return -15;
}

/** 特殊ダメージ+N バフ付与対象の汎用採点（!noLifeOnDown & 攻撃/効果発動可能な主力を最優先） */
function scoreSpecialDmgBuffTarget(engine, idx, p, holomem, pos) {
  const top = holomem.stack[0];
  const arts = top.arts || [];
  const lifeArts = arts.filter((a) => /特殊ダメージ/.test(a.text || '') && !/ライフは減らない/.test(a.text || ''));
  const noLifeArts = arts.filter((a) => /特殊ダメージ/.test(a.text || '') && /ライフは減らない/.test(a.text || ''));
  const hasPayableLifeArt = lifeArts.some((a) => engine._canPayCheers(holomem.cheers, a.cost));
  const hasPayableNoLifeArt = noLifeArts.some((a) => engine._canPayCheers(holomem.cheers, a.cost));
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
        return -cardKeepValue(card, engine, idx) + explicitDiscardCost(engine, idx, card) + comboBonus;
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
      // まだ必須条件（min や validateSelection）を満たしていない時は、負の価値のカードでも選べるよう最低スコアを底上げせず、
      // 単純に最もマシな候補が選ばれるよう confirm(-Infinity) より大きく保つ
      out[opt.id] = needMore ? w + 1000 : w;
    }
    return;
  }
  if (kind === 'confirm') {
    let yesVal;
    if (req.intent === 'oshiSkillConfirm') {
      yesVal = scoreOshiSkillConfirm(engine, idx, p, req, sourceDef);
    } else if (req.intent === 'optionalCheerCost') {
      yesVal = scoreOptionalCheerCost(engine, idx, p, opp, req, sourceDef);
    } else {
      // カード定義 ai.confirmValue（数値または関数）があれば発動価値を計算（負なら見送り）。無ければ既定で発動。
      const cv = resolveHint(sourceDef?.ai?.confirmValue, { engine, idx, player: p, opp, request: req });
      yesVal = cv != null ? cv : 10;
    }
    for (const o of pending.options) out[o.id] = o.value ? yesVal : 0;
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
            if (engine._canPayCheers(h.cheers, a.cost)) {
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
        // 自分を失う系＝価値が低く負傷した余剰無エール個体を差し出し、主力・ペアの最後の1体・エール付き個体を残す
        score = 80 - val * 0.12 + holomem.damage * 0.2;
        if (pos.zone === 'back') score += 6;
        score -= (holomem.cheers || []).length * 35;
        score -= (holomem.attachments || []).length * 15;
        const pi = pairInfoFor(engine, idx);
        if (pi.pairNames.some((pn) => engine._nameIs(holomem.stack[0], pn) && (pi.stageCount.get(pn) || 0) <= 1)) {
          score -= 90;
        }
      } else {
        // 自分への利益（回復/強化/エール送り等）＝主力（前衛・高価値・負傷）を選ぶ
        score = 10 + val * 0.05 + holomem.damage * 0.1;
        if (pos.zone === 'center') score += 25;
        else if (pos.zone === 'collab') score += 18;
        if ((holomem.stack[0].arts || []).some((a) => engine._canPayCheers(holomem.cheers, a.cost))) score += 8;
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
        out[opt.id] = -cardKeepValue(opt.card, engine, idx) + explicitDiscardCost(engine, idx, opt.card) + comboBonus;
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
