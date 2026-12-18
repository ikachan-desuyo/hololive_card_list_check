/**
 * 置換効果調停エンジン (Phase 3-B / 総合ルール 10.11)
 *
 *   - 10.11.2:   同一事象に複数置換がある場合、影響を受けるプレイヤーが適用順を選ぶ
 *   - 10.11.2.3: 各置換効果は同一事象に対して最大1回のみ適用（applied: Set）
 *   - 10.11.2.4: ダメージ処理は常に「与える置換（giver）」→「受ける置換（receiver）」の順
 */

import { EffectContext } from './context.js';

/** 置換調停用イベントオブジェクトを生成 */
export function createReplacementEvent(type, payload = {}) {
  return {
    type,
    applied: new Set(),
    ...payload,
  };
}

/** 候補置換のうち、未適用かつ適用条件を満たすものを抽出 */
function eligibleCandidates(candidates, event) {
  return (candidates || []).filter((c) => {
    if (!c || c.id == null) return false;
    if (event.applied.has(c.id)) return false; // 10.11.2.3: 同一事象に1回のみ
    if (c.canApply && !c.canApply(event)) return false;
    return true;
  });
}

/**
 * 同期版の置換調停（テストや純同期経路向け）。
 * 順序選択が必要な場合は先頭から決定論的に適用（対話選択が要る経路はコールバック版/ジェネレータ版を使う）。
 */
export function runSyncReplacements(event, candidates) {
  let guard = 0;
  while (guard++ < 32) {
    const elig = eligibleCandidates(candidates, event);
    if (elig.length === 0) break;
    const chosen = elig[0];
    event.applied.add(chosen.id);
    if (chosen.apply) chosen.apply(event);
  }
  return event;
}

/**
 * コールバック版の置換調停（10.11.2 / 10.11.2.3）。
 * 適用可能候補が2件以上ある場合、affectedPlayerIdx に適用順を選択させる。
 */
export function arbitrateReplacements({
  engine,
  event,
  candidates,
  affectedPlayerIdx,
  onDone,
}) {
  let guard = 0;
  const loop = () => {
    if (guard++ > 32) {
      onDone(event);
      return;
    }
    const elig = eligibleCandidates(candidates, event);
    if (elig.length === 0) {
      onDone(event);
      return;
    }
    const applyOne = (chosen) => {
      event.applied.add(chosen.id);
      if (chosen.run) {
        engine._runEffect(
          { run: (ctx) => chosen.run(ctx, event) },
          { playerIdx: affectedPlayerIdx, sourceCard: chosen.sourceCard || null, sourceHolomem: chosen.sourceHolomem || null },
          loop,
        );
        return;
      }
      if (chosen.apply) chosen.apply(event);
      loop();
    };
    if (elig.length === 1) {
      applyOne(elig[0]);
      return;
    }
    engine.state.pending = {
      type: 'effectChoice',
      player: affectedPlayerIdx,
      request: { kind: 'chooseOption', title: event.title || '置換効果の適用順を選択（先に適用するもの）' },
      options: elig.map((c, i) => ({
        id: `replace_${i}`,
        label: c.label || c.id,
        value: i,
      })),
      resume: (idx) => applyOne(elig[idx]),
    };
    engine.onChange();
  };
  loop();
}

/**
 * ジェネレータ版の置換調停（10.11.2 / 10.11.2.3）。dealSpecialDamage 等から yield* で呼ぶ。
 */
export function* arbitrateReplacementsGen({
  engine,
  event,
  candidates,
  affectedPlayerIdx,
}) {
  let guard = 0;
  while (guard++ < 32) {
    const elig = eligibleCandidates(candidates, event);
    if (elig.length === 0) break;
    let chosen;
    if (elig.length === 1) {
      chosen = elig[0];
    } else {
      const idx = yield {
        kind: 'chooseOption',
        player: affectedPlayerIdx,
        title: event.title || '置換効果の適用順を選択（先に適用するもの）',
        buildOptions: () => elig.map((c, i) => ({
          id: `replace_${i}`,
          label: c.label || c.id,
          value: i,
        })),
      };
      if (idx == null || !elig[idx]) break;
      chosen = elig[idx];
    }
    event.applied.add(chosen.id);
    if (chosen.run) {
      const res = chosen.run(new EffectContext(engine, affectedPlayerIdx, {
        sourceCard: chosen.sourceCard || null,
        sourceHolomem: chosen.sourceHolomem || null,
      }), event);
      if (res && typeof res.next === 'function') yield* res;
    } else if (chosen.apply) {
      chosen.apply(event);
    }
  }
  return event;
}

/**
 * ダメージ事象に関連する置換候補を収集する（modifiers + カードフック）。
 * role: 'giver'（「ダメージを与える」置換）| 'receiver'（「ダメージを受ける」置換）
 */
export function collectDamageReplacements(engine, role, {
  target,
  amount,
  kind = 'arts',
  sourceHolomem = null,
  sourceCard = null,
  giverIdx = -1,
  receiverIdx = -1,
  noReduce = false,
}) {
  const out = [];
  const modKind = role === 'giver' ? 'damageReplaceDealt' : 'damageReplaceReceived';
  const expectedOwner = role === 'giver' ? giverIdx : receiverIdx;
  const mods = engine.state?.modifiers || [];
  const turn = engine.state?.turn ?? 0;
  mods.forEach((m, mi) => {
    if (m.kind !== modKind || m.used) return;
    if (m.fromTurn != null && turn < m.fromTurn) return;
    if (m.ownerIdx != null && expectedOwner >= 0 && m.ownerIdx !== expectedOwner) return;
    if (m.matchKind && m.matchKind !== kind) return;
    if (role === 'giver' && sourceHolomem && m.match && !m.match(sourceHolomem)) return;
    if (role === 'receiver' && target && m.match && !m.match(target)) return;
    if (role === 'receiver' && target && m.targetUids && (target.uid == null || !m.targetUids.includes(target.uid))) return;
    if (role === 'receiver' && noReduce && m.isReduction) return;
    out.push({
      id: m.replaceId || `mod_${modKind}_${m._timestamp ?? mi}`,
      label: m.description || (role === 'giver' ? '与えるダメージ置換' : '受けるダメージ置換'),
      canApply: (ev) => (m.canApply ? m.canApply(ev, engine) : true),
      apply: m.apply ? (ev) => {
        const res = m.apply(ev, engine);
        if (typeof res === 'number') ev.amount = Math.max(0, res);
        if (m.once) m.used = true;
      } : undefined,
      run: m.run,
    });
  });

  if (role === 'giver') {
    const cards = [];
    if (sourceHolomem) {
      cards.push({ card: sourceHolomem.stack[0], host: sourceHolomem });
      for (const att of sourceHolomem.attachments || []) cards.push({ card: att, host: sourceHolomem });
    } else if (sourceCard) {
      cards.push({ card: sourceCard, host: null });
    }
    cards.forEach(({ card, host }, ci) => {
      const rep = engine.registry?.get(card?.number)?.onDamageDealtReplace;
      if (!rep) return;
      out.push({
        id: rep.id || `card_giver_${card.uid || card.number}_${ci}`,
        label: rep.label || `${card.name}（与える置換）`,
        sourceCard: card,
        sourceHolomem: host,
        canApply: (ev) => (!rep.canApply || rep.canApply(ev, engine, host)),
        apply: rep.apply ? (ev) => {
          const res = rep.apply(ev, engine, host);
          if (typeof res === 'number') ev.amount = Math.max(0, res);
        } : undefined,
        run: rep.run,
      });
    });
  } else if (role === 'receiver' && target) {
    const recPlayer = receiverIdx >= 0 ? engine.state.players[receiverIdx] : null;
    const sources = recPlayer ? engine._stageHolomems(recPlayer) : [target];
    for (const sh of sources) {
      const cards = [sh.stack[0], ...(sh.attachments || [])];
      cards.forEach((card, ci) => {
        const rep = engine.registry?.get(card?.number)?.onDamageReceivedReplace;
        if (!rep) return;
        if (noReduce && rep.isReduction) return;
        out.push({
          id: rep.id || `card_recv_${sh.uid ?? 'x'}_${card.uid || card.number}_${ci}`,
          label: rep.label || `${card.name}（受ける置換）`,
          sourceCard: card,
          sourceHolomem: sh,
          canApply: (ev) => (!rep.canApply || rep.canApply(ev, engine, sh, target)),
          apply: rep.apply ? (ev) => {
            const res = rep.apply(ev, engine, sh, target);
            if (typeof res === 'number') ev.amount = Math.max(0, res);
          } : undefined,
          run: rep.run,
        });
      });
    }
  }
  return out;
}

/**
 * 10.11.2.4: ダメージ置換の完全調停（コールバック版）
 * 必ず「与える置換 (giver)」→「受ける置換 (receiver)」の順で調停する。
 */
export function arbitrateDamageReplacements({
  engine,
  target,
  amount,
  kind = 'arts',
  sourceHolomem = null,
  sourceCard = null,
  giverIdx = -1,
  receiverIdx = -1,
  noReduce = false,
  giverReplacements = null,
  receiverReplacements = null,
  onDone,
}) {
  const event = createReplacementEvent('damage', {
    target,
    amount,
    kind,
    sourceHolomem,
    sourceCard,
    giverIdx,
    receiverIdx,
    noReduce,
  });
  const gList = giverReplacements || collectDamageReplacements(engine, 'giver', event);
  const runReceiver = () => {
    const rList = receiverReplacements || collectDamageReplacements(engine, 'receiver', event);
    arbitrateReplacements({
      engine,
      event,
      candidates: rList,
      affectedPlayerIdx: receiverIdx >= 0 ? receiverIdx : engine.state.turnPlayer,
      onDone: (ev) => onDone(Math.max(0, ev.amount), ev),
    });
  };
  if (gList.length === 0) {
    runReceiver();
    return;
  }
  arbitrateReplacements({
    engine,
    event,
    candidates: gList,
    affectedPlayerIdx: giverIdx >= 0 ? giverIdx : engine.state.turnPlayer,
    onDone: runReceiver,
  });
}

/** 10.11.2.4: ダメージ置換の完全調停（ジェネレータ版） */
export function* arbitrateDamageReplacementsGen({
  engine,
  target,
  amount,
  kind = 'arts',
  sourceHolomem = null,
  sourceCard = null,
  giverIdx = -1,
  receiverIdx = -1,
  noReduce = false,
  giverReplacements = null,
  receiverReplacements = null,
}) {
  const event = createReplacementEvent('damage', {
    target,
    amount,
    kind,
    sourceHolomem,
    sourceCard,
    giverIdx,
    receiverIdx,
    noReduce,
  });
  const gList = giverReplacements || collectDamageReplacements(engine, 'giver', event);
  if (gList.length > 0) {
    yield* arbitrateReplacementsGen({
      engine,
      event,
      candidates: gList,
      affectedPlayerIdx: giverIdx >= 0 ? giverIdx : engine.state.turnPlayer,
    });
  }
  const rList = receiverReplacements || collectDamageReplacements(engine, 'receiver', event);
  if (rList.length > 0) {
    yield* arbitrateReplacementsGen({
      engine,
      event,
      candidates: rList,
      affectedPlayerIdx: receiverIdx >= 0 ? receiverIdx : engine.state.turnPlayer,
    });
  }
  event.amount = Math.max(0, event.amount);
  return event;
}
