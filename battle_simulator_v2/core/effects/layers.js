/**
 * 継続効果 4層適用エンジン (Phase 3-B / 総合ルール 10.10.1)
 *
 * レイヤー順:
 *   Layer 1: 素情報（カードの印刷値）
 *   Layer 2: 能力の付与 / 無効 / ダメージ免疫（damageImmune）
 *   Layer 3: 非数値特性（色・全色扱い・別名・bloomLevelAlias・cheerColorAlias）
 *   Layer 4: 数値修正（HP・アーツ・特殊ダメ・コスト・軽減・倍率・ダウンライフ・回復量）
 *            ※ 同一レイヤー内は依存関係およびタイムスタンプ順（_timestamp 昇順）
 *
 * 2系統（常時装着・アウラ・推しステージ / state.modifiers 一時修正）を統一管理し、
 * match クロージャに加えて targetUid / targetUids（clone() 互換）をサポートする。
 */

import { COLORLESS } from '../constants.js';

function topCard(holomem) {
  return holomem?.stack?.[0] || null;
}

/**
 * 継続効果が対象ホロメンに一致するか判定する（targetUid / targetUids / match のすべてをサポート）。
 */
export function modMatchesHolomem(mod, holomem, zone = undefined, kind = undefined) {
  if (mod.targetUid != null && holomem?.uid !== mod.targetUid) return false;
  if (mod.targetUids && (holomem?.uid == null || !mod.targetUids.includes(holomem.uid))) return false;
  if (mod.match && !mod.match(holomem, zone, kind)) return false;
  return true;
}

/** タイムスタンプ昇順（未設定は挿入順）に並べる */
function sortByTimestamp(mods) {
  return mods
    .map((m, i) => ({ m, ts: m._timestamp ?? i, i }))
    .sort((a, b) => (a.ts - b.ts) || (a.i - b.i))
    .map((x) => x.m);
}

export class EffectSystem {
  constructor(engine, registry) {
    this.engine = engine;
    this.registry = registry;
  }

  /** 継続効果の登録時に単調増加タイムスタンプを振る（10.10.1） */
  stampModifier(mod) {
    if (mod && mod._timestamp == null) {
      const s = this.engine.state;
      const next = (s._nextModTimestamp || 0) + 1;
      s._nextModTimestamp = next;
      mod._timestamp = next;
    }
    return mod;
  }

  /** 継続修正の数値を解決（数値または (holomem, engine) => number） */
  _resolveAmount(mod, holomem) {
    return typeof mod.amount === 'function'
      ? (mod.amount(holomem, this.engine) || 0)
      : (mod.amount || 0);
  }

  /** 装着カードの定義一覧 */
  _attachedDefs(holomem) {
    const out = [];
    for (const att of holomem?.attachments || []) {
      const def = this.registry.get(att.number);
      if (def?.attached) out.push({ card: att, attached: def.attached });
    }
    return out;
  }

  /** 常時アウラの合計（Layer 4） */
  _auraSum(ownerIdx, fn) {
    let total = 0;
    const p = this.engine.state.players[ownerIdx];
    if (!p) return 0;
    for (const src of this.engine._stageHolomems(p)) {
      const def = this.registry.get(src.stack[0].number);
      if (def) total += fn(def, src) || 0;
    }
    return total;
  }

  /** holomem の持ち主インデックス（ステージ上に無ければ -1） */
  _ownerOf(holomem) {
    return this.engine.state.players.findIndex(
      (p) => this.engine._stageHolomems(p).includes(holomem));
  }

  /** タイムスタンプ順に並んだ有効 modifiers（fromTurn 未到達の継続効果は除外 / Q37） */
  _orderedModifiers() {
    const turn = this.engine.state.turn;
    const active = (this.engine.state.modifiers || []).filter(
      (m) => m.fromTurn == null || turn >= m.fromTurn,
    );
    return sortByTimestamp(active);
  }

  // ============ Layer 2: 付与 / 無効 / ダメージ免疫 ============

  /** 能力無効状態か（Layer 2） */
  isAbilityNullified(holomem, ownerIdx = undefined) {
    const effOwner = ownerIdx != null ? ownerIdx : this._ownerOf(holomem);
    return this._orderedModifiers().some((m) =>
      m.kind === 'nullifyAbilities'
      && (m.ownerIdx == null || m.ownerIdx === effOwner)
      && modMatchesHolomem(m, holomem));
  }

  /**
   * 正式化されたダメージ免疫判定（Layer 2 / 5.22.3–4）。
   * 戻り値: { immune: boolean, ignoreByNoReduce: boolean, reason: string }
   */
  damageImmuneInfo(holomem, zone, kind = 'arts', attacker = null) {
    const ownerIdx = this._ownerOf(holomem);
    for (const { card, attached } of this._attachedDefs(holomem)) {
      const res = attached.damageImmune?.(holomem, zone, this.engine, kind, attacker);
      if (res) {
        const ignoreByNoReduce = typeof res === 'object' ? (res.ignoreByNoReduce !== false) : true;
        return { immune: true, ignoreByNoReduce, reason: card.name };
      }
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'damageImmune' || mod.used) continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx) continue;
      if (mod.matchKind && mod.matchKind !== kind) continue;
      if (!modMatchesHolomem(mod, holomem, zone, kind)) continue;
      if (mod.attackerMatch && !mod.attackerMatch(attacker, this.engine)) continue;
      return {
        immune: true,
        ignoreByNoReduce: mod.ignoreByNoReduce !== false,
        reason: mod.description || 'ダメージ免疫',
      };
    }
    if (ownerIdx >= 0) {
      const p = this.engine.state.players[ownerIdx];
      for (const src of this.engine._stageHolomems(p)) {
        const def = this.registry.get(src.stack[0].number);
        const res = def?.auraDamageImmune?.(src, holomem, zone, this.engine, kind, attacker);
        if (res) {
          const ignoreByNoReduce = typeof res === 'object' ? (res.ignoreByNoReduce !== false) : true;
          return { immune: true, ignoreByNoReduce, reason: src.stack[0].name };
        }
      }
    }
    return { immune: false, ignoreByNoReduce: false, reason: '' };
  }

  /** 単発ダメージ閾値無効化チェック（hBP09-088: 200以上受けない / hBP10-010: 30〜50受けない） */
  isBlockedBySingleHitThreshold(holomem, dmg, zone, kind = 'arts', attacker = null) {
    const ownerIdx = this._ownerOf(holomem);
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'singleHitThreshold' || mod.used) continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx) continue;
      if (mod.matchKind && mod.matchKind !== kind) continue;
      if (!modMatchesHolomem(mod, holomem, zone, kind)) continue;
      if (mod.attackerMatch && !mod.attackerMatch(attacker, this.engine)) continue;
      const minOk = mod.min == null || dmg >= mod.min;
      const maxOk = mod.max == null || dmg <= mod.max;
      if (minOk && maxOk) return { blocked: true, reason: mod.description || '単発ダメージ無効' };
    }
    return { blocked: false, reason: '' };
  }

  /** 「軽減不可（noReduce）」が攻撃側／発生源に有効か（アーツ・特殊ダメージ共通） */
  hasNoReduceModifier(sourceHolomem, ownerIdx, target = null, kind = 'arts') {
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'noReduce') continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx) continue;
      if (mod.matchKind && mod.matchKind !== kind) continue;
      if (sourceHolomem && !modMatchesHolomem(mod, sourceHolomem, undefined, kind)) continue;
      if (!sourceHolomem && (mod.match || mod.targetUid != null || mod.targetUids)) continue;
      if (mod.targetMatch && !mod.targetMatch(target, this.engine)) continue;
      return true;
    }
    if (sourceHolomem) {
      for (const att of sourceHolomem.attachments || []) {
        const adef = this.registry.get(att.number)?.attached;
        if (adef?.noReduce?.(sourceHolomem, this.engine, kind, target)) return true;
        if (kind === 'arts' && adef?.artsDamageNotReduced?.(sourceHolomem, this.engine)) return true;
      }
      const sdef = this.registry.get(sourceHolomem.stack[0].number);
      if (sdef?.noReduce?.(sourceHolomem, this.engine, kind, target)) return true;
    }
    return false;
  }

  // ============ Layer 3: 非数値（色・全色・別名・Bloomレベル） ============

  /** 「すべての色を持つホロメンとして扱う」判定（Layer 3 / 2.4.2.3） */
  isTreatedAllColors(holomem) {
    if (!holomem) return false;
    if (this._orderedModifiers().some((m) =>
      (m.kind === 'treatedAllColors' || m.kind === 'colorOverrideAll')
      && modMatchesHolomem(m, holomem))) {
      return true;
    }
    for (const pl of this.engine.state.players) {
      for (const src of this.engine._stageHolomems(pl)) {
        for (const c of [src.stack[0], ...(src.attachments || [])]) {
          const fn = this.registry.get(c.number)?.auraTreatedAllColors;
          if (fn && fn(src, holomem, this.engine)) return true;
        }
      }
    }
    return false;
  }

  /** 実効名集合（Layer 3 / 2.11.2.3 別名エクストラ含む） */
  effectiveNames(cardOrHolomem) {
    const card = cardOrHolomem?.stack ? topCard(cardOrHolomem) : cardOrHolomem;
    if (!card) return [];
    const names = new Set([card.name, ...(card.nameAliases || [])].filter(Boolean));
    if (cardOrHolomem?.stack) {
      for (const m of this._orderedModifiers()) {
        if (m.kind === 'nameAlias' && modMatchesHolomem(m, cardOrHolomem)) {
          for (const n of [].concat(m.alias || m.aliases || [])) if (n) names.add(n);
        }
      }
    }
    return [...names];
  }

  /**
   * 実効Bloomレベル集合（Layer 3 / hBP09-022 マルチBloomレベル対応）。
   * 素の bloomLevel に加えて、card.bloomLevelAliases / modifiers(kind:'bloomLevelAlias') /
   * attached.bloomLevelAliases / auraBloomLevelAliases を合算する。
   */
  effectiveBloomLevels(cardOrHolomem) {
    const isHolomem = !!cardOrHolomem?.stack;
    const card = isHolomem ? topCard(cardOrHolomem) : cardOrHolomem;
    if (!card) return [];
    const levels = new Set();
    if (card.bloomLevel) levels.add(card.bloomLevel);
    for (const lv of card.bloomLevelAliases || []) levels.add(lv);
    if (isHolomem) {
      const effOwner = this._ownerOf(cardOrHolomem);
      for (const lv of cardOrHolomem.bloomLevelAliases || []) levels.add(lv);
      for (const { attached } of this._attachedDefs(cardOrHolomem)) {
        for (const lv of attached.bloomLevelAliases?.(cardOrHolomem, this.engine) || []) levels.add(lv);
      }
      for (const m of this._orderedModifiers()) {
        if (m.kind !== 'bloomLevelAlias') continue;
        if (m.ownerIdx != null && effOwner >= 0 && m.ownerIdx !== effOwner) continue;
        if (!modMatchesHolomem(m, cardOrHolomem)) continue;
        for (const lv of [].concat(m.level || m.levels || [])) if (lv) levels.add(lv);
      }
      for (const pl of this.engine.state.players) {
        for (const src of this.engine._stageHolomems(pl)) {
          const fn = this.registry.get(src.stack[0].number)?.auraBloomLevelAliases;
          if (fn) for (const lv of fn(src, cardOrHolomem, this.engine) || []) levels.add(lv);
        }
      }
    }
    return [...levels];
  }

  /** ホロメン/カードが指定 Bloom レベルを持つか（Layer 3） */
  hasBloomLevel(cardOrHolomem, level) {
    if (!cardOrHolomem || !level) return false;
    return this.effectiveBloomLevels(cardOrHolomem).includes(level);
  }

  /** エールの実効色集合（Layer 3 / 推しステージ＋装着ツールの cheerColorAlias） */
  cheerEffectiveColors(holomem, cheer, ownerIdx = undefined) {
    const colors = new Set(cheer?.color ? [cheer.color] : []);
    const effOwner = ownerIdx != null ? ownerIdx : this._ownerOf(holomem);
    if (effOwner >= 0) {
      const oshiStage = this.engine._oshiStage(effOwner);
      if (oshiStage?.cheerColorAlias) {
        for (const c of oshiStage.cheerColorAlias(holomem, cheer, this.engine, effOwner) || []) colors.add(c);
      }
    }
    for (const { attached } of this._attachedDefs(holomem)) {
      if (attached.cheerColorAlias) {
        for (const c of attached.cheerColorAlias(holomem, cheer, this.engine, effOwner) || []) colors.add(c);
      }
    }
    return colors;
  }

  // ============ Layer 4: 数値修正 ============

  /** アーツ+N の合計（装着 + ターン修正 + アウラ + 推しステージ） */
  artsBonus(holomem, ownerIdx) {
    let total = 0;
    for (const { attached } of this._attachedDefs(holomem)) {
      total += attached.artsPlus?.(holomem, this.engine) || 0;
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'artsPlus') continue;
      if (mod.ownerIdx !== ownerIdx) continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      total += this._resolveAmount(mod, holomem);
    }
    total += this._auraSum(ownerIdx, (def, src) => def.auraArtsPlus?.(src, holomem, this.engine));
    const oshiStage = this.engine._oshiStage(ownerIdx);
    if (oshiStage?.artsPlus) total += oshiStage.artsPlus(holomem, this.engine, ownerIdx) || 0;
    return total;
  }

  /** HP+N の合計 */
  hpBonus(holomem, ownerIdx) {
    let total = 0;
    for (const { attached } of this._attachedDefs(holomem)) {
      total += attached.hpPlus?.(holomem, this.engine) || 0;
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'hpPlus') continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      total += this._resolveAmount(mod, holomem);
    }
    total += this._auraSum(ownerIdx, (def, src) => def.auraHpPlus?.(src, holomem, this.engine));
    return total;
  }

  /** 対象ホロメンが「受けるダメージ」の増減（5.22.3 軽減 / 増加） */
  damageReceivedDelta(holomem, zone, kind = 'arts', attacker = null) {
    let total = 0;
    const ownerIdx0 = this._ownerOf(holomem);
    for (const { attached } of this._attachedDefs(holomem)) {
      total += attached.damageDelta?.(holomem, zone, this.engine, kind, attacker) || 0;
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'damageReceivedDelta') continue;
      if (mod.used) continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx0) continue;
      if (mod.matchKind && mod.matchKind !== kind) continue;
      if (!modMatchesHolomem(mod, holomem, zone, kind)) continue;
      total += this._resolveAmount(mod, holomem);
    }
    if (ownerIdx0 >= 0) {
      total += this._auraSum(ownerIdx0, (def, src) => def.auraDamageDelta?.(src, holomem, zone, this.engine, kind, attacker));
    }
    return total;
  }

  /** 「最初に受けるダメージだけ」等の一発消費(once)修正を使用済みにする */
  consumeOnceDamageReceivedMods(holomem, zone, kind) {
    const ownerIdx0 = this._ownerOf(holomem);
    const turn = this.engine.state.turn;
    for (const mod of this.engine.state.modifiers) {
      if ((mod.kind !== 'damageReceivedDelta' && mod.kind !== 'damageImmune' && mod.kind !== 'singleHitThreshold')
        || !mod.once || mod.used) continue;
      if (mod.fromTurn != null && turn < mod.fromTurn) continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx0) continue;
      if (mod.matchKind && mod.matchKind !== kind) continue;
      if (!modMatchesHolomem(mod, holomem, zone, kind)) continue;
      mod.used = true;
    }
  }

  /** 特殊ダメージ+N の合計 */
  specialDamageBonus(sourceHolomem, targetEntry, ownerIdx) {
    let total = 0;
    for (const { attached } of this._attachedDefs(sourceHolomem)) {
      total += attached.specialDmgPlus?.(sourceHolomem, targetEntry, this.engine) || 0;
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'specialDmgPlus') continue;
      if (mod.ownerIdx !== ownerIdx) continue;
      if (!modMatchesHolomem(mod, sourceHolomem)) continue;
      total += this._resolveAmount(mod, sourceHolomem);
    }
    total += this._auraSum(ownerIdx, (def, src) => def.auraSpecialDmgPlus?.(src, sourceHolomem, targetEntry, this.engine));
    return total;
  }

  /** 推しホロメン発の特殊ダメージ+N */
  specialDamageBonusForOshi(targetEntry, ownerIdx, oshiCard) {
    return this._auraSum(ownerIdx, (def, src) => def.auraOshiSpecialDmgPlus?.(src, oshiCard, targetEntry, this.engine));
  }

  /** アーツ必要エールの軽減集約（正=軽減, 負=増加） */
  artsCostReduction(targetHolomem, ownerIdx) {
    const red = {};
    const add = (color, amount) => {
      if (!color || !amount) return;
      red[color] = (red[color] || 0) + amount;
    };
    const p = this.engine.state.players[ownerIdx];
    for (const src of this.engine._stageHolomems(p)) {
      const def = this.registry.get(src.stack[0].number);
      if (def?.artsCostReduceAura) {
        for (const r of def.artsCostReduceAura(src, targetHolomem, this.engine) || []) add(r.color, r.amount);
      }
      if (def?.artsCostDeltaAura) {
        for (const r of def.artsCostDeltaAura(src, targetHolomem, this.engine) || []) add(r.color, -(r.delta ?? 0));
      }
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'artCostReduce' && mod.kind !== 'artsCostDelta') continue;
      if (mod.ownerIdx !== ownerIdx) continue;
      if (!modMatchesHolomem(mod, targetHolomem)) continue;
      if (mod.kind === 'artCostReduce') add(mod.color, mod.amount);
      else add(mod.color || COLORLESS, mod.delta != null ? -mod.delta : (mod.amount || 0));
    }
    const oshiStage = this.engine._oshiStage(ownerIdx);
    for (const r of oshiStage?.artsCostReduce?.(targetHolomem, this.engine, ownerIdx) || []) add(r.color, r.amount);
    for (const att of targetHolomem.attachments || []) {
      const adef = this.registry.get(att.number);
      for (const r of adef?.artsCostReduceAttached?.(targetHolomem, this.engine) || []) add(r.color, r.amount);
      for (const r of adef?.attached?.artsCostDelta?.(targetHolomem, this.engine) || []) add(r.color, -(r.delta ?? 0));
    }
    const oppP = this.engine.state.players[1 - ownerIdx];
    if (oppP) {
      for (const src of this.engine._stageHolomems(oppP)) {
        const sdef = this.registry.get(src.stack[0].number);
        for (const r of sdef?.oppArtsCostDelta?.(src, targetHolomem, this.engine) || []) add(r.color, r.amount);
      }
    }
    return red;
  }

  /** アーツ必要エールをすべて無色にするか（hBP09-024 等のターン修正も含む） */
  isArtsCostAllColorless(holomem, ownerIdx = undefined) {
    const effOwner = ownerIdx != null ? ownerIdx : this._ownerOf(holomem);
    for (const { attached } of this._attachedDefs(holomem)) {
      if (attached.artsCostAllColorless?.(holomem, this.engine)) return true;
    }
    return this._orderedModifiers().some((m) =>
      m.kind === 'artsCostAllColorless'
      && (m.ownerIdx == null || m.ownerIdx === effOwner)
      && modMatchesHolomem(m, holomem));
  }

  /** バトンタッチ必要エールの軽減集約（正=軽減, 負=増加） */
  batonCostReduction(holomem, ownerIdx) {
    const red = {};
    const add = (color, amount) => {
      if (!color || !amount) return;
      red[color] = (red[color] || 0) + amount;
    };
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'batonCostReduce' && mod.kind !== 'batonCostDelta') continue;
      if (mod.ownerIdx !== ownerIdx) continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      if (mod.kind === 'batonCostReduce') add(mod.color, mod.amount);
      else add(mod.color || COLORLESS, mod.delta != null ? -mod.delta : (mod.amount || 0));
    }
    for (const att of holomem.attachments || []) {
      const adef = this.registry.get(att.number);
      for (const r of adef?.batonCostReduceAttached?.(holomem, this.engine) || []) add(r.color, r.amount);
    }
    const oppP = this.engine.state.players[1 - ownerIdx];
    if (oppP) {
      for (const src of this.engine._stageHolomems(oppP)) {
        const defs = [this.registry.get(src.stack[0].number), ...(src.attachments || []).map((a) => this.registry.get(a.number))];
        for (const def of defs) {
          for (const r of def?.oppBatonCostDelta?.(src, holomem, this.engine) || []) add(r.color, r.amount);
        }
      }
    }
    return red;
  }

  /** エール価値倍率（非重複: 最大値 / hBP10-084 / Q799-802 / エール単位の色指定対応） */
  cheerCountMultiplier(holomem, ownerIdx = undefined, cheer = undefined) {
    const effOwner = ownerIdx != null ? ownerIdx : this._ownerOf(holomem);
    let mult = 1;
    const selfDef = this.registry.get(topCard(holomem)?.number);
    if (selfDef?.cheerCountMultiplier) {
      const v = typeof selfDef.cheerCountMultiplier === 'function'
        ? selfDef.cheerCountMultiplier(holomem, this.engine, effOwner, cheer)
        : selfDef.cheerCountMultiplier;
      mult = Math.max(mult, v || 1);
    }
    const ownerPlayer = this.engine.state?.players?.[effOwner];
    if (ownerPlayer) {
      for (const src of this.engine._stageHolomems(ownerPlayer)) {
        if (src === holomem) continue;
        const sDef = this.registry.get(topCard(src)?.number);
        if (!sDef?.cheerCountMultiplier) continue;
        const v = typeof sDef.cheerCountMultiplier === 'function'
          ? sDef.cheerCountMultiplier(holomem, this.engine, effOwner, cheer)
          : sDef.cheerCountMultiplier;
        mult = Math.max(mult, v || 1);
      }
    }
    for (const { attached } of this._attachedDefs(holomem)) {
      if (attached.cheerCountMultiplier) {
        const v = typeof attached.cheerCountMultiplier === 'function'
          ? attached.cheerCountMultiplier(holomem, this.engine, effOwner, cheer)
          : attached.cheerCountMultiplier;
        mult = Math.max(mult, v || 1);
      }
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'cheerCountMultiplier') continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== effOwner) continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      if (cheer != null && mod.cheerMatch && !mod.cheerMatch(cheer, this.engine)) continue;
      if (cheer != null && mod.color && !this.cheerEffectiveColors(holomem, cheer, effOwner).has(mod.color)) continue;
      const val = mod.multiplier != null ? mod.multiplier : this._resolveAmount(mod, holomem);
      mult = Math.max(mult, val || 1);
    }
    return mult;
  }

  /** ダウン時のライフダメージ増減（downLifeDelta: hBP10-033 / downLifeAdd: hBP10-100） */
  downLifeAdjustment(holomem, ownerIdx) {
    let delta = 0;
    const evalDelta = (v) => (typeof v === 'function' ? (v(holomem, this.engine, ownerIdx) || 0) : (v || 0));
    const selfDef = this.registry.get(topCard(holomem)?.number);
    if (selfDef?.downLifeDelta != null) delta += evalDelta(selfDef.downLifeDelta);
    if (selfDef?.downLifeAdd != null) delta += evalDelta(selfDef.downLifeAdd);
    for (const { attached } of this._attachedDefs(holomem)) {
      if (attached.downLifeDelta != null) delta += evalDelta(attached.downLifeDelta);
      if (attached.downLifeAdd != null) delta += evalDelta(attached.downLifeAdd);
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'downLifeDelta' && mod.kind !== 'downLifeAdd') continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx) continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      delta += this._resolveAmount(mod, holomem);
    }
    delta += this._auraSum(ownerIdx, (def, src) => def.auraDownLifeDelta?.(src, holomem, this.engine));
    return delta;
  }

  /** 回復量修正（healAmountDelta / hBP09-031） */
  healAmountDelta(holomem, sourceCard = null, ownerIdx = undefined) {
    const effOwner = ownerIdx != null ? ownerIdx : this._ownerOf(holomem);
    let total = 0;
    for (const { attached } of this._attachedDefs(holomem)) {
      total += attached.healAmountDelta?.(holomem, sourceCard, this.engine, effOwner) || 0;
    }
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'healAmountDelta') continue;
      if (mod.ownerIdx != null && mod.ownerIdx !== effOwner) continue;
      if (!modMatchesHolomem(mod, holomem)) continue;
      if (mod.sourceName && sourceCard?.name !== mod.sourceName) continue;
      if (mod.sourceMatch && !mod.sourceMatch(sourceCard, this.engine)) continue;
      total += this._resolveAmount(mod, holomem);
    }
    if (effOwner >= 0) {
      total += this._auraSum(effOwner, (def, src) => def.auraHealAmountDelta?.(src, holomem, sourceCard, this.engine));
    }
    return total;
  }

  /** SP推しスキルコスト上書き（hBP10-017） */
  spOshiCostOverride(skill, ownerIdx, baseCost) {
    let cost = baseCost;
    for (const mod of this._orderedModifiers()) {
      if (mod.kind !== 'spOshiCostOverride' || mod.ownerIdx !== ownerIdx) continue;
      if (mod.match && !mod.match(skill, this.engine)) continue;
      if (mod.cost != null) cost = mod.cost;
      else if (mod.amount != null) cost = mod.amount;
    }
    return Math.max(0, cost);
  }

  /** HPの減っているバックホロメンを対象にできるか */
  artCanTargetDamagedBack(holomem, ownerIdx) {
    return this.hasArtTargetMod('artTargetDamagedBack', holomem, ownerIdx);
  }

  /** 指定 kind のアーツ対象拡張ターン修正を持つか */
  hasArtTargetMod(kind, holomem, ownerIdx) {
    return this._orderedModifiers().some((m) =>
      m.kind === kind && m.ownerIdx === ownerIdx && modMatchesHolomem(m, holomem));
  }

  /** 防御側の常時アウラによるアーツ対象ゾーン制限 */
  oppArtsTargetZones(defender, defIdx) {
    let allow = null;
    for (const src of this.engine._stageHolomems(defender)) {
      const def = this.registry.get(src.stack[0].number);
      const zones = def?.oppArtsTargetRestrict?.(src, this.engine, defender);
      if (zones) allow = allow ? allow.filter((z) => zones.includes(z)) : [...zones];
    }
    return allow;
  }

  /** ターン終了時: 'turn' および untilTurn 期限の修正を消滅させる (7.7.4) */
  expireTurnModifiers() {
    const turn = this.engine.state.turn;
    const before = this.engine.state.modifiers.length;
    this.engine.state.modifiers = this.engine.state.modifiers.filter((m) => {
      if (m.duration === 'oppPerformance') return true;
      if (m.untilTurn != null) return turn < m.untilTurn;
      return m.duration !== 'turn';
    });
    const removed = before - this.engine.state.modifiers.length;
    if (removed > 0) this.engine.log('継続効果が消滅した');
    return removed;
  }

  /** 相手パフォーマンスステップ終了時: duration==='oppPerformance' の修正を消滅させる (7.6.5 / hBP10-037) */
  expirePerformanceModifiers(defIdx = null) {
    const before = this.engine.state.modifiers.length;
    this.engine.state.modifiers = this.engine.state.modifiers.filter((m) => {
      if (m.duration !== 'oppPerformance') return true;
      if (defIdx != null && m.ownerIdx != null && m.ownerIdx !== defIdx) return true;
      return false;
    });
    const removed = before - this.engine.state.modifiers.length;
    if (removed > 0) this.engine.log('パフォーマンスステップ終了に伴う継続効果が消滅した');
    return removed;
  }
}
