/**
 * コスト計算・エール支払い全探索 (Phase 3-B / 総合ルール 10.4 / 10.5)
 *
 *   - 推しスキル実効コスト (oshiSkillCostMod + spOshiCostOverride)
 *   - アーツ実効コスト (artCostReduce / artsCostDelta / artsCostAllColorless)
 *   - バトンタッチ実効コスト (batonCostReduce / batonCostDelta)
 *   - エール色エイリアス (推しステージ + 装着ツール)
 *   - エール価値倍率 (cheerCountMultiplier / Q799-802 非重複)
 *   - 指定色割り当てバックトラック全探索
 */

import { COLORLESS } from '../constants.js';

function topCard(holomem) {
  return holomem.stack[0];
}

/** 推しスキルの実効ホロパワーコスト（X コストはそのまま 'X' を返す） */
export function effectiveOshiCost(engine, skill, ownerIdx) {
  if (skill.cost === 'X') return skill.cost;
  let cost = skill.cost;
  const p = engine.state.players[ownerIdx];
  for (const h of engine._stageHolomems(p)) {
    const zone = engine._zoneOf(h);
    const fn = engine.registry.get(topCard(h).number)?.oshiSkillCostMod;
    if (fn) cost += fn(skill, h, zone, engine, ownerIdx) || 0;
  }
  if (skill.sp && engine.effects?.spOshiCostOverride) {
    cost = engine.effects.spOshiCostOverride(skill, ownerIdx, cost);
  }
  return Math.max(0, cost);
}

/** {色:数} の軽減を適用（正=必要エール減, 負=必要エール増） */
export function applyCostReduction(out, red) {
  for (const [color, amount] of Object.entries(red || {})) {
    if (amount > 0) {
      for (let i = 0; i < amount; i++) {
        const idx = out.indexOf(color);
        if (idx !== -1) out.splice(idx, 1);
      }
    } else if (amount < 0) {
      for (let i = 0; i < -amount; i++) out.push(color);
    }
  }
  return out;
}

/** 装着カードまたは継続修正によりアーツ必要エール色をすべて無色にするか */
export function artCostAllColorless(engine, holomem, ownerIdx = undefined) {
  if (engine.effects?.isArtsCostAllColorless) {
    return engine.effects.isArtsCostAllColorless(holomem, ownerIdx);
  }
  for (const att of holomem.attachments || []) {
    const fn = engine.registry.get(att.number)?.attached?.artsCostAllColorless;
    if (fn && fn(holomem, engine)) return true;
  }
  return false;
}

/** アーツの実効必要エールコスト */
export function effectiveArtCost(engine, holomem, cost, ownerIdx) {
  let out = applyCostReduction([...cost], engine.effects.artsCostReduction(holomem, ownerIdx));
  if (artCostAllColorless(engine, holomem, ownerIdx)) out = out.map(() => COLORLESS);
  return out;
}

/** バトンタッチの実効必要エールコスト */
export function effectiveBatonCost(engine, holomem, cost, ownerIdx) {
  return applyCostReduction([...cost], engine.effects.batonCostReduction(holomem, ownerIdx));
}

/** アーツコスト支払い用エールプール（実エール + 装着カードの擬似エール供給） */
export function artCheerPool(engine, h) {
  const pool = [...h.cheers];
  for (const att of h.attachments || []) {
    const supply = engine.registry.get(att.number)?.attached?.cheerSupply;
    if (supply) {
      for (const c of supply(h, engine) || []) pool.push({ color: c.color, pseudo: true });
    }
  }
  return pool;
}

/** エール実効色集合（推しステージ＋装着ツールの cheerColorAlias 反映） */
export function cheerEffectiveColors(engine, holomem, cheer, ownerIdx = undefined) {
  if (engine.effects?.cheerEffectiveColors) {
    return engine.effects.cheerEffectiveColors(holomem, cheer, ownerIdx);
  }
  const colors = new Set(cheer?.color ? [cheer.color] : []);
  const oshiStage = ownerIdx != null ? engine._oshiStage(ownerIdx) : null;
  if (oshiStage?.cheerColorAlias) {
    for (const c of oshiStage.cheerColorAlias(holomem, cheer, engine, ownerIdx) || []) colors.add(c);
  }
  return colors;
}

/** ホロメン上のエール実効枚数（cheerCountMultiplier 反映 / Q799-802 非重複・エール単位色倍率対応） */
export function cheerCountValue(engine, holomem, ownerIdx = undefined) {
  const cheers = holomem?.cheers || [];
  if (!engine?.effects?.cheerCountMultiplier) return cheers.length;
  let total = 0;
  for (const c of cheers) {
    total += engine.effects.cheerCountMultiplier(holomem, ownerIdx, c) || 1;
  }
  return total;
}

/**
 * エールでコストを支払えるか (10.5)
 * holomem / ownerIdx を渡した場合は cheerColorAlias と cheerCountMultiplier も考慮する。
 */
export function canPayCheers(engine, cheers, cost, holomem = null, ownerIdx = undefined) {
  const sets = [];
  for (const c of cheers || []) {
    const mult = holomem && engine.effects?.cheerCountMultiplier
      ? (engine.effects.cheerCountMultiplier(holomem, ownerIdx, c) || 1)
      : 1;
    const colors = holomem
      ? cheerEffectiveColors(engine, holomem, c, ownerIdx)
      : new Set(c?.color ? [c.color] : []);
    for (let k = 0; k < mult; k++) sets.push(colors);
  }
  const specific = cost.filter((c) => c !== COLORLESS);
  const anyCount = cost.length - specific.length;
  if (sets.length < cost.length) return false;
  const used = new Array(sets.length).fill(false);
  const assign = (ci) => {
    if (ci >= specific.length) return true;
    for (let i = 0; i < sets.length; i++) {
      if (used[i] || !sets[i].has(specific[ci])) continue;
      used[i] = true;
      if (assign(ci + 1)) return true;
      used[i] = false;
    }
    return false;
  };
  if (!assign(0)) return false;
  return used.filter((u) => !u).length >= anyCount;
}

/**
 * アーツコスト支払い判定（推しステージ＋装着ツールの cheerColorAlias・cheerCountMultiplier・全探索バックトラック）
 */
export function canPayArtCost(engine, h, cost, ownerIdx) {
  const sets = [];
  for (const cheer of artCheerPool(engine, h)) {
    const colors = cheerEffectiveColors(engine, h, cheer, ownerIdx);
    const mult = cheer.pseudo
      ? 1
      : (engine.effects?.cheerCountMultiplier ? (engine.effects.cheerCountMultiplier(h, ownerIdx, cheer) || 1) : 1);
    for (let k = 0; k < mult; k++) sets.push(colors);
  }
  const specific = cost.filter((c) => c !== COLORLESS);
  const anyCount = cost.length - specific.length;
  if (sets.length < cost.length) return false;
  const used = new Array(sets.length).fill(false);
  const assign = (ci) => {
    if (ci >= specific.length) return true;
    for (let i = 0; i < sets.length; i++) {
      if (used[i] || !sets[i].has(specific[ci])) continue;
      used[i] = true;
      if (assign(ci + 1)) return true;
      used[i] = false;
    }
    return false;
  };
  if (!assign(0)) return false;
  return used.filter((u) => !u).length >= anyCount;
}
