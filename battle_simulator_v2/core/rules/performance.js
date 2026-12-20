/**
 * パフォーマンスステップ・アーツ解決パイプライン (Phase 3-B / 総合ルール 9 / 12.3 / 5.25 / 5.27)
 *
 *   - artsUsedCountThisTurn (再アーツ含む Q712–713)
 *   - reArts 拡張 (diffName: true / hBP09-005 / コスト付き再アーツ hEB01-010)
 *   - attached.canUseArts (hBP10-100)
 *   - 置換効果調停 (10.11.2.4: 与える置換 → 受ける置換)
 *   - 11.3.1.1: 致死時は recv._downMetaList に発生源メタを記録し、
 *               onOpponentDown / onDownDealt / onSourceDown はダウン処理内で TP 優先実行する
 *   - 10.6.3: onArtsUse / onAllyArtsUse / attached.onHostArtsUse / oshiStage.onArtsUse /
 *             oshiStage.onArtsNth / artDef.onDamageDealt を pendingTriggers へ積載
 *   - 7.6.5–7.6.6: パフォーマンス終了時は turns.runPerformanceStepEndLoop へ委譲
 */

import { STEP_NAMES } from '../constants.js';
import { EffectContext } from '../effects/context.js';
import { arbitrateDamageReplacements } from '../effects/replacements.js';
import { runPerformanceStepEndLoop, consumeDelayedTriggers } from './turns.js';
import { isFirstTurnGoingFirst } from './actions.js';

function checkZoneGuard(def, zone) {
  return !def?.zone || !Array.isArray(def.zone) || def.zone.length === 0 || def.zone.includes(zone);
}

function topCard(holomem) {
  return holomem.stack[0];
}

function findPosOf(p, h) {
  if (!p || !h) return null;
  if (p.center === h) return { zone: 'center', index: 0 };
  if (p.collab === h) return { zone: 'collab', index: 0 };
  const bi = p.back.indexOf(h);
  return bi >= 0 ? { zone: 'back', index: bi } : null;
}

/** UI表示用: 現在盤面から予測ダメージ・撃破予測メタデータを副作用なしで算出 */
function computeArtMeta(engine, h, art, artDef, ownerIdx, targetPos, targetHolomem, cost, borrowed = false) {
  const s = engine.state;
  const attackerCard = topCard(h);
  const targetCard = topCard(targetHolomem);
  const baseDmg = art.dmg || 0;
  const rawMod = engine.effects.artsBonus(h, ownerIdx);
  let artBonus = 0;
  if (borrowed && artDef?.dmgBonus) {
    try {
      const ctx = new EffectContext(engine, ownerIdx, { sourceCard: attackerCard, sourceHolomem: h, artTarget: targetHolomem });
      artBonus = (artDef.dmgBonus(ctx) || 0) + rawMod;
    } catch {
      artBonus = rawMod;
    }
  } else {
    const effNoTokkou = engine._artEffectiveDamage(h, art, ownerIdx, '', targetHolomem);
    artBonus = (effNoTokkou - baseDmg) + (rawMod < 0 ? rawMod : 0);
  }
  const allColors = engine._isTreatedAllColors(targetHolomem);
  let weaknessBonus = 0;
  let hasWeakness = false;
  for (const tk of art.tokkou || []) {
    if (allColors || (targetCard.color || '').includes(tk.color)) {
      weaknessBonus += tk.value;
      hasWeakness = true;
    }
  }
  for (const m of s.modifiers) {
    if (m.fromTurn != null && s.turn < m.fromTurn) continue;
    if (m.kind !== 'tokkouPlus' || m.ownerIdx !== ownerIdx) continue;
    if (m.targetUids && (h?.uid == null || !m.targetUids.includes(h.uid))) continue;
    if (m.match && !m.match(h)) continue;
    if (allColors || (targetCard.color || '').includes(m.color)) {
      weaknessBonus += m.amount;
      hasWeakness = true;
    }
  }
  let noReduce = false;
  try {
    const predCtx = new EffectContext(engine, ownerIdx, { sourceCard: attackerCard, sourceHolomem: h, artTarget: targetHolomem });
    noReduce = artDamageNotReduced(engine, h, artDef, predCtx, targetHolomem);
  } catch { /* fallback */ }

  let predictedDmg = Math.max(0, baseDmg + artBonus + weaknessBonus);
  const imm = engine.effects.damageImmuneInfo(targetHolomem, targetPos.zone, 'arts', h);
  if (imm.immune && !(noReduce && imm.ignoreByNoReduce)) {
    predictedDmg = 0;
  } else {
    const thr = engine.effects.isBlockedBySingleHitThreshold(targetHolomem, predictedDmg, targetPos.zone, 'arts', h);
    if (thr.blocked && !noReduce) {
      predictedDmg = 0;
    } else {
      let delta = engine.effects.damageReceivedDelta(targetHolomem, targetPos.zone, 'arts', h);
      if (noReduce && delta < 0) delta = 0;
      predictedDmg = Math.max(0, predictedDmg + delta);
    }
  }
  const targetMaxHp = engine.effectiveHp(targetHolomem);
  const targetRemainHp = Math.max(0, targetMaxHp - (targetHolomem.damage || 0));
  return {
    artName: art.name,
    cost: [...(cost || [])],
    baseDmg,
    predictedDmg,
    artBonus,
    hasWeakness,
    weaknessBonus,
    targetRemainHp,
    targetMaxHp,
    predictedLethal: predictedDmg >= targetRemainHp,
    attackerName: attackerCard.name,
    targetName: targetCard.name,
    targetZone: targetPos.zone,
  };
}

/** ブルーム上位フォームのアーツ一覧（AI用） */
export function higherFormArts(engine, card) {
  if (!engine.cardLibrary?.byNumber || !card || card.bloomLevel === 'Spot') return [];
  const order = { Debut: 0, '1st': 1, '2nd': 2 };
  const cur = order[card.bloomLevel] ?? 0;
  const cache = (engine.cardLibrary._higherFormArtsCache ||= new Map());
  if (cache.has(card.number)) return cache.get(card.number);
  const names = [card.name, ...(card.nameAliases || [])];
  const arts = [];
  for (const c of engine.cardLibrary.byNumber.values()) {
    if ((order[c.bloomLevel] ?? 0) <= cur) continue;
    const cn = [c.name, ...(c.nameAliases || [])];
    if (names.some((n) => cn.includes(n))) arts.push(...(c.arts || []));
  }
  cache.set(card.number, arts);
  return arts;
}

/** AI用: アーツ実効ダメージ概算 */
export function artEffectiveDamage(engine, h, art, ownerIdx, defenderColor = null, targetHolomem = null) {
  const card = topCard(h);
  let dmg = art.dmg || 0;
  const artDef = engine.registry.getArt(card.number, art.name);
  if (artDef?.dmgBonus) {
    try {
      const ctx = new EffectContext(engine, ownerIdx, { sourceCard: card, sourceHolomem: h, artTarget: targetHolomem });
      dmg += artDef.dmgBonus(ctx) || 0;
    } catch { /* fallback */ }
  } else if (art.text) {
    const countColor = (color) => (h.cheers || []).filter((c) =>
      engine._cheerEffectiveColors(h, c, ownerIdx).has(color)).length;
    const per = art.text.match(/([赤青黄緑紫白])エール1枚につき[^。]*?\+\s*(\d+)/);
    if (per) dmg += countColor(per[1]) * Number(per[2]);
    const thr = art.text.match(/([赤青黄緑紫白])エールが\s*([0-9０-９]+)\s*枚以上[^。]*?\+\s*(\d+)/);
    if (thr) {
      const need = Number(thr[2].replace(/[０-９]/g, (d) => String('０１２３４５６７８９'.indexOf(d))));
      if (countColor(thr[1]) >= need) dmg += Number(thr[3]);
    }
    const needsStageColors = /ステージ.*エール.*色/.test(art.text);
    const stageColorCount = () => {
      const colors = new Set();
      for (const sh of engine._stageHolomems(engine.state.players[ownerIdx])) {
        for (const c of (sh.cheers || [])) if (c.color) colors.add(c.color);
      }
      return colors.size;
    };
    if (needsStageColors) {
      const perColor = art.text.match(/(?:ステージ[^。]*?エール)?\s*1色につき[^。]*?\+\s*(\d+)/);
      if (perColor) dmg += stageColorCount() * Number(perColor[1]);
      const multi = art.text.match(/エールが\s*([0-9０-９]+)\s*色以上[^。]*?\+\s*(\d+)/);
      if (multi) {
        const need = Number(multi[1].replace(/[０-９]/g, (d) => String('０１２３４５６７８９'.indexOf(d))));
        if (stageColorCount() >= need) dmg += Number(multi[2]);
      }
    }
  }
  dmg += Math.max(0, engine.effects.artsBonus(h, ownerIdx));
  const oc = defenderColor != null ? defenderColor : engine.state.players[1 - ownerIdx]?.center?.stack[0].color;
  if (oc != null) {
    for (const tk of art.tokkou || []) if (oc === tk.color) dmg += tk.value;
  }
  return dmg;
}

/** 「軽減されない」判定（アーツ定義・装着・noReduce 継続修正共通） */
export function artDamageNotReduced(engine, h, artDef, runCtx, target) {
  if (artDef?.damageNotReduced && artDef.damageNotReduced(runCtx, target)) return true;
  if (engine.effects?.hasNoReduceModifier?.(h, runCtx?.playerIdx ?? engine.state.turnPlayer, target, 'arts')) {
    return true;
  }
  for (const att of h.attachments || []) {
    const fn = engine.registry.get(att.number)?.attached?.artsDamageNotReduced;
    if (fn && fn(h, engine)) return true;
  }
  return false;
}

/** reArts 修正を探す（targetUids / match 対応） */
function findReArtsMod(engine, h, ownerIdx) {
  const oshiStage = engine._oshiStage(ownerIdx);
  const mod = engine.state.modifiers.find(
    (m) => m.kind === 'reArts' && !m.used && m.ownerIdx === ownerIdx
      && (m.fromTurn == null || engine.state.turn >= m.fromTurn)
      && (!m.targetUids || (h?.uid != null && m.targetUids.includes(h.uid)))
      && (!m.match || m.match(h)),
  );
  if (mod) return mod;
  if (oshiStage?.reArtsDifferentName && !engine.state.players[ownerIdx]._oshiReArtsUsedThisTurn) {
    const ok = typeof oshiStage.reArtsDifferentName === 'function'
      ? oshiStage.reArtsDifferentName(h, engine, ownerIdx)
      : true;
    if (ok) {
      return { kind: 'reArts', diffName: true, fromOshiStage: true, ownerIdx };
    }
  }
  return null;
}

export function performanceStep(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  // 7.6.1: 先攻の第1ターンはスキップ（hBP10-096 forcePerformanceStep 時は突入）
  if (isFirstTurnGoingFirst(engine, s.turnPlayer) && !p.forcePerformanceStep) {
    engine.log(`【${STEP_NAMES.performance}】先攻1ターン目のためスキップ`);
    engine._endStep();
    return;
  }
  s.step = 'performance';
  s.perfUsed = { center: false, collab: false };
  s.perfUsedBy = { center: null, collab: null };
  for (const h of engine._stageHolomems(p)) h._artsUsedThisPerf = false;
  s.reArtsPending = null;
  s.lifeAtPerfStart = [s.players[0].life.length, s.players[1].life.length];
  engine.log(`【${STEP_NAMES.performance}】`);
  consumeDelayedTriggers(engine, 'perfStart');
  engine._dispatchStepBoundary('onPerformanceStepStart', () => queuePerformancePending(engine));
}

export function queuePerformancePending(engine) {
  const s = engine.state;
  s.pending = {
    type: 'performance',
    player: s.turnPlayer,
    options: performanceActions(engine),
  };
}

export function performanceActions(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  const opp = s.players[1 - s.turnPlayer];
  const actions = [];

  let targets = [];
  if (opp.center) targets.push({ zone: 'center', index: 0 });
  if (opp.collab) targets.push({ zone: 'collab', index: 0 });
  const allowZones = engine.effects.oppArtsTargetZones(opp, 1 - s.turnPlayer);
  if (allowZones) targets = targets.filter((t) => allowZones.includes(t.zone));

  const pushArtActions = (h, zone, art, ai, isReArts, srcCard) => {
    const card = topCard(h);
    const fromCard = srcCard || card;
    const borrowed = fromCard !== card;
    const cost = engine._effectiveArtCost(h, art.cost, s.turnPlayer);
    if (!engine._canPayArtCost(h, cost, s.turnPlayer)) return;
    // 装着ツールのアーツ使用禁止チェック (hBP10-100 attached.canUseArts)
    for (const att of h.attachments || []) {
      const canUseArts = engine.registry.get(att.number)?.attached?.canUseArts;
      if (canUseArts && !canUseArts(h, art, engine, s.turnPlayer)) return;
    }
    const artDef = engine.registry.getArt(fromCard.number, art.name);
    if (artDef && !checkZoneGuard(artDef, zone)) return; // 13.5 領域限定
    if (artDef?.canUse) {
      const cctx = new EffectContext(engine, s.turnPlayer, { sourceCard: card, sourceHolomem: h });
      if (!artDef.canUse(cctx)) return;
    }
    let usableTargets = targets;
    if (engine.effects.artCanTargetDamagedBack(h, s.turnPlayer)) {
      usableTargets = [...targets];
      opp.back.forEach((b, bi) => {
        if (b && b.damage > 0) usableTargets.push({ zone: 'back', index: bi });
      });
    }
    if (engine.effects.hasArtTargetMod('artTargetSecondBack', h, s.turnPlayer)) {
      if (usableTargets === targets) usableTargets = [...targets];
      opp.back.forEach((b, bi) => {
        if (b && engine._hasBloomLevel(b, '2nd') && !usableTargets.some((t) => t.zone === 'back' && t.index === bi)) {
          usableTargets.push({ zone: 'back', index: bi });
        }
      });
    }
    if (artDef?.extraTargetZones && artDef.extraTargetZones.length) {
      if (usableTargets === targets) usableTargets = [...targets];
      for (const ez of artDef.extraTargetZones) {
        if (ez === 'back') {
          opp.back.forEach((b, bi) => {
            if (b && !usableTargets.some((t) => t.zone === 'back' && t.index === bi)) {
              usableTargets.push({ zone: 'back', index: bi });
            }
          });
        } else if (opp[ez] && !usableTargets.some((t) => t.zone === ez)) {
          usableTargets.push({ zone: ez, index: 0 });
        }
      }
    }
    if (engine.effects.hasArtTargetMod('artTargetAnyBack', h, s.turnPlayer)) {
      if (usableTargets === targets) usableTargets = [...targets];
      opp.back.forEach((b, bi) => {
        if (b && !usableTargets.some((t) => t.zone === 'back' && t.index === bi)) {
          usableTargets.push({ zone: 'back', index: bi });
        }
      });
    }
    const extraTargets = engine.registry.get(card.number)?.artTargetExtraTargets?.(h, engine, opp);
    if (extraTargets && extraTargets.length) {
      if (usableTargets === targets) usableTargets = [...targets];
      for (const t of extraTargets) {
        if (!usableTargets.some((u) => u.zone === t.zone && u.index === t.index)) usableTargets.push(t);
      }
    }
    const allowedTargets = artDef?.targetZones
      ? usableTargets.filter((t) => artDef.targetZones.includes(t.zone))
      : usableTargets;
    for (const t of allowedTargets) {
      const targetHolomem = engine._targetHolomem(opp, t);
      const tName = topCard(targetHolomem).name;
      const zoneLabel = t.zone === 'center' ? 'センター' : t.zone === 'collab' ? 'コラボ' : 'バック';
      const artMeta = computeArtMeta(engine, h, art, artDef, s.turnPlayer, t, targetHolomem, cost, borrowed);
      actions.push({
        id: `art${isReArts ? 're' : ''}${borrowed ? `b${fromCard.number}` : ''}_${zone}_${ai}_${t.zone}_${t.index}`,
        label: `${borrowed ? `[借用]${fromCard.name}` : card.name}「${art.name}」(${art.dmg}${art.dmgPlus ? '+' : ''})${isReArts ? '【再アーツ】' : ''} → 相手${zoneLabel} ${tName}`,
        kind: 'art', zone, artIndex: ai, target: t, reArts: isReArts || undefined,
        artObj: borrowed ? art : undefined, artFrom: borrowed ? fromCard.number : undefined,
        artMeta,
      });
    }
  };

  for (const zone of ['center', 'collab']) {
    const h = p[zone];
    if (!h || h.rested) continue;
    const posUsed = !!s.perfUsed[zone];
    const selfUsed = !!h._artsUsedThisPerf;
    if (!posUsed && !selfUsed) {
      topCard(h).arts.forEach((art, ai) => pushArtActions(h, zone, art, ai, false));
      const borrowDef = engine.registry.get(topCard(h).number)?.artsBorrow;
      if (borrowDef) {
        for (const other of engine._stageHolomems(p)) {
          if (other === h || !borrowDef(topCard(h), other, engine)) continue;
          topCard(other).arts.forEach((art, ai) => pushArtActions(h, zone, art, ai, false, topCard(other)));
        }
      }
    } else if ((selfUsed || posUsed) && h.lastArtUsedIndex != null) {
      const posUsedByOther = !!s.perfUsedBy?.[zone] && s.perfUsedBy[zone] !== h;
      const reMod = !posUsedByOther ? findReArtsMod(engine, h, s.turnPlayer) : null;
      if (reMod) {
        if (reMod.diffName) {
          topCard(h).arts.forEach((art, ai) => {
            const isDiff = h.lastArtUsedName != null ? art.name !== h.lastArtUsedName : ai !== h.lastArtUsedIndex;
            if (isDiff) pushArtActions(h, zone, art, ai, true);
          });
        } else {
          const art = topCard(h).arts[h.lastArtUsedIndex];
          if (art) pushArtActions(h, zone, art, h.lastArtUsedIndex, true);
        }
      }
    }
  }

  if (s.reArtsPending) {
    const reActions = actions.filter((a) => a.kind === 'art' && a.reArts && a.zone === s.reArtsPending.zone);
    const pendingH = p[s.reArtsPending.zone];
    const reMod = pendingH ? findReArtsMod(engine, pendingH, s.turnPlayer) : null;
    const label = reMod?.diffName ? '別のアーツをもう1回使わない' : '同じアーツをもう1回使わない';
    reActions.push({ id: 'declineReArts', label, kind: 'declineReArts' });
    return reActions;
  }

  actions.push({ id: 'pass', label: 'エンドステップへ', kind: 'pass' });
  return actions;
}

export function executePerformanceAction(engine, action) {
  const s = engine.state;
  if (action.kind === 'declineReArts') {
    const h = s.reArtsPending ? s.players[s.turnPlayer][s.reArtsPending.zone] : null;
    if (h) {
      const reMod = findReArtsMod(engine, h, s.turnPlayer);
      if (reMod) {
        if (reMod.fromOshiStage) s.players[s.turnPlayer]._oshiReArtsUsedThisTurn = true;
        else reMod.used = true;
      }
    }
    s.reArtsPending = null;
    queuePerformancePending(engine);
    return;
  }
  if (action.kind === 'pass') {
    runPerformanceStepEndLoop(engine, () => engine._endStep());
    return;
  }

  const p = s.players[s.turnPlayer];
  const opp = s.players[1 - s.turnPlayer];
  const h = p[action.zone];
  const card = topCard(h);
  const art = action.artObj || card.arts[action.artIndex];

  s.perfUsed[action.zone] = true;
  (s.perfUsedBy ||= { center: null, collab: null })[action.zone] = h;
  h._artsUsedThisPerf = true;
  h.lastArtUsedIndex = action.artIndex;
  h.lastArtUsedName = art.name;
  p.artsUsedCountThisTurn = (p.artsUsedCountThisTurn || 0) + 1;
  (p.artsUsedNamesThisTurn ||= []).push(card.name);
  h._artsUsedTurn = s.turn;
  if (action.zone === 'center') {
    (p.centerArtsUsedNamesThisTurn ||= []).push(card.name);
  }

  let activeReMod = null;
  if (action.reArts) {
    activeReMod = findReArtsMod(engine, h, s.turnPlayer);
    if (activeReMod) {
      if (activeReMod.fromOshiStage) p._oshiReArtsUsedThisTurn = true;
      else activeReMod.used = true;
    }
    s.reArtsPending = null;
  } else {
    s.reArtsPending = null;
  }

  engine.log(`${card.name} のアーツ「${art.name}」！${action.reArts ? '（再アーツ）' : ''}`);

  const artDef = engine.registry.getArt(action.artFrom || card.number, art.name);
  const ctxOpts = {
    playerIdx: s.turnPlayer,
    sourceCard: card,
    sourceHolomem: h,
    effectCategory: 'art',
    effectTitle: art.name,
  };
  const runCtx = new EffectContext(engine, s.turnPlayer, ctxOpts);
  runCtx.artTarget = engine._targetHolomem(opp, action.target) || null;
  runCtx.artObj = art || null;
  runCtx.artTargetPos = action.target || null;

  const resolveDamage = () => {
    const primary = engine._targetHolomem(opp, action.target);
    if (!primary) {
      engine.log('対象がいなくなったため、アーツダメージは発生しなかった');
      engine._checkTiming(() => queuePerformancePending(engine));
      return;
    }
    const rawBaseDmg = art.dmg || 0;
    let baseDmg = rawBaseDmg;
    let artDefBonus = 0;
    if (artDef?.dmgBonus) {
      const bonus = artDef.dmgBonus(runCtx) || 0;
      if (bonus > 0) {
        artDefBonus = bonus;
        baseDmg += bonus;
        engine.log(`アーツ効果: +${bonus}`);
      }
    }
    const ctxArtBonus = runCtx.artBonus || 0;
    if (ctxArtBonus) baseDmg += ctxArtBonus;
    const mod = engine.effects.artsBonus(h, s.turnPlayer);
    if (mod !== 0) {
      baseDmg += mod;
      engine.log(`継続効果・装着カードの修正: ${mod > 0 ? '+' : ''}${mod}`);
    }
    const artBonus = artDefBonus + ctxArtBonus + mod;

    let targets = [primary];
    if (artDef?.redirectTargets) {
      const rt = (artDef.redirectTargets(runCtx) || []).filter(Boolean);
      if (rt.length > 0) {
        targets = rt;
        engine.log(`アーツの対象を変更: ${rt.map((t) => topCard(t).name).join('・')}`);
      }
    }

    const downed = [];
    const dealtList = [];
    let totalDealt = 0;
    const attackInfo = { sourceHolomem: h, art, artName: art.name, dealtList, downed };

    const applyToTarget = (t, after2) => {
      const tCard = topCard(t);
      let dmg = baseDmg;
      let weaknessBonus = 0;
      let hasWeakness = false;
      const allColors = engine._isTreatedAllColors(t);
      for (const tk of art.tokkou || []) {
        if (allColors || (tCard.color || '').includes(tk.color)) {
          dmg += tk.value;
          weaknessBonus += tk.value;
          hasWeakness = true;
          engine.log(`特攻発動！ ${tk.color}+${tk.value}${allColors ? '（全色扱い）' : ''}`);
        }
      }
      for (const m of s.modifiers) {
        if (m.fromTurn != null && s.turn < m.fromTurn) continue;
        if (m.kind !== 'tokkouPlus' || m.ownerIdx !== s.turnPlayer) continue;
        if (m.targetUids && (h?.uid == null || !m.targetUids.includes(h.uid))) continue;
        if (m.match && !m.match(h)) continue;
        if (allColors || (tCard.color || '').includes(m.color)) {
          dmg += m.amount;
          weaknessBonus += m.amount;
          hasWeakness = true;
          engine.log(`特攻（継続効果）！ ${m.color}+${m.amount}${allColors ? '（全色扱い）' : ''}`);
        }
      }
      const preReductionDmg = dmg;

      const noReduce = artDamageNotReduced(engine, h, artDef, runCtx, t);
      const recvIdx = s.players.findIndex((pl) => engine._stageHolomems(pl).includes(t));

      // 10.11.2.4: 与える置換 → 受ける置換 の順で調停
      arbitrateDamageReplacements({
        engine,
        target: t,
        amount: dmg,
        kind: 'arts',
        sourceHolomem: h,
        sourceCard: card,
        giverIdx: s.turnPlayer,
        receiverIdx: recvIdx,
        noReduce,
        onDone: (replacedDmg) => {
          dmg = engine._applyDamageReceived(t, replacedDmg, 'arts', h, { ignoreReduction: noReduce });
          engine._offerDamageOshiSkill(t, dmg, (finalDmg, redirectTo) => {
            const recv = redirectTo || t;
            const recvCard = topCard(recv);
            if (redirectTo) {
              engine.log(`ダメージの受け手を変更: ${tCard.name} → ${recvCard.name}`);
              finalDmg = engine._applyDamageReceived(recv, finalDmg, 'arts', h, { ignoreReduction: noReduce });
            }
            recv.damage += finalDmg;
            totalDealt += finalDmg;
            if (finalDmg > 0) dealtList.push({ target: recv, zone: engine._zoneOf(recv), dealt: finalDmg });
            engine.log(`「${art.name}」→ ${recvCard.name} に ${finalDmg}ダメージ（累計${recv.damage}/${engine.effectiveHp(recv)}）`);
            // Q593: 致死判定はダメージ時点で確定（被ダメ後の回復では覆らない）
            const wasLethal = recv.damage >= engine.effectiveHp(recv);
            // ダメージ確定・適用時点で lastAttack の seq を進めて実ダメージと内訳を確定発火する
            const isMainHit = recv === primary || (t === primary && !!redirectTo) || (!targets.includes(primary) && t === targets[0]);
            if (isMainHit) {
              const actualRecvIdx = s.players.findIndex((pl) => engine._stageHolomems(pl).includes(recv));
              const actualPl = actualRecvIdx >= 0 ? s.players[actualRecvIdx] : null;
              const actualPos = actualPl ? findPosOf(actualPl, recv) : null;
              engine._attackSeq = (engine._attackSeq || 0) + 1;
              s.lastAttack = {
                attackerSide: s.turnPlayer,
                attackerZone: action.zone,
                attackerCardNumber: card.number ?? null,
                targetSide: actualRecvIdx >= 0 ? actualRecvIdx : (1 - s.turnPlayer),
                targetZone: actualPos ? actualPos.zone : action.target.zone,
                targetIndex: actualPos ? actualPos.index : (action.target.index ?? 0),
                targetCardNumber: recvCard.number ?? null,
                artName: art.name,
                baseDmg: rawBaseDmg,
                artBonus,
                weaknessBonus,
                hasWeakness,
                reduced: Math.max(0, preReductionDmg - finalDmg),
                dmg: finalDmg,
                downed: wasLethal,
                seq: engine._attackSeq,
              };
            }
            if (finalDmg > 0) engine._dispatchDamageReceivedForced(recv, { dmg: finalDmg, attacker: h, art, kind: 'arts' });
            if (wasLethal) {
              downed.push(recv);
              // 11.3.1.1: onOpponentDown / onDownDealt / onSourceDown はダメージ直後に即発火せず、
              //           ダウン処理内でターンプレイヤー優先・任意順で実行するためメタを記録する
              (recv._downMetaList ||= []).push({
                type: 'art',
                sourceHolomem: h,
                sourceCard: card,
                ownerIdx: s.turnPlayer,
                artDef,
                attackInfo,
              });
            }
            after2();
          }, 'arts', { noReduce });
        },
      });
    };

    const afterAllDamage = () => {
      const selfCard = topCard(h);
      const realCont = () => engine._checkTiming(() => {
        if (!action.reArts && p[action.zone] === h && findReArtsMod(engine, h, s.turnPlayer)) {
          s.reArtsPending = { zone: action.zone };
          const acts = performanceActions(engine);
          if (!acts.some((a) => a.kind === 'art' && a.reArts && a.zone === action.zone)) {
            const rm = findReArtsMod(engine, h, s.turnPlayer);
            if (rm) {
              if (rm.fromOshiStage) p._oshiReArtsUsedThisTurn = true;
              else rm.used = true;
            }
            s.reArtsPending = null;
          }
        }
        queuePerformancePending(engine);
      });
      const cont = () => engine._offerTimingOshiSkills('onDamageDealtOshiSkills', s.turnPlayer, attackInfo,
        () => engine._offerTimingOshiSkills('onArtsUseOshiSkills', s.turnPlayer, attackInfo, realCont));

      // 10.6.3: アーツ使用後の自動能力は統合待機キュー (state.pendingTriggers) へ積載
      const onArts = engine.registry.get(selfCard.number)?.triggers?.onArtsUse;
      if (onArts) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer, run: (c) => onArts(c, attackInfo), label: `${selfCard.name}: onArtsUse`,
          opts: { playerIdx: s.turnPlayer, sourceCard: selfCard, sourceHolomem: h, attackInfo, effectCategory: 'gift', effectTitle: 'アーツ使用時' },
        });
      }
      for (const att of h.attachments) {
        const adef = engine.registry.get(att.number);
        const at = adef?.triggers?.onArtsUse || adef?.attached?.onHostArtsUse;
        if (at) {
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer, run: (c) => at(c, attackInfo), label: `${att.name}: onArtsUse`,
            opts: { playerIdx: s.turnPlayer, sourceCard: att, sourceHolomem: h, attackInfo, effectCategory: 'attach', effectTitle: 'アーツ使用時' },
          });
        }
      }
      for (const ally of engine._stageHolomems(p)) {
        if (ally === h) continue;
        const at = engine.registry.get(ally.stack[0].number)?.triggers?.onAllyArtsUse;
        if (at) {
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer, run: at, label: `${ally.stack[0].name}: onAllyArtsUse`,
            opts: { playerIdx: s.turnPlayer, sourceCard: ally.stack[0], sourceHolomem: ally, attackInfo, effectCategory: 'gift', effectTitle: '味方のアーツ使用時' },
          });
        }
      }
      const oshiStageArts = engine._oshiStage(s.turnPlayer);
      if (oshiStageArts?.onArtsUse) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer, run: oshiStageArts.onArtsUse, label: `${p.oshi.name}: onArtsUse`,
          opts: { playerIdx: s.turnPlayer, sourceCard: p.oshi, sourceHolomem: h, attackInfo, effectCategory: 'oshiStage', effectTitle: '推しステージスキル（アーツ使用時）' },
        });
      }
      if (oshiStageArts?.onArtsNth) {
        const nthCount = p.artsUsedCountThisTurn;
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: (c) => oshiStageArts.onArtsNth(c, { count: nthCount, sourceHolomem: h, artName: art.name }),
          label: `${p.oshi.name}: onArtsNth`,
          opts: { playerIdx: s.turnPlayer, sourceCard: p.oshi, sourceHolomem: h, attackInfo, effectCategory: 'oshiStage', effectTitle: '推しステージスキル（アーツ使用回数時）' },
        });
      }
      if (artDef?.onDamageDealt && totalDealt > 0) {
        const dealt = totalDealt;
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: function* onDamageDealtWrap(c) { yield* artDef.onDamageDealt(c, dealt); },
          label: `${selfCard.name}: onDamageDealt`,
          opts: { playerIdx: s.turnPlayer, sourceCard: selfCard, sourceHolomem: h, attackInfo, effectCategory: 'art', effectTitle: `${art.name}（ダメージ後）` },
        });
      }
      cont();
    };

    const applyNext = (i) => {
      if (i >= targets.length) { afterAllDamage(); return; }
      applyToTarget(targets[i], () => applyNext(i + 1));
    };
    applyNext(0);
  };

  const runArtEffect = () => {
    if (artDef?.run) {
      engine._runEffect(artDef, { ...ctxOpts, ctx: runCtx }, resolveDamage);
    } else {
      const implemented = !!(artDef && (artDef.dmgBonus || artDef.damageNotReduced
        || artDef.canUse || artDef.onDamageDealt || artDef.extraTargetZones
        || artDef.targetZones || artDef.artTargetExtraTargets));
      if (art.text && !implemented) engine.log(`TODO(効果未実装) アーツ効果: ${art.text}`);
      resolveDamage();
    }
  };

  if (action.reArts && activeReMod?.costRun) {
    engine._runEffect({ run: activeReMod.costRun }, ctxOpts, runArtEffect);
  } else {
    runArtEffect();
  }
}
