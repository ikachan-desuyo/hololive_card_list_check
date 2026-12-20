/** ロボ子さん (hBP06-007) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-007',
  ai: { roleTags: ['recycle', 'draw'], synergyWith: { names: ['ロボ子さん', 'ろぼさー'] } },
  onDownOshiSkill: {
    cost: 2,
    title: '推しスキル「PONじゃないもん！！」: デッキ上2枚をアーカイブし、アーカイブの〈ロボ子さん〉1枚を手札に戻しますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && p.usedOshiSkillThisTurn < engine._oshiSkillCap(ownerIdx)
        && p.holoPower.length >= 2
        && nameIs(engine, downedHolomem.stack[0], 'ロボ子さん');
    },
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      yield* ctx.recoverArchiveToHand({ match: { name: 'ロボ子さん' }, count: 1, title: '手札に戻す〈ロボ子さん〉を選択（アーカイブ）' });
    },
  },
  spOshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return p.deck.length === 0 && !p.archive.some((c) => nameIs(engine, c, 'ろぼさー'));
    },
    ai: {
      value({ engine, player }) {
        const robosaa = player.archive.filter((c) => nameIs(engine, c, 'ろぼさー')).length;
        const hasHost = engine._stageHolomems(player).some((h) => nameIs(engine, h.stack[0], 'ロボ子さん'));
        const attachVal = hasHost ? robosaa * 14 : 0;
        const drawVal = player.hand.length <= 2 && player.deck.length >= 2 ? 18 : 0;
        const total = attachVal + drawVal;
        return total > 0 ? total : -10;
      },
    },
    *run(ctx) {
      ctx.draw(2);
      const n = Math.min(2, ctx.player.hand.length);
      if (n > 0) yield* ctx.payCost({ type: 'hand', count: n, title: `SP推しスキル: アーカイブする手札を選択（${n}枚）` });
      const avail = ctx.countCards('archive', { name: 'ろぼさー' });
      if (avail === 0) return;
      yield* ctx.recoverArchiveToAttach({
        match: { name: 'ろぼさー' },
        target: { name: 'ロボ子さん' },
        min: 0,
        max: avail,
        distribute: true,
        optional: true,
        triggerAttach: true,
        title: '〈ロボ子さん〉に付ける〈ろぼさー〉を選択（任意・何枚でも）',
      });
    },
  },
};
