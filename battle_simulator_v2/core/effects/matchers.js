/**
 * 共通条件マッチャー・領域限定ガード (Phase 3-A / 設計書 §2.2)
 *
 * 単一ソースで以下を解決する:
 *   - 多色カード（'白緑' 等）の構成色すべて一致 (2.4.3)
 *   - 無色を「色」から除外 (2.4.2.2 / Q685)
 *   - 全色扱い (_isTreatedAllColors / treatedAllColors / colorOverrideAll)
 *   - 別名エクストラ (nameAliases / _nameIs, 2.11.2.3)
 *   - マルチBloomレベル (_hasBloomLevel / bloomLevelAliases, hBP09-022)
 *   - エール実効色 (推しステージ + 装着ツール cheerColorAlias)
 *   - エール価値倍率 (cheerCountMultiplier, 非重複 Q799-802)
 *   - 領域限定4パターン (13.5 AreaGuard)
 *
 * 宣言的オブジェクト指定と関数述語の後方互換を両立する。
 */

import { COLORLESS, COLORS } from '../constants.js';

const LEVEL_ORDER = { Debut: 0, '1st': 1, '2nd': 2 };

// ---------- 基本正規化・単一ソース属性ヘルパー ----------

/** タグ名の先頭 '#' を除去して正規化 */
export function normalizeTag(tag) {
  return String(tag || '').replace(/^#/, '');
}

/** 配列または単一値を配列に正規化 */
function toArray(val) {
  return Array.isArray(val) ? val : [val];
}

/** 2.4.2.2 / 2.4.3: カードが持つ構成色一覧（無色は色に含めない） */
export function getCardColors(card) {
  const s = card?.color || '';
  if (!s || s === COLORLESS) return [];
  return COLORS.filter((col) => s.includes(col));
}

/** 数値範囲チェック ({ gte, lte, eq, gt, lt } または数値そのもの) */
export function checkNumericRange(value, range) {
  if (range == null) return true;
  if (typeof range === 'number') return value === range;
  if (range.eq != null && value !== range.eq) return false;
  if (range.gte != null && value < range.gte) return false;
  if (range.lte != null && value > range.lte) return false;
  if (range.gt != null && value <= range.gt) return false;
  if (range.lt != null && value >= range.lt) return false;
  return true;
}

/** 名前一致（〈名称〉参照 / nameAliases 別名 2.11.2.3） */
export function nameIs(engine, card, name) {
  if (!card) return false;
  if (engine?._nameIs) return !!engine._nameIs(card, name);
  return card.name === name || (card.nameAliases || []).includes(name);
}

/** カードの代表名＋別名一覧 */
function cardNameSet(card) {
  if (!card) return [];
  const out = [];
  if (card.name) out.push(card.name);
  for (const a of card.nameAliases || []) {
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

/** ホロメンが「すべての色を持つ」扱いになっているか */
export function isTreatedAllColors(engine, holomem) {
  if (!holomem) return false;
  if (engine?._isTreatedAllColors) return !!engine._isTreatedAllColors(holomem);
  const mods = engine?.state?.modifiers || [];
  const turn = engine?.state?.turn ?? 0;
  return mods.some(
    (m) =>
      (m.fromTurn == null || turn >= m.fromTurn) &&
      (m.kind === 'treatedAllColors' || m.kind === 'colorOverrideAll') &&
      (!m.match || m.match(holomem)) &&
      (!m.targetUids || (holomem.uid != null && m.targetUids.includes(holomem.uid))),
  );
}

/** 単一カードが指定色を持つか（多色一致・無色除外 2.4.2.2 / 2.4.3） */
export function hasColorCard(engine, card, color) {
  if (!card) return false;
  if (engine?._hasColorCard) return !!engine._hasColorCard(card, color);
  const c = card.color || '';
  if (color === COLORLESS) return c.includes(COLORLESS);
  return getCardColors(card).includes(color);
}

/** ステージホロメン個体が指定色を持つか（多色・全色扱い・無色除外） */
export function hasColorHolomem(engine, holomem, color) {
  if (!holomem) return false;
  if (engine?._hasColor) return !!engine._hasColor(holomem, color);
  const top = holomem.stack?.[0];
  if (!top) return false;
  if (color === COLORLESS) return (top.color || '').includes(COLORLESS);
  return isTreatedAllColors(engine, holomem) || hasColorCard(engine, top, color);
}

/** ホロメンまたはカードの有効 Bloom レベル集合（マルチBloomレベル hBP09-022 対応） */
export function getEffectiveBloomLevels(engine, cardOrHolomem) {
  const levels = new Set();
  if (!cardOrHolomem) return levels;
  const isHolomem = Array.isArray(cardOrHolomem.stack);
  const card = isHolomem ? cardOrHolomem.stack[0] : cardOrHolomem;
  if (card?.bloomLevel) levels.add(card.bloomLevel);
  for (const lv of card?.bloomLevelAliases || []) levels.add(lv);
  if (isHolomem) {
    for (const lv of cardOrHolomem.bloomLevelAliases || []) levels.add(lv);
    const mods = engine?.state?.modifiers || [];
    const turn = engine?.state?.turn ?? 0;
    for (const m of mods) {
      if (m.kind !== 'bloomLevelAlias') continue;
      if (m.fromTurn != null && turn < m.fromTurn) continue;
      if (m.targetUid != null && cardOrHolomem.uid !== m.targetUid) continue;
      if (m.targetUids && (cardOrHolomem.uid == null || !m.targetUids.includes(cardOrHolomem.uid))) continue;
      if (m.match && !m.match(cardOrHolomem)) continue;
      if (m.level) levels.add(m.level);
      if (Array.isArray(m.levels)) {
        for (const lv of m.levels) levels.add(lv);
      }
    }
  }
  return levels;
}

/** ホロメンまたはカードが指定 Bloom レベルを持つか（マルチBloomレベル込み） */
export function hasBloomLevel(engine, cardOrHolomem, level) {
  if (!cardOrHolomem) return false;
  if (engine?._hasBloomLevel) return !!engine._hasBloomLevel(cardOrHolomem, level);
  return getEffectiveBloomLevels(engine, cardOrHolomem).has(level);
}

/** minLevel ('1st' | '2nd') 判定。Spot は含まない。マルチBloomレベル対応 */
function meetsMinBloomLevel(engine, cardOrHolomem, minLevel) {
  const minRank = LEVEL_ORDER[minLevel];
  if (minRank == null) return false;
  for (const lv of getEffectiveBloomLevels(engine, cardOrHolomem)) {
    const rank = LEVEL_ORDER[lv];
    if (rank != null && rank >= minRank) return true;
  }
  return false;
}

/**
 * ホロメンに付いたエール cheer の実効色集合を返す。
 * 推しステージスキルと装着ツール両方の cheerColorAlias を考慮する。
 */
export function getCheerEffectiveColors(ctx, holomem, cheer) {
  if (!cheer) return new Set();
  if (ctx?.cheerEffectiveColors) return ctx.cheerEffectiveColors(holomem, cheer);
  const colors = new Set(cheer.color ? [cheer.color] : []);
  const engine = ctx?.engine;
  const ownerIdx = ctx?.playerIdx ?? 0;
  const oshiStage = engine?._oshiStage?.(ownerIdx);
  if (oshiStage?.cheerColorAlias) {
    for (const c of oshiStage.cheerColorAlias(holomem, cheer, engine, ownerIdx) || []) colors.add(c);
  }
  for (const att of holomem?.attachments || []) {
    const fn = engine?.registry?.get?.(att.number)?.attached?.cheerColorAlias;
    if (fn) {
      for (const c of fn(holomem, cheer, engine, ownerIdx) || []) colors.add(c);
    }
  }
  return colors;
}

/** ホロメンに適用中のエール価値倍率（非重複 max / Q799-802） */
export function getCheerCountMultiplier(engine, holomem) {
  let mult = 1;
  const mods = engine?.state?.modifiers || [];
  const turn = engine?.state?.turn ?? 0;
  for (const m of mods) {
    if (m.kind !== 'cheerCountMultiplier') continue;
    if (m.fromTurn != null && turn < m.fromTurn) continue;
    if (m.targetUid != null && holomem?.uid !== m.targetUid) continue;
    if (m.targetUids && (holomem?.uid == null || !m.targetUids.includes(holomem.uid))) continue;
    if (m.match && !m.match(holomem)) continue;
    const val = Number(m.multiplier ?? m.amount ?? 1);
    if (val > mult) mult = val;
  }
  return mult;
}

/** ホロメンのエール枚数を取得（cheerCountMultiplier 適用後） */
export function getEffectiveCheerCount(ctx, holomem, predicate = null) {
  const cheers = holomem?.cheers || [];
  const matched = predicate ? cheers.filter(predicate) : cheers;
  if (ctx?.engine?.effects?.cheerCountMultiplier) {
    const ownerIdx = ctx.engine.state?.players?.findIndex(
      (p) => ctx.engine._stageHolomems(p).includes(holomem),
    ) ?? -1;
    const effOwner = ownerIdx >= 0 ? ownerIdx : ctx.playerIdx;
    let total = 0;
    for (const c of matched) {
      total += ctx.engine.effects.cheerCountMultiplier(holomem, effOwner, c) || 1;
    }
    return total;
  }
  return matched.length * getCheerCountMultiplier(ctx?.engine, holomem);
}

/** キーワード保持判定（エクストラは正規化済みフラグも含む） */
export function cardHasKeyword(card, subtype) {
  if (!card) return false;
  if ((card.keywords || []).some((k) => k.subtype === subtype)) return true;
  if (subtype === 'エクストラ') {
    return !!(
      card.unlimitedInDeck ||
      card.extraLifeLossOnDown ||
      card.cannotBloom ||
      (card.nameAliases && card.nameAliases.length > 0)
    );
  }
  return false;
}

/** 参照対象 ('oshi' | Card | Holomem | StageEntry) から { card, holomem } を解決 */
function resolveRef(ctx, ref) {
  if (!ref) return null;
  if (ref === 'oshi') {
    return { card: ctx?.player?.oshi || null, holomem: null };
  }
  if (ref === 'oppOshi') {
    return { card: ctx?.opponent?.oshi || null, holomem: null };
  }
  if (ref.holomem && ref.top) {
    return { card: ref.top, holomem: ref.holomem };
  }
  if (Array.isArray(ref.stack)) {
    return { card: ref.stack[0] || null, holomem: ref };
  }
  return { card: ref, holomem: null };
}

/** 2対象が共通色（無色除外）を1色以上持つか判定 (2.4.4) */
function sharesColorWithRef(engine, card, holomem, refObj) {
  if (!refObj?.card) return false;
  const selfAll = holomem ? isTreatedAllColors(engine, holomem) : false;
  const refAll = refObj.holomem ? isTreatedAllColors(engine, refObj.holomem) : false;
  const selfColors = selfAll ? COLORS : getCardColors(card);
  const refColors = refAll ? COLORS : getCardColors(refObj.card);
  if (selfColors.length === 0 || refColors.length === 0) return false;
  return selfColors.some((c) => refColors.includes(c));
}

/** card/holomem が ref の持たない色（無色除外）を1色以上持つか判定 (Q643/Q666) */
function hasDiffColorFromRef(engine, card, holomem, refObj) {
  if (!refObj?.card) return false;
  const selfAll = holomem ? isTreatedAllColors(engine, holomem) : false;
  const refAll = refObj.holomem ? isTreatedAllColors(engine, refObj.holomem) : false;
  const selfColors = selfAll ? COLORS : getCardColors(card);
  if (selfColors.length === 0) return false;
  if (refAll) return false;
  const refColors = getCardColors(refObj.card);
  return selfColors.some((c) => !refColors.includes(c));
}

// ---------- A. CardMatch ----------

/**
 * カード属性条件マッチャー (設計書 §2.2A)
 * @param {object} ctx EffectContext 相当
 * @param {object} card カードオブジェクト
 * @param {object|Function|null} spec CardMatchSpec または述語 (card, ctx) => boolean
 * @param {object} opts { holomem?, skipCombinators? }
 */
export function matchCard(ctx, card, spec, opts = {}) {
  if (!spec) return true;
  if (typeof spec === 'function') return !!spec(card, ctx);
  if (!card) return false;

  const engine = ctx?.engine || null;
  const holomem = opts.holomem || null;
  const targetForLevel = holomem || card;

  // 基本種別・補助タイプ
  if (spec.kind != null) {
    if (!toArray(spec.kind).includes(card.kind)) return false;
  }
  if (spec.supportType != null) {
    if (card.kind !== 'support') return false;
    if (!toArray(spec.supportType).includes(card.supportType)) return false;
  }
  if (spec.limited != null && !!card.limited !== spec.limited) return false;
  if (spec.buzz != null && !!card.buzz !== spec.buzz) return false;

  // 色（単一ソース: _hasColor / _hasColorCard / 多色 / 全色 / 無色除外）
  if (spec.color != null) {
    const colors = toArray(spec.color);
    const ok = holomem
      ? colors.some((col) => hasColorHolomem(engine, holomem, col))
      : colors.some((col) => hasColorCard(engine, card, col));
    if (!ok) return false;
  }
  if (spec.allColors != null) {
    const colors = toArray(spec.allColors);
    const ok = holomem
      ? colors.every((col) => hasColorHolomem(engine, holomem, col))
      : colors.every((col) => hasColorCard(engine, card, col));
    if (!ok) return false;
  }
  if (spec.sameColorAs != null) {
    const refs = Array.isArray(spec.sameColorAs) ? spec.sameColorAs : [spec.sameColorAs];
    const ok = refs.some((r) => sharesColorWithRef(engine, card, holomem, resolveRef(ctx, r)));
    if (!ok) return false;
  }
  if (spec.diffColorFrom != null) {
    const refs = Array.isArray(spec.diffColorFrom) ? spec.diffColorFrom : [spec.diffColorFrom];
    const ok = refs.every((r) => hasDiffColorFromRef(engine, card, holomem, resolveRef(ctx, r)));
    if (!ok) return false;
  }

  // 名前（_nameIs / 別名 2.11.2.3）
  if (spec.name != null) {
    if (!toArray(spec.name).some((n) => nameIs(engine, card, n))) return false;
  }
  if (spec.nameIncludes != null) {
    const cn = card.name || '';
    if (!toArray(spec.nameIncludes).some((part) => cn.includes(part))) return false;
  }
  if (spec.sameNameAs != null) {
    const refObj = resolveRef(ctx, spec.sameNameAs);
    const refNames = cardNameSet(refObj?.card);
    if (refNames.length === 0 || !refNames.some((n) => nameIs(engine, card, n))) return false;
  }
  if (spec.excludeName != null) {
    if (toArray(spec.excludeName).some((n) => nameIs(engine, card, n))) return false;
  }

  // タグ
  if (spec.tag != null) {
    const tags = card.tags || [];
    if (!toArray(spec.tag).some((t) => tags.includes(normalizeTag(t)))) return false;
  }
  if (spec.allTags != null) {
    const tags = card.tags || [];
    if (!toArray(spec.allTags).every((t) => tags.includes(normalizeTag(t)))) return false;
  }

  // Bloom レベル（マルチBloomレベル hBP09-022 対応）
  if (spec.level != null) {
    if (!toArray(spec.level).some((lv) => hasBloomLevel(engine, targetForLevel, lv))) return false;
  }
  if (spec.excludeLevel != null) {
    if (toArray(spec.excludeLevel).some((lv) => hasBloomLevel(engine, targetForLevel, lv))) return false;
  }
  if (spec.minLevel != null) {
    if (!meetsMinBloomLevel(engine, targetForLevel, spec.minLevel)) return false;
  }

  // キーワード・エクストラ所持
  if (spec.hasExtra != null && cardHasKeyword(card, 'エクストラ') !== spec.hasExtra) return false;
  if (spec.hasGift != null && cardHasKeyword(card, 'ギフト') !== spec.hasGift) return false;
  if (spec.hasCollabEffect != null && cardHasKeyword(card, 'コラボエフェクト') !== spec.hasCollabEffect) return false;
  if (spec.hasBloomEffect != null && cardHasKeyword(card, 'ブルームエフェクト') !== spec.hasBloomEffect) return false;

  // バトンタッチコスト無色個数
  if (spec.batonColorlessCount != null) {
    const count = holomem && ctx?.batonCostCount
      ? ctx.batonCostCount(holomem, COLORLESS)
      : (card.batonTouch || []).filter((c) => c === COLORLESS).length;
    if (!checkNumericRange(count, spec.batonColorlessCount)) return false;
  }

  // 重複除外補助
  if (spec.distinctFrom != null) {
    const others = toArray(spec.distinctFrom);
    if (others.some((o) => {
      if (!o) return false;
      const otherName = typeof o === 'string' ? o : o.name;
      return otherName != null && card.name === otherName;
    })) return false;
  }

  // 論理合成・カスタム述語（matchHolomem から呼ばれた際は上位で評価するため skipCombinators 可）
  if (!opts.skipCombinators) {
    if (spec.allOf && !spec.allOf.every((sub) => matchCard(ctx, card, sub, opts))) return false;
    if (spec.anyOf && !spec.anyOf.some((sub) => matchCard(ctx, card, sub, opts))) return false;
    if (spec.not && matchCard(ctx, card, spec.not, opts)) return false;
    if (spec.where && !spec.where(card, ctx)) return false;
  }

  return true;
}

// ---------- B. HolomemMatch ----------

/** ホロメンが今ターンアーツを使用したか判定 (9.2.1.5 互換) */
function holomemUsedArtsThisTurn(ctx, holomem) {
  const turn = ctx?.state?.turn;
  if (holomem?.artsUsedTurn === turn || holomem?._artsUsedTurn === turn) return true;
  const used = ctx?.state?.perfUsedBy;
  if (Array.isArray(used) && used.includes(holomem)) return true;
  if (used instanceof Set && used.has(holomem)) return true;
  if (used && typeof used === 'object' && Object.values(used).includes(holomem)) return true;
  return false;
}

/**
 * ステージホロメン個体条件マッチャー (設計書 §2.2B)
 * @param {object} ctx EffectContext
 * @param {object} entry { pos, holomem, top }
 * @param {object|Function|null} spec HolomemMatchSpec または述語 (entry, ctx) => boolean
 */
export function matchHolomem(ctx, entry, spec) {
  if (!spec) return true;
  if (typeof spec === 'function') return !!spec(entry, ctx);
  if (!entry || !entry.holomem) return false;

  const h = entry.holomem;
  const top = entry.top || h.stack?.[0];
  const engine = ctx?.engine || null;

  // カード属性条件（論理合成・where は Holomem レベルで再帰評価する）
  if (!matchCard(ctx, top, spec, { holomem: h, skipCombinators: true })) return false;

  // ポジション (13.5 領域限定共通)
  if (spec.zone != null) {
    if (!entry.pos || !toArray(spec.zone).includes(entry.pos.zone)) return false;
  }

  // 個体同一性
  if (spec.self === true && h !== ctx?.sourceHolomem) return false;
  if (spec.excludeSelf === true && h === ctx?.sourceHolomem) return false;
  if (spec.only != null) {
    const allowed = toArray(spec.only);
    const matched = allowed.some((o) => {
      if (!o) return false;
      if (o === h) return true;
      if (typeof o === 'number' || typeof o === 'string') return h.uid === o;
      return h.uid != null && o.uid != null && h.uid === o.uid;
    });
    if (!matched) return false;
  }

  // 状態・ダメージ・HP
  if (spec.rested != null && !!h.rested !== spec.rested) return false;
  if (spec.damaged != null && ((h.damage || 0) > 0) !== spec.damaged) return false;
  if (spec.damageTaken != null && !checkNumericRange(h.damage || 0, spec.damageTaken)) return false;
  if (spec.remainHp != null) {
    const effHp = engine?.effectiveHp ? engine.effectiveHp(h) : (top?.hp || 0);
    if (!checkNumericRange(effHp - (h.damage || 0), spec.remainHp)) return false;
  }

  // 装着カード
  if (spec.hasAttachment != null) {
    const ok = (h.attachments || []).some((a) => matchCard(ctx, a, spec.hasAttachment));
    if (!ok) return false;
  }
  if (spec.attachmentCount != null) {
    const ac = spec.attachmentCount;
    const list = ac.match
      ? (h.attachments || []).filter((a) => matchCard(ctx, a, ac.match))
      : (h.attachments || []);
    if (!checkNumericRange(list.length, ac)) return false;
  }

  // エール（実効色＋エイリアス＋cheerCountMultiplier）
  if (spec.hasCheer != null) {
    const hc = spec.hasCheer;
    const targetColors = hc.color != null ? toArray(hc.color) : null;
    const count = getEffectiveCheerCount(ctx, h, (cheer) => {
      if (hc.match && !matchCard(ctx, cheer, hc.match)) return false;
      if (targetColors) {
        const eff = getCheerEffectiveColors(ctx, h, cheer);
        if (!targetColors.some((c) => eff.has(c))) return false;
      }
      return true;
    });
    if (hc.gte == null && hc.lte == null && hc.eq == null && hc.gt == null && hc.lt == null) {
      if (count < 1) return false;
    } else if (!checkNumericRange(count, hc)) {
      return false;
    }
  }
  if (spec.allCheerColors != null) {
    const allEff = new Set();
    for (const cheer of h.cheers || []) {
      for (const c of getCheerEffectiveColors(ctx, h, cheer)) allEff.add(c);
    }
    if (!toArray(spec.allCheerColors).every((c) => allEff.has(c))) return false;
  }
  if (spec.cheerCount != null) {
    const count = getEffectiveCheerCount(ctx, h);
    if (!checkNumericRange(count, spec.cheerCount)) return false;
  }

  // ターン履歴・スタック・Bloom 可否
  const turn = ctx?.state?.turn;
  if (spec.placedThisTurn != null && (h.placedTurn === turn) !== spec.placedThisTurn) return false;
  if (spec.bloomedThisTurn != null && (h.bloomedTurn === turn) !== spec.bloomedThisTurn) return false;
  if (spec.artsUsedThisTurn != null && holomemUsedArtsThisTurn(ctx, h) !== spec.artsUsedThisTurn) return false;
  if (spec.minStackedLower != null && ((h.stack?.length || 1) - 1) < spec.minStackedLower) return false;
  if (spec.canBloomWith != null) {
    if (!engine?._canBloom?.(h, spec.canBloomWith, { ownerIdx: ctx?.playerIdx })) return false;
  }

  // 論理合成・カスタム述語（Holomem レベルで再帰）
  if (spec.allOf && !spec.allOf.every((sub) => matchHolomem(ctx, entry, sub))) return false;
  if (spec.anyOf && !spec.anyOf.some((sub) => matchHolomem(ctx, entry, sub))) return false;
  if (spec.not && matchHolomem(ctx, entry, spec.not)) return false;
  if (spec.where && !spec.where(entry, ctx)) return false;

  return true;
}

/**
 * ステージエントリ一覧を HolomemMatch で絞り込み、maxBy 指定時は最大値タイ全員を返す (hBP09-104)
 */
export function filterHolomems(ctx, entries, spec) {
  const filtered = spec ? entries.filter((e) => matchHolomem(ctx, e, spec)) : [...entries];
  if (!spec || typeof spec !== 'object' || !spec.maxBy || filtered.length <= 1) return filtered;

  const engine = ctx?.engine || null;
  const metric = (e) => {
    if (spec.maxBy === 'remainHp') {
      const effHp = engine?.effectiveHp ? engine.effectiveHp(e.holomem) : (e.top?.hp || 0);
      return effHp - (e.holomem.damage || 0);
    }
    if (spec.maxBy === 'cheers') return getEffectiveCheerCount(ctx, e.holomem);
    if (spec.maxBy === 'damage') return e.holomem.damage || 0;
    return 0;
  };
  let best = -Infinity;
  for (const e of filtered) {
    const v = metric(e);
    if (v > best) best = v;
  }
  return filtered.filter((e) => metric(e) === best);
}

// ---------- C. AreaGuard (13.5 領域限定4パターン) ----------

const ZONE_GUARD_RX = /^\[(センターポジション・コラボポジション|センターポジション|コラボポジション|バックポジション)限定\]/;

/**
 * テキスト先頭の領域限定キーワード4パターンを解析して剥がす (13.5)
 * @returns {{ zones: string[] | null, text: string }}
 */
export function parseZoneGuard(text) {
  const raw = String(text || '');
  const m = ZONE_GUARD_RX.exec(raw);
  if (!m) return { zones: null, text: raw };
  let zones;
  if (m[1] === 'センターポジション') zones = ['center'];
  else if (m[1] === 'コラボポジション') zones = ['collab'];
  else if (m[1] === 'センターポジション・コラボポジション') zones = ['center', 'collab'];
  else zones = ['back'];
  return { zones, text: raw.slice(m[0].length) };
}

/** 発生源ホロメンの現在ゾーンが許可ゾーン配列に含まれるか判定 (13.5) */
export function checkAreaGuard(ctx, zones) {
  if (!zones || zones.length === 0) return true;
  const pos = ctx?.sourceHolomemPos?.();
  return !!pos && zones.includes(pos.zone);
}

/** ctx.inSourceZone('center', 'collab') または ctx.inSourceZone(['center', 'collab']) */
export function inSourceZone(ctx, ...zones) {
  const flat = zones.flat().filter(Boolean);
  return checkAreaGuard(ctx, flat);
}
