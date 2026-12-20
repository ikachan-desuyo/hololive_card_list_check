/**
 * メインステップ・行動・Bloom統一判定 (Phase 3-B / 総合ルール 8.2–8.7 / 5.14.1 / 5.28.1 / 13.5)
 *
 *   - 13.5 領域限定 (def.zone) 共通チェック
 *   - 5.14.1 / 5.28.1 統一Bloom可否判定
 *   - 5.29 前衛移動禁止 (cannotMoveFrontline) のバトンタッチ適用
 *   - 8.6.2 support.allowFirstTurn 例外 (hEB01-032)
 *   - 10.4.2.2 起動能力コスト不能ロールバック (engine._captureCostSnapshot 連携)
 *   - 10.6.3 trigger キュー積載 (_enqueueTrigger)
 *   - KnowledgeTracker 結線 (place / bloom / collab / support / supportAttach)
 */

import { COLORLESS, STAGE_LIMIT, STEP_NAMES } from '../constants.js';
import { CardKind } from '../cards.js';
import { archiveHoloPower, isFrontlineMoveBlocked, pushHoloPower, pushRevealed, removeRevealed } from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';
import { EffectContext } from '../effects/context.js';

function checkZoneGuard(def, zone) {
  return !def?.zone || !Array.isArray(def.zone) || def.zone.length === 0 || def.zone.includes(zone);
}

function topCard(holomem) {
  return holomem.stack[0];
}

function zoneLabelJa(pos) {
  if (!pos) return '';
  if (pos.zone === 'center') return 'センター';
  if (pos.zone === 'collab') return 'コラボ';
  return `バック${(pos.index ?? 0) + 1}`;
}

function holomemUiMeta(engine, h, pos) {
  const maxHp = engine.effectiveHp(h);
  const remainHp = Math.max(0, maxHp - (h.damage || 0));
  return {
    pos: { zone: pos.zone, index: pos.index ?? 0 },
    targetPos: { zone: pos.zone, index: pos.index ?? 0 },
    hpText: `${remainHp}/${maxHp}`,
    cheerCount: (h.cheers || []).length,
  };
}

export function mainStep(engine) {
  const s = engine.state;
  s.step = 'main';
  engine.log(`【${STEP_NAMES.main}】`);
  engine._dispatchStepBoundary('onMainStepStart', () => queueMainPending(engine));
}

export function queueMainPending(engine) {
  const s = engine.state;
  s.pending = {
    type: 'main',
    player: s.turnPlayer,
    options: mainActions(engine),
  };
}

/** Bloom の「同名」判定（エクストラ別名 nameAliases 込み / 2.11.2.3） */
export function bloomNameMatches(baseTop, card) {
  const baseNames = [baseTop.name, ...(baseTop.nameAliases || [])];
  const cardNames = [card.name, ...(card.nameAliases || [])];
  return baseNames.some((n) => cardNames.includes(n));
}

/** Bloom可否の統一判定 (5.14.1 / 5.28.1 [ver.1.10.0]) */
export function canBloom(engine, h, card, opts = {}) {
  if (!card || card.kind !== CardKind.HOLOMEN) return false;
  if (!opts.ignoreName && !bloomNameMatches(topCard(h), card)) return false;
  return canBloomIgnoreName(engine, h, card, opts);
}

/** 同名チェックを除いた Bloom 可否（5.14.1 / 5.28.1） */
export function canBloomIgnoreName(engine, h, card, opts = {}) {
  const s = engine.state;
  if (!card || card.kind !== CardKind.HOLOMEN) return false;
  const top = topCard(h);
  const ownerIdx = opts.ownerIdx != null
    ? opts.ownerIdx
    : s.players.findIndex((pl) => engine._stageHolomems(pl).includes(h));
  const owner = ownerIdx >= 0 ? s.players[ownerIdx] : s.players[s.turnPlayer];
  // 5.14.1.1 [ver.1.10.0]: 互いの最初のターンは効果を含め一切 Bloom 不可 (Q769)
  const isFirstTurn = owner && (owner.turnCount > 0 ? owner.turnCount <= 1 : s.turn <= 2);
  if (!opts.ignoreFirstTurn && isFirstTurn) return false;
  if (h.faceDown) return false;
  if (engine._hasBloomLevel(h, 'Spot') && !engine._hasBloomLevel(h, 'Debut') && !engine._hasBloomLevel(h, '1st') && !engine._hasBloomLevel(h, '2nd')) {
    return false;
  }
  if (top.cannotBloom) return false;
  if (!opts.ignorePlacedThisTurn && h.placedTurn === s.turn) return false;
  if (!opts.ignoreBloomedThisTurn && h.bloomedTurn === s.turn) return false;
  if ((card.hp || 0) <= h.damage) return false; // 5.14.1.3: 新HP > 累積ダメージ
  if (opts.ignoreLevel) return card.bloomLevel === '1st' || card.bloomLevel === '2nd';
  if (card.bloomLevel === '1st') {
    return engine._hasBloomLevel(h, 'Debut') || engine._hasBloomLevel(h, '1st');
  }
  if (card.bloomLevel === '2nd') {
    return engine._hasBloomLevel(h, '1st') || engine._hasBloomLevel(h, '2nd');
  }
  return false;
}

/** リセットステップでコラボ→バック移動するホロメンが「お休みしない」か */
export function holomemSkipsRestOnReset(engine, holomem, ownerIdx) {
  if (holomem?.skipResetRest) return true;
  const def = engine.registry.get(holomem.stack[0].number);
  if (def?.noRestOnReset && def.noRestOnReset(holomem, engine, ownerIdx)) return true;
  if (def?.skipResetRest && (typeof def.skipResetRest === 'function' ? def.skipResetRest(holomem, engine, ownerIdx) : true)) return true;
  for (const m of engine.state.modifiers) {
    if (m.fromTurn != null && engine.state.turn < m.fromTurn) continue;
    if ((m.kind === 'noRestOnReset' || m.kind === 'skipResetRest') && (m.ownerIdx == null || m.ownerIdx === ownerIdx)
      && (!m.targetUids || (holomem?.uid != null && m.targetUids.includes(holomem.uid)))
      && (!m.match || m.match(holomem))) return true;
  }
  return false;
}

/** 通常推しスキルの回数上限（通常1） */
export function oshiSkillCap(engine, ownerIdx) {
  let cap = 1;
  const p = engine.state.players[ownerIdx];
  if (!p) return cap;
  for (const h of engine._stageHolomems(p)) {
    for (const att of h.attachments) {
      cap += engine.registry.get(att.number)?.oshiSkillCapBonus?.(h, engine, ownerIdx) || 0;
    }
  }
  return cap;
}

/** 先攻プレイヤーの最初のターンか (8.6.2 / 7.6.1) */
export function isFirstTurnGoingFirst(engine, playerIdx) {
  const s = engine.state;
  const p = s.players[playerIdx];
  if (!p) return false;
  if (s.turn === 1) {
    if (s.firstPlayer != null) return playerIdx === s.firstPlayer;
    return playerIdx === s.turnPlayer && (p.turnCount ?? 0) <= 1;
  }
  return false;
}

/** LIMITEDサポート上限（Q732 / Math.max で非重複） */
export function limitedCap(engine, ownerIdx) {
  let cap = 1;
  for (const m of engine.state.modifiers) {
    if (m.fromTurn != null && engine.state.turn < m.fromTurn) continue;
    if (m.kind === 'limitedCapBonus' && m.ownerIdx === ownerIdx) {
      cap = Math.max(cap, 1 + (m.amount || 0));
    }
  }
  return cap;
}

/** サポートカード使用可否の共通判定（8.6 / 8.6.2: mainActions と executeMainAction で共有） */
export function canPlaySupportCard(engine, playerIdx, card, { supportDef = undefined, ctx = undefined } = {}) {
  const p = engine.state.players[playerIdx];
  if (!p || !card || card.kind !== CardKind.SUPPORT) return false;
  const resolvedDef = supportDef !== undefined ? supportDef : engine.registry.get(card.number)?.support;
  const resolvedCtx = ctx !== undefined ? ctx : (resolvedDef ? new EffectContext(engine, playerIdx, { sourceCard: card }) : null);
  if (card.limited) {
    const overCap = (p.limitedPlayedThisTurn || 0) >= limitedCap(engine, playerIdx);
    const firstTurnBlocked = isFirstTurnGoingFirst(engine, playerIdx);
    const allowFirst = !!(firstTurnBlocked && (
      typeof resolvedDef?.allowFirstTurn === 'function'
        ? resolvedDef.allowFirstTurn(resolvedCtx)
        : resolvedDef?.allowFirstTurn
    ));
    if (overCap || (firstTurnBlocked && !allowFirst)) return false;
  }
  if (resolvedDef?.canUse && !resolvedDef.canUse(resolvedCtx)) return false;
  return true;
}

/** サポート付け上限 (5.17.3) */
export function canAttachSupport(engine, h, card) {
  const rule = engine.registry.get(card.number)?.attachRule;
  if (rule) {
    if (rule.canAttach && !rule.canAttach(h, engine)) return false;
    if (rule.unlimited) return true;
  }
  const hostRule = engine.registry.get(topCard(h).number)?.hostAttachRule;
  if (card.supportType === 'ツール') {
    if (rule?.canAttachOver?.(h, engine)) return true;
    if (hostRule?.tool) return hostRule.tool(h, card, engine);
    const toolLimit = hostRule?.toolLimit != null
      ? (typeof hostRule.toolLimit === 'function' ? hostRule.toolLimit(h, engine) : hostRule.toolLimit)
      : 1;
    return h.attachments.filter((a) => a.supportType === 'ツール' && !engine.registry.get(a.number)?.attachRule?.unlimited).length < toolLimit;
  }
  if (card.supportType === 'マスコット') {
    if (hostRule?.mascot) return hostRule.mascot(h, card, engine);
    const mascotLimit = hostRule?.mascotLimit != null
      ? (typeof hostRule.mascotLimit === 'function' ? hostRule.mascotLimit(h, engine) : hostRule.mascotLimit)
      : 1;
    return h.attachments.filter((a) => a.supportType === 'マスコット' && !engine.registry.get(a.number)?.attachRule?.unlimited).length < mascotLimit;
  }
  return true;
}

/** メインステップのアクション一覧 (8章) */
export function mainActions(engine) {
  const s = engine.state;
  const idx = s.turnPlayer;
  const p = s.players[idx];
  const actions = [];

  // 8.2 手札のDebut/Spotホロメンをバックに出す
  if (engine._stageCount(p) < STAGE_LIMIT) {
    p.hand.forEach((c, i) => {
      if (c.kind === CardKind.HOLOMEN && (c.bloomLevel === 'Debut' || c.bloomLevel === 'Spot')) {
        actions.push({
          id: `place_${i}`,
          label: `${c.name} をバックに出す`,
          kind: 'place',
          handIndex: i,
          pos: null,
          targetPos: null,
          hpText: c.hp != null ? `${c.hp}/${c.hp}` : null,
          cheerCount: 0,
        });
      }
    });
  }

  // 8.3 Bloom（自分の最初のターンは不可）
  if (p.turnCount > 1) {
    p.hand.forEach((c, i) => {
      if (c.kind !== CardKind.HOLOMEN) return;
      if (c.bloomLevel !== '1st' && c.bloomLevel !== '2nd') return;
      for (const pos of engine._stagePositions(p)) {
        const h = engine._holomemAt(p, pos);
        if (canBloom(engine, h, c)) {
          actions.push({
            id: `bloom_${i}_${pos.zone}_${pos.index}`,
            label: `${topCard(h).name}（${zoneLabelJa(pos)}）を ${c.name}〔${c.bloomLevel}〕にBloom`,
            kind: 'bloom', handIndex: i,
            ...holomemUiMeta(engine, h, pos),
          });
        }
      }
    });

    p.hand.forEach((c, i) => {
      if (c.kind !== CardKind.HOLOMEN) return;
      for (const pos of engine._stagePositions(p)) {
        const h = engine._holomemAt(p, pos);
        if (canBloom(engine, h, c)) continue;
        const sdef = engine.registry.get(topCard(h).number);
        if (sdef?.specialBloom?.(h, c, engine, idx)) {
          actions.push({
            id: `bloom_${i}_${pos.zone}_${pos.index}`,
            label: `${topCard(h).name}（${zoneLabelJa(pos)}）を ${c.name}〔${c.bloomLevel}〕に特殊Bloom`,
            kind: 'bloom', handIndex: i,
            ...holomemUiMeta(engine, h, pos),
          });
        }
      }
    });

    p.hand.forEach((c, i) => {
      if (c.kind !== CardKind.HOLOMEN) return;
      const cdef = engine.registry.get(c.number);
      if (!cdef?.bloomOnto) return;
      for (const pos of engine._stagePositions(p)) {
        const h = engine._holomemAt(p, pos);
        if (canBloom(engine, h, c)) continue;
        if (cdef.bloomOnto(h, c, engine, idx)) {
          actions.push({
            id: `bloom_${i}_${pos.zone}_${pos.index}`,
            label: `${topCard(h).name}（${zoneLabelJa(pos)}）を ${c.name}〔${c.bloomLevel}〕にBloom`,
            kind: 'bloom', handIndex: i,
            ...holomemUiMeta(engine, h, pos),
          });
        }
      }
    });
  }

  // 8.4 コラボ
  if (!p.collab && !p.usedCollabThisTurn) {
    p.back.forEach((h, i) => {
      if (!h.rested && !h.faceDown) {
        const pos = { zone: 'back', index: i };
        actions.push({
          id: `collab_${i}`,
          label: `${topCard(h).name}（${zoneLabelJa(pos)}）をコラボへ`,
          kind: 'collab',
          backIndex: i,
          ...holomemUiMeta(engine, h, pos),
        });
      }
    });
  }

  // 8.5 推しスキル
  const oshiDef = engine.registry.get(p.oshi.number);
  (p.oshi.oshiSkills || []).forEach((skill, i) => {
    if (skill.sp ? p.usedSpOshiSkillThisGame : (p.usedOshiSkillThisTurn >= oshiSkillCap(engine, idx))) return;
    if (/[すし]た?時に使える/.test(skill.text)) return;
    const isX = skill.cost === 'X';
    const effCost = isX ? 1 : engine._effectiveOshiCost(skill, idx);
    if (p.holoPower.length < effCost) return;
    const skillDef = skill.sp ? oshiDef?.spOshiSkill : oshiDef?.oshiSkill;
    if (!skillDef) return;
    if (skillDef.canUse && !skillDef.canUse(engine, idx)) return;
    actions.push({
      id: `oshi_${i}`,
      label: `${skill.sp ? 'SP' : ''}推しスキル発動（ホロパワー-${isX ? 'X' : effCost}）`,
      kind: 'oshiSkill', skillIndex: i,
      pos: null, targetPos: null, hpText: null, cheerCount: 0,
    });
  });

  // 8.6 サポートカードのプレイ
  p.hand.forEach((c, i) => {
    if (c.kind !== CardKind.SUPPORT) return;
    const supportDef = engine.registry.get(c.number)?.support;
    const ctx = supportDef ? new EffectContext(engine, idx, { sourceCard: c }) : null;
    if (!canPlaySupportCard(engine, idx, c, { supportDef, ctx })) return;
    const attachType = ['ツール', 'マスコット', 'ファン'].includes(c.supportType);
    if (attachType) {
      for (const pos of engine._stagePositions(p)) {
        const h = engine._holomemAt(p, pos);
        if (!canAttachSupport(engine, h, c)) continue;
        actions.push({
          id: `support_${i}_${pos.zone}_${pos.index}`,
          label: `${c.name}〔${c.supportType}〕を ${topCard(h).name}（${zoneLabelJa(pos)}）に付ける`,
          kind: 'supportAttach', handIndex: i,
          ...holomemUiMeta(engine, h, pos),
        });
      }
    } else {
      actions.push({
        id: `support_${i}`,
        label: `${c.name}〔${c.supportType || 'サポート'}〕を使う`,
        kind: 'support', handIndex: i,
        pos: null, targetPos: null, hpText: null, cheerCount: 0,
      });
    }
  });

  // 起動型能力
  for (const pos of engine._stagePositions(p)) {
    const h = engine._holomemAt(p, pos);
    const sources = [
      { card: topCard(h), attachIndex: -1 },
      ...h.attachments.map((a, ai) => ({ card: a, attachIndex: ai })),
    ];
    for (const src of sources) {
      const abilities = engine.registry.get(src.card.number)?.activatedAbilities;
      if (!abilities) continue;
      abilities.forEach((ability, abIdx) => {
        if (ability.oncePerTurn && src.card._abilityUsedTurn?.[abIdx] === s.turn) return;
        if (!checkZoneGuard(ability, pos.zone)) return; // 13.5 領域限定
        const ctx = new EffectContext(engine, idx, { sourceCard: src.card, sourceHolomem: h });
        if (ability.canUse && !ability.canUse(ctx)) return;
        actions.push({
          id: `ability_${pos.zone}_${pos.index}_${src.attachIndex}_${abIdx}`,
          label: `起動効果: ${ability.name}（${topCard(h).name}／${zoneLabelJa(pos)}）`,
          kind: 'activatedAbility', attachIndex: src.attachIndex, abilityIndex: abIdx,
          ...holomemUiMeta(engine, h, pos),
        });
      });
    }
  }

  // アーカイブ起動型能力
  p.archive.forEach((card, ai) => {
    const abilities = engine.registry.get(card.number)?.archiveActivatedAbilities;
    if (!abilities) return;
    abilities.forEach((ability, abIdx) => {
      if (ability.oncePerTurn && card._abilityUsedTurn?.[abIdx] === s.turn) return;
      const ctx = new EffectContext(engine, idx, { sourceCard: card });
      if (ability.canUse && !ability.canUse(ctx)) return;
      actions.push({
        id: `archiveAbility_${ai}_${abIdx}`,
        label: `起動効果: ${ability.name}（アーカイブ: ${card.name}）`,
        kind: 'archiveActivatedAbility', archiveIndex: ai, abilityIndex: abIdx,
        pos: null, targetPos: null, hpText: null, cheerCount: 0,
      });
    });
  });

  // 8.7 バトンタッチ（5.29 cannotMoveFrontline 共通検査）
  const frontlineLocked = p.center ? isFrontlineMoveBlocked(s, p.center, idx) : false;
  if (!frontlineLocked && !p.usedBatonTouchThisTurn && p.center && !p.center.rested) {
    const cost = engine._effectiveBatonCost(p.center, topCard(p.center).batonTouch || [], idx);
    if (engine._canPayCheers(p.center.cheers, cost, p.center, idx)) {
      p.back.forEach((h, i) => {
        if (!h.rested && !h.faceDown) {
          const pos = { zone: 'back', index: i };
          actions.push({
            id: `baton_${i}`,
            label: `バトンタッチ: ${topCard(h).name}（${zoneLabelJa(pos)}）とセンターを交代`,
            kind: 'baton', backIndex: i,
            ...holomemUiMeta(engine, h, pos),
          });
        }
      });
    }
  }

  actions.push({ id: 'pass', label: 'パフォーマンスステップへ', kind: 'pass' });
  return actions;
}

/** メインステップのアクション実行 */
export function executeMainAction(engine, action) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  const finish = () => engine._checkTiming(() => queueMainPending(engine));

  switch (action.kind) {
    case 'pass':
      engine._dispatchStepBoundary('onMainStepEnd', () => engine._performanceStep());
      return;
    case 'place': {
      const card = p.hand[action.handIndex];
      if (!card || card.kind !== CardKind.HOLOMEN || (card.bloomLevel !== 'Debut' && card.bloomLevel !== 'Spot')) {
        engine.log(`⚠️ ルール違反の配置要求を拒否 (8.2)`);
        break;
      }
      if (engine._stageCount(p) >= STAGE_LIMIT) {
        engine.log(`⚠️ ステージ上限(${STAGE_LIMIT})のため配置を拒否 (4.6.2.1)`);
        break;
      }
      p.hand.splice(action.handIndex, 1);
      const placed = engine._createHolomem(card, s.turn);
      p.back.push(placed);
      if (s.knowledge) {
        KnowledgeTracker.notifyHandPlayed(s.knowledge, { ownerIdx: s.turnPlayer, card, oppHandLength: p.hand.length });
      }
      engine.log(`${p.name}: ${card.name} をバックに出した`);
      const enteredInfo = { holomem: placed, card };
      for (const wh of engine._stageHolomems(p)) {
        const et = engine.registry.get(topCard(wh).number)?.triggers?.onEnter;
        if (et) {
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: et,
            label: `${topCard(wh).name}: 登場時`,
            opts: { playerIdx: s.turnPlayer, sourceCard: topCard(wh), sourceHolomem: wh, enteredInfo, effectCategory: 'gift', effectTitle: '登場時' },
          });
        }
      }
      break;
    }
    case 'bloom': {
      const card = p.hand.splice(action.handIndex, 1)[0];
      const h = engine._holomemAt(p, action.pos);
      h.stack.unshift(card);
      h.bloomedTurn = s.turn;
      if (s.knowledge) {
        KnowledgeTracker.notifyHandPlayed(s.knowledge, { ownerIdx: s.turnPlayer, card, oppHandLength: p.hand.length });
      }
      engine.log(`${p.name}: ${h.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にBloom`);
      const def = engine.registry.get(card.number);
      if (def?.bloomEffect) {
        const bctx = new EffectContext(engine, s.turnPlayer, { sourceCard: card, sourceHolomem: h });
        if (checkZoneGuard(def.bloomEffect, action.pos.zone) && (!def.bloomEffect.canUse || def.bloomEffect.canUse(bctx))) {
          engine.log(`《ブルームエフェクト》${def.bloomEffect.name}`);
          engine.pushFxEvent?.('bloomEffect', {
            ownerIdx: s.turnPlayer,
            cardNumber: card.number ?? null,
            cardName: card.name ?? '',
            skillName: def.bloomEffect.name || 'ブルームエフェクト',
          });
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: def.bloomEffect.run,
            label: `${card.name || 'ホロメン'}: ブルームエフェクト「${def.bloomEffect.name || 'ブルームエフェクト'}」`,
            fxType: 'bloomEffect',
            opts: {
              playerIdx: s.turnPlayer,
              sourceCard: card,
              sourceHolomem: h,
              effectCategory: 'bloom',
              effectTitle: def.bloomEffect.name || 'ブルームエフェクト',
            },
          });
        }
      } else {
        const kw = card.keywords.find((k) => k.subtype === 'ブルームエフェクト');
        if (kw) engine.log(`TODO(効果未実装) ブルームエフェクト「${kw.name}」: ${kw.text}`);
      }
      for (const att of h.attachments) {
        const atrig = engine.registry.get(att.number)?.triggers?.onBloom;
        if (atrig) {
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: atrig,
            label: `${att.name || '装着カード'}: Bloom時`,
            opts: { playerIdx: s.turnPlayer, sourceCard: att, sourceHolomem: h, effectCategory: 'attach', effectTitle: 'Bloom時' },
          });
        }
      }
      break;
    }
    case 'collab': {
      const target = p.back[action.backIndex];
      if (p.collab || p.usedCollabThisTurn || !target || target.rested || target.faceDown) {
        engine.log(`⚠️ ルール違反のコラボ要求を拒否 (8.4)`);
        break;
      }
      const h = p.back.splice(action.backIndex, 1)[0];
      p.collab = h;
      p.usedCollabThisTurn = true;
      let pushedHoloPower = false;
      if (p.deck.length > 0) {
        const hpCard = p.deck.shift();
        pushHoloPower(p, hpCard);
        pushedHoloPower = true;
        if (s.knowledge) {
          KnowledgeTracker.notifyHoloPowerPush(s.knowledge, {
            ownerIdx: s.turnPlayer,
            cards: [hpCard],
            from: 'deck',
            reveal: false,
          });
        }
      }
      engine.log(`${p.name}: ${topCard(h).name} がコラボ${pushedHoloPower ? '（ホロパワー+1）' : '（デッキ0枚のためホロパワーなし）'}`);
      const abilityName = (card) => {
        const kw = (card.keywords || []).find((k) => k.name && k.subtype !== 'コラボエフェクト');
        return kw ? `「${kw.name}」` : 'コラボ時の能力';
      };
      const collabInfo = { holomem: h, card: topCard(h) };
      const def = engine.registry.get(topCard(h).number);
      if (def?.collabEffect) {
        const cctx = new EffectContext(engine, s.turnPlayer, {
          sourceCard: topCard(h),
          sourceHolomem: h,
          collabInfo,
          effectCategory: 'collab',
          effectTitle: def.collabEffect.name || 'コラボエフェクト',
        });
        if (checkZoneGuard(def.collabEffect, 'collab') && (!def.collabEffect.canUse || def.collabEffect.canUse(cctx))) {
          engine.log(`《コラボエフェクト》${def.collabEffect.name}`);
          engine.pushFxEvent?.('collabEffect', {
            ownerIdx: s.turnPlayer,
            cardNumber: topCard(h).number ?? null,
            cardName: topCard(h).name ?? '',
            skillName: def.collabEffect.name || 'コラボエフェクト',
          });
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: def.collabEffect.run,
            label: `${topCard(h).name}: コラボエフェクト「${def.collabEffect.name}」`,
            fxType: 'collabEffect',
            opts: {
              playerIdx: s.turnPlayer,
              sourceCard: topCard(h),
              sourceHolomem: h,
              collabInfo,
              effectCategory: 'collab',
              effectTitle: def.collabEffect.name || 'コラボエフェクト',
            },
          });
        }
      } else {
        const kw = topCard(h).keywords.find((k) => k.subtype === 'コラボエフェクト');
        if (kw) engine.log(`TODO(効果未実装) コラボエフェクト「${kw.name}」: ${kw.text}`);
      }
      for (const pos of engine._stagePositions(p)) {
        const wh = engine._holomemAt(p, pos);
        if (wh === h) continue;
        const wtrig = engine.registry.get(topCard(wh).number)?.triggers?.onCollab;
        if (wtrig) {
          const abName = abilityName(topCard(wh));
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: wtrig,
            label: `${topCard(wh).name}: ${abName}（コラボ時）`,
            opts: { playerIdx: s.turnPlayer, sourceCard: topCard(wh), sourceHolomem: wh, collabInfo, effectCategory: 'gift', effectTitle: abName },
          });
        }
      }
      for (const att of h.attachments) {
        const adef = engine.registry.get(att.number);
        const atrig = adef?.triggers?.onCollab || adef?.attached?.onHostCollab;
        if (atrig) {
          const abName = abilityName(att);
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: (c) => atrig(c, collabInfo),
            label: `${att.name}: ${abName}（コラボ時）`,
            opts: { playerIdx: s.turnPlayer, sourceCard: att, sourceHolomem: h, collabInfo, effectCategory: 'attach', effectTitle: abName },
          });
        }
      }
      // 推しステージスキル onCollab (Q753-754 同時誘発任意順 / hSD20-001, hSD21-001)
      const oshiCollab = engine._oshiStage(s.turnPlayer)?.onCollab;
      if (oshiCollab) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: (c) => oshiCollab(c, collabInfo),
          label: `${p.oshi.name}: 推しステージスキル（コラボ時）`,
          opts: { playerIdx: s.turnPlayer, sourceCard: p.oshi, sourceHolomem: h, collabInfo, effectCategory: 'oshiStage', effectTitle: '推しステージスキル（コラボ時）' },
        });
      }
      break;
    }
    case 'oshiSkill': {
      const skill = p.oshi.oshiSkills[action.skillIndex];
      if (skill.sp) engine._markSpOshiSkillUsed(p, skill.text || '');
      else p.usedOshiSkillThisTurn += 1;
      const def = engine.registry.get(p.oshi.number);
      const skillDef = skill.sp ? def?.spOshiSkill : def?.oshiSkill;
      const skillCategory = skill.sp ? 'spOshi' : 'oshi';
      const skillTitle = skillDef?.name || skill.name || (skill.sp ? 'SP推しスキル' : '推しスキル');
      const fxType = skill.sp ? 'spOshiSkill' : 'oshiSkill';
      const afterSkill = () => engine._dispatchOshiSkillUsed(s.turnPlayer, skill, finish);
      if (skill.cost === 'X') {
        const realRun = skillDef?.run;
        const wrapper = {
          *run(ctx) {
            let n = 0;
            while (ctx.player.holoPower.length > 0) {
              if (n >= 1) {
                const more = yield ctx.confirm(
                  `さらにホロパワーをアーカイブする？（${n}枚支払い済み）`, 'アーカイブする', 'やめる', {
                    intent: 'payXContinue',
                    paidSoFar: n,
                    remainingHoloPower: ctx.player.holoPower.length,
                    oshiSkillKey: skill.sp ? 'spOshiSkill' : 'oshiSkill',
                    isSpOshiSkill: !!skill.sp,
                  });
                if (!more) break;
              }
              const popped = archiveHoloPower(ctx.player, 1);
              if (ctx.state.knowledge && popped.length) {
                KnowledgeTracker.notifyHoloPowerPop(ctx.state.knowledge, {
                  ownerIdx: ctx.playerIdx, cards: popped, dest: 'archive', reveal: true,
                });
              }
              if (popped.length) ctx.engine._enqueueOnArchivedFromHoloPower?.(ctx.playerIdx, popped);
              n++;
            }
            ctx.payX = n;
            ctx.log(`${ctx.player.name}: ${skill.sp ? 'SP' : ''}推しスキル発動（ホロパワー-${n}）`);
            ctx.engine.pushFxEvent?.(fxType, {
              ownerIdx: ctx.playerIdx,
              cardNumber: p.oshi?.number ?? null,
              cardName: p.oshi?.name ?? '',
              skillName: skillTitle,
              cost: n,
            });
            if (realRun) yield* realRun(ctx);
          },
        };
        engine._runEffect(wrapper, {
          playerIdx: s.turnPlayer,
          sourceCard: p.oshi,
          effectCategory: skillCategory,
          effectTitle: skillTitle,
        }, afterSkill);
        return;
      }
      const effCost = engine._effectiveOshiCost(skill, s.turnPlayer);
      const popped = archiveHoloPower(p, effCost);
      if (s.knowledge && popped.length) {
        KnowledgeTracker.notifyHoloPowerPop(s.knowledge, {
          ownerIdx: s.turnPlayer, cards: popped, dest: 'archive', reveal: true,
        });
      }
      if (popped.length) engine._enqueueOnArchivedFromHoloPower?.(s.turnPlayer, popped);
      engine.log(`${p.name}: ${skill.sp ? 'SP' : ''}推しスキル発動（ホロパワー-${effCost}）`);
      engine.pushFxEvent?.(fxType, {
        ownerIdx: s.turnPlayer,
        cardNumber: p.oshi?.number ?? null,
        cardName: p.oshi?.name ?? '',
        skillName: skillTitle,
        cost: effCost,
      });
      if (skillDef) {
        engine._runEffect(skillDef, {
          playerIdx: s.turnPlayer,
          sourceCard: p.oshi,
          effectCategory: skillCategory,
          effectTitle: skillTitle,
        }, afterSkill);
        return;
      }
      engine.log(`TODO(効果未実装) 推しスキル: ${skill.text}`);
      afterSkill();
      return;
    }
    case 'support': {
      const cand = p.hand[action.handIndex];
      if (!canPlaySupportCard(engine, s.turnPlayer, cand)) {
        engine.log(`⚠️ ルール違反のサポート使用を拒否 (8.6 / 8.6.2)`);
        break;
      }
      const card = p.hand.splice(action.handIndex, 1)[0];
      if (s.knowledge) {
        KnowledgeTracker.notifyHandPlayed(s.knowledge, { ownerIdx: s.turnPlayer, card, oppHandLength: p.hand.length });
      }
      if (card.limited) p.limitedPlayedThisTurn = (p.limitedPlayedThisTurn || 0) + 1;
      p.usedSupportThisTurn = true;
      p.supportsPlayedThisTurn.push(card);
      engine.log(`${p.name}: サポート ${card.name} を使用`);
      engine.pushFxEvent?.('support', {
        ownerIdx: s.turnPlayer,
        cardNumber: card.number ?? null,
        cardName: card.name ?? '',
        supportType: card.supportType ?? null,
        limited: !!card.limited,
      });
      const def = engine.registry.get(card.number);
      const enqueueSupportPost = () => {
        const oshiSup = engine._oshiStage(s.turnPlayer)?.onSupportPlayed;
        if (oshiSup) {
          engine._enqueueTrigger({
            ownerIdx: s.turnPlayer,
            run: (ctx) => oshiSup(ctx, card),
            label: `${p.oshi.name}: 推しステージスキル（サポート使用時）`,
            opts: { playerIdx: s.turnPlayer, sourceCard: p.oshi, effectCategory: 'oshiStage', effectTitle: '推しステージスキル（サポート使用時）' },
          });
        }
        if (!p._lastSupportReturnedToDeck) {
          engine._enqueueSupportArchived?.(s.turnPlayer, card);
        }
        p._lastSupportReturnedToDeck = false;
      };
      if (def?.support) {
        pushRevealed(s, p, card);
        engine._runEffect(def.support, {
          playerIdx: s.turnPlayer,
          sourceCard: card,
          effectCategory: 'support',
          effectTitle: def.support.name || card.name || 'サポート',
        }, () => {
          removeRevealed(s, p, card);
          if (p._supportReturnToDeck) {
            p._supportReturnToDeck = false;
            p._lastSupportReturnedToDeck = true;
            p.deck.push(card);
            engine._shuffle(p.deck);
            if (s.knowledge) {
              KnowledgeTracker.notifyReturnCardsToDeck(s.knowledge, {
                ownerIdx: s.turnPlayer, cards: [card], from: 'archive', dest: 'shuffle', reveal: true,
              });
              KnowledgeTracker.notifyShuffleDeck(s.knowledge, { ownerIdx: s.turnPlayer, deckCards: p.deck });
            }
            engine.log(`${card.name} をデッキに戻してシャッフルした`);
          } else {
            p.archive.push(card);
          }
          enqueueSupportPost();
          finish();
        });
        return;
      }
      p.archive.push(card);
      enqueueSupportPost();
      engine.log(`TODO(効果未実装) サポート効果: ${(card.supportText || '').split('\n')[0]}`);
      break;
    }
    case 'supportAttach': {
      const cand = p.hand[action.handIndex];
      const targetH = engine._holomemAt(p, action.pos);
      if (!canPlaySupportCard(engine, s.turnPlayer, cand) || !targetH || !canAttachSupport(engine, targetH, cand)) {
        engine.log(`⚠️ ルール違反のサポート装着を拒否 (8.6 / 5.17.3)`);
        break;
      }
      const card = p.hand.splice(action.handIndex, 1)[0];
      if (s.knowledge) {
        KnowledgeTracker.notifyHandPlayed(s.knowledge, { ownerIdx: s.turnPlayer, card, oppHandLength: p.hand.length });
      }
      if (card.limited) p.limitedPlayedThisTurn = (p.limitedPlayedThisTurn || 0) + 1;
      p.usedSupportThisTurn = true;
      p.supportsPlayedThisTurn.push(card);
      const h = engine._holomemAt(p, action.pos);
      const cardDef = engine.registry.get(card.number);
      const attachOver = !!cardDef?.attachRule?.canAttachOver?.(h, engine);
      h.attachments.push(card);
      engine.log(`${p.name}: ${card.name}〔${card.supportType}〕を ${topCard(h).name} に付けた`);
      engine.pushFxEvent?.('support', {
        ownerIdx: s.turnPlayer,
        cardNumber: card.number ?? null,
        cardName: card.name ?? '',
        supportType: card.supportType ?? null,
        limited: !!card.limited,
        attached: true,
        targetCardNumber: topCard(h).number ?? null,
        targetName: topCard(h).name ?? '',
      });
      const trig = cardDef?.triggers?.onAttach;
      if (trig && !attachOver) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: trig,
          label: `${card.name}（装着時）`,
          opts: { playerIdx: s.turnPlayer, sourceCard: card, sourceHolomem: h, fromZone: 'hand', effectCategory: 'attach', effectTitle: card.name || '装着時' },
        });
      }
      const hostTrig = engine.registry.get(topCard(h).number)?.triggers?.onAttached;
      if (hostTrig) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: hostTrig,
          label: `${topCard(h).name}（装着時）`,
          opts: { playerIdx: s.turnPlayer, sourceCard: card, sourceHolomem: h, fromZone: 'hand', effectCategory: 'gift', effectTitle: '装着時' },
        });
      }
      const oshiAtt = engine._oshiStage(s.turnPlayer)?.onAttached;
      if (oshiAtt) {
        engine._enqueueTrigger({
          ownerIdx: s.turnPlayer,
          run: (ctx) => oshiAtt(ctx, { host: h, card }),
          label: `${p.oshi.name}: 推しステージスキル（装着時）`,
          opts: { playerIdx: s.turnPlayer, sourceCard: p.oshi, sourceHolomem: h, fromZone: 'hand', effectCategory: 'oshiStage', effectTitle: '推しステージスキル（装着時）' },
        });
      }
      // Q475: 〈石の斧〉の上から〈アキ・ローゼンタールの斧〉を付ける等、コスト解決で既存ツールを先にアーカイブしてから 11.4.2 へ入る
      if (trig && attachOver) {
        engine._runEffect({ run: trig }, {
          playerIdx: s.turnPlayer,
          sourceCard: card,
          sourceHolomem: h,
          fromZone: 'hand',
          effectCategory: 'attach',
          effectTitle: card.name || '装着時',
        }, finish);
        return;
      }
      break;
    }
    case 'activatedAbility': {
      const h = engine._holomemAt(p, action.pos);
      const source = action.attachIndex >= 0 ? h.attachments[action.attachIndex] : topCard(h);
      const ability = engine.registry.get(source.number)?.activatedAbilities?.[action.abilityIndex];
      if (!ability) { finish(); return; }
      // 10.4.2.2: コスト不能ロールバック用に oncePerTurn 消費前のスナップショットを取得
      const costSnapshot = engine._captureCostSnapshot();
      if (ability.oncePerTurn) {
        source._abilityUsedTurn = source._abilityUsedTurn || {};
        source._abilityUsedTurn[action.abilityIndex] = s.turn;
      }
      engine.log(`${p.name}: 起動効果「${ability.name}」`);
      engine.pushFxEvent?.('ability', {
        ownerIdx: s.turnPlayer,
        cardNumber: source.number ?? null,
        cardName: source.name ?? '',
        skillName: ability.name || '起動能力',
        triggerKind: 'activated',
      });
      engine._runEffect(ability, {
        playerIdx: s.turnPlayer,
        sourceCard: source,
        sourceHolomem: h,
        effectCategory: 'activated',
        effectTitle: ability.name || '起動能力',
        _costSnapshot: costSnapshot,
      }, finish);
      return;
    }
    case 'archiveActivatedAbility': {
      const card = p.archive[action.archiveIndex];
      const ability = engine.registry.get(card?.number)?.archiveActivatedAbilities?.[action.abilityIndex];
      if (!ability) { finish(); return; }
      const costSnapshot = engine._captureCostSnapshot();
      if (ability.oncePerTurn) {
        card._abilityUsedTurn = card._abilityUsedTurn || {};
        card._abilityUsedTurn[action.abilityIndex] = s.turn;
      }
      engine.log(`${p.name}: 起動効果「${ability.name}」（アーカイブから）`);
      engine.pushFxEvent?.('ability', {
        ownerIdx: s.turnPlayer,
        cardNumber: card.number ?? null,
        cardName: card.name ?? '',
        skillName: ability.name || '起動能力',
        triggerKind: 'activated',
      });
      engine._runEffect(ability, {
        playerIdx: s.turnPlayer,
        sourceCard: card,
        effectCategory: 'activated',
        effectTitle: ability.name || '起動能力',
        _costSnapshot: costSnapshot,
      }, finish);
      return;
    }
    case 'baton': {
      const center = p.center;
      const backTarget = p.back[action.backIndex];
      const cost = center
        ? engine._effectiveBatonCost(center, topCard(center).batonTouch || [], s.turnPlayer)
          .sort((a, b) => (a === COLORLESS ? 1 : 0) - (b === COLORLESS ? 1 : 0))
        : [];
      if (!center || center.rested || isFrontlineMoveBlocked(s, center, s.turnPlayer)
          || p.usedBatonTouchThisTurn || !backTarget || backTarget.rested || backTarget.faceDown
          || !engine._canPayCheers(center.cheers, cost, center, s.turnPlayer)) {
        engine.log(`⚠️ ルール違反のバトンタッチ要求を拒否 (8.7)`);
        break;
      }
      const backIndex = action.backIndex;
      const payAndSwap = function* (ctx) {
        const allWeightOne = center.cheers.every((ch) => (
          ctx.engine.effects?.cheerCountMultiplier
            ? (ctx.engine.effects.cheerCountMultiplier(center, s.turnPlayer, ch) || 1) === 1
            : true
        ));
        if (cost.length > 1 && allWeightOne && center.cheers.length >= cost.length) {
          const picked = yield ctx.chooseCards({
            cards: [...center.cheers],
            count: cost.length,
            title: `バトンタッチ: アーカイブするエールを${cost.length}枚選択（コスト: ${cost.join('＋')}）`,
            intent: 'discard',
            validateSelection: (cheers) => ctx.engine._canPayCheers(cheers, cost, center, s.turnPlayer),
          });
          if (!picked || picked.length < cost.length) return;
          for (const cheer of picked) {
            yield* ctx.archiveCheer(center, cheer, { ability: false });
          }
        } else {
          for (const color of cost) {
            const candidates = color === COLORLESS
              ? [...center.cheers]
              : center.cheers.filter((c) => engine._cheerEffectiveColors(center, c, s.turnPlayer).has(color));
            const pool = candidates.length > 0 ? candidates : [...center.cheers];
            if (pool.length === 0) return;
            const cheer = yield ctx.chooseCard({
              cards: pool,
              title: `バトンタッチ: アーカイブするエールを選択（コスト: ${color}）`,
            });
            if (!cheer) return;
            yield* ctx.archiveCheer(center, cheer, { ability: false });
          }
        }
        const back = p.back.splice(backIndex, 1)[0];
        const moved = p.center;
        p.back.push(p.center);
        p.center = back;
        p.usedBatonTouchThisTurn = true;
        ctx.log(`${p.name}: バトンタッチ（${topCard(back).name} がセンターへ）`);
        const mtrig = ctx.engine.registry.get(moved.stack[0].number)?.triggers?.onBatonMove;
        if (mtrig) {
          ctx.engine._enqueueTrigger({
            ownerIdx: ctx.playerIdx,
            run: mtrig,
            label: `${moved.stack[0].name}（バトンタッチ移動時）`,
            opts: { playerIdx: ctx.playerIdx, sourceCard: moved.stack[0], sourceHolomem: moved, effectCategory: 'trigger', effectTitle: 'バトンタッチ移動時' },
          });
        }
        const oshiBaton = ctx.engine._oshiStage(ctx.playerIdx)?.onBatonTouch;
        if (oshiBaton) {
          ctx.engine._enqueueTrigger({
            ownerIdx: ctx.playerIdx,
            run: (c) => oshiBaton(c, { from: moved, to: back }),
            label: `${p.oshi.name}: 推しステージスキル（バトンタッチ時）`,
            opts: { playerIdx: ctx.playerIdx, sourceCard: p.oshi, sourceHolomem: back, effectCategory: 'oshiStage', effectTitle: '推しステージスキル（バトンタッチ時）' },
          });
        }
      };
      engine._runEffect({ run: payAndSwap }, { playerIdx: s.turnPlayer, effectCategory: 'trigger', effectTitle: 'バトンタッチ' }, finish);
      return;
    }
  }
  finish();
}
