/**
 * 鷹嶺ルイ (hBP01-005) 推しホロメン 赤 ライフ5
 * 推しスキル「女幹部の采配」[ホロパワー-X][ターンに1回]:
 *   自分の赤ホロメンの能力で手札をアーカイブする時に使える：アーカイブする手札1枚につき
 *   自分のホロパワー1枚を、かわりにアーカイブできる。
 *   → handArchiveCostReplace で実装。ctx.archiveHandCard（手札アーカイブ共通プリミティブ）が、
 *     発生源が赤ホロメンの時にこのフックを呼び、各手札アーカイブをホロパワー1枚アーカイブに置換するか
 *     プレイヤーに確認する。Xコストは置換した枚数ぶんのホロパワー。
 *     [ターンに1回]＝発動した発生源（ホロメンの1能力）に限り継続して置換でき、別の発生源では再使用不可。
 * SP推しスキル「ホークアイ」[ホロパワー-2][ゲームに1回]:
 *   次の相手のターンの間、相手のセンターホロメンとコラボホロメンは、バトンタッチ、移動、交代できない。
 *   → spOshiSkill。ターン修正 kind:'cannotMoveFrontline'（相手側・次の相手ターン終了まで）を積む。
 *     engine はバトンタッチ生成時にこの制限を参照する。
 */
import { archiveHoloPower } from '../core/zones.js';

export default {
  number: 'hBP01-005',

  // 推しスキル「女幹部の采配」: 赤ホロメンの能力での手札アーカイブを、ホロパワー1枚アーカイブに置換できる。
  //   ctx.archiveHandCard から呼ばれる。replaced=true を返すと手札カードは残り、ホロパワーが代わりにアーカイブされる。
  //   Q34/Q35: 手札とホロパワーを合わせて選べ、同一能力解決中は手札枚数以上のホロパワーを代替アーカイブ可能。
  * handArchiveCostReplace(ctx, host, card) {
    if (!host || !ctx.engine._hasColor(host, '赤')) return false; // 赤ホロメンの能力のみ（多色・全色扱い対応）
    const p = ctx.player;
    if (p.holoPower.length === 0) return false; // 払うホロパワーが無い
    const invId = (ctx._saihaiInvId ||= (ctx.engine.state._saihaiSeq = (ctx.engine.state._saihaiSeq || 0) + 1));
    const isSameInv = p._saihaiUsedTurn === ctx.state.turn && p._saihaiUsedInvId === invId;
    // [ターンに1回]: 別の能力解決で既にこのターン使用済み（または推しスキル回数上限到達）なら不可
    if (!isSameInv) {
      if (p._saihaiUsedTurn === ctx.state.turn) return false;
      if (p.usedOshiSkillThisTurn >= ctx.engine._oshiSkillCap(ctx.playerIdx)) return false;
    }
    const ok = yield ctx.confirm(
      `推しスキル「女幹部の采配」: 「${card.name}」のかわりにホロパワー1枚をアーカイブする？`,
      'ホロパワーで代替する', '手札をアーカイブする');
    if (!ok) return false;
    const popped = archiveHoloPower(p, 1); // LIFO (4.15 / Q156, Q182)
    if (popped.length) ctx.engine._enqueueOnArchivedFromHoloPower?.(ctx.playerIdx, popped);
    if (!isSameInv) {
      p._saihaiUsedTurn = ctx.state.turn;
      p._saihaiUsedInvId = invId;
      p.usedOshiSkillThisTurn += 1;
    }
    ctx.log(`女幹部の采配: 「${card.name}」のかわりにホロパワー1枚をアーカイブ（手札に残す）`);
    return true;
  },

  spOshiSkill: {
    name: 'ホークアイ',
    aiSkip(engine, idx) {
      const opp = engine.state.players[1 - idx];
      return !(opp.center || opp.collab);
    },
    ai: {
      value({ opp }) {
        const targets = [opp.center, opp.collab].filter(Boolean);
        if (targets.length === 0) return -10;
        const maxDmg = Math.max(0, ...targets.map((h) => h.damage || 0));
        const maxCh = Math.max(0, ...targets.map((h) => (h.cheers || []).length));
        return maxDmg >= 40 || maxCh >= 2 ? 24 : 8;
      },
    },
    *run(ctx) {
      const oppIdx = 1 - ctx.playerIdx;
      const opp = ctx.opponent;
      const targetTurn = ctx.state.turn + 1;
      // 2026-03-13 裁定 / Q37 / Q289: 解決時の相手センター/コラボ個体を固定し、次の相手ターン中のみ有効
      const lockedTargets = [opp.center, opp.collab].filter(Boolean);
      const targetUids = lockedTargets.map((h) => h.uid).filter((u) => u != null);
      const allHaveUid = lockedTargets.length > 0 && targetUids.length === lockedTargets.length;
      if (lockedTargets.length > 0) {
        ctx.engine.state.modifiers.push({
          kind: 'cannotMoveFrontline',
          ownerIdx: oppIdx,
          fromTurn: targetTurn,
          untilTurn: targetTurn,
          ...(allHaveUid ? { targetUids } : {}),
          match: (h) => ctx.engine.state.turn === targetTurn
            && (allHaveUid ? targetUids.includes(h?.uid) : lockedTargets.includes(h)),
          description: '次の相手のターンの間、解決時の相手のセンター/コラボはバトンタッチ・移動・交代できない',
        });
      }
      ctx.log('ホークアイ: 次の相手のターンの間、相手のセンター/コラボはバトンタッチ・移動・交代できない');
    },
  },
};
