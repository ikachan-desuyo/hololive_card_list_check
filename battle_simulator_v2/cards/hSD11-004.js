/** 虎金妃笑虎 (hSD11-004) 黄・1st・HP150 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hSD11-004',
  ai: { confirmValue: ({ engine, idx }) => (engine._stageHolomems(engine.state.players[idx]).reduce((s, h) => s + h.cheers.length, 0) >= 3 ? 12 : -5), bloomValue: ({ engine, player }) => (player.archive.some((c) => engine._nameIs(c, '虎金妃笑虎')) && engine._stageHolomems(player).reduce((s, h) => s + (h.cheers || []).length, 0) >= 2 ? 24 : 0), },
  bloomEffect: {
    name: '人を笑顔にするためならば',
    *run(ctx) {
      const totalCheers = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (totalCheers < 2 || !ctx.hasCards('archive', { name: '虎金妃笑虎' })) return;
      const ok = yield ctx.confirm('ステージのエール2枚をアーカイブして、アーカイブの〈虎金妃笑虎〉1枚を手札に戻しますか？');
      if (!ok) return;
      const paid = yield* ctx.payCost({ type: 'stageCheer', count: 2, title: 'アーカイブするエールを選択（2枚）' });
      if (!paid.paid) return;
      yield* ctx.recoverArchiveToHand({ match: { name: '虎金妃笑虎' }, count: 1, title: '手札に戻す〈虎金妃笑虎〉を選択' });
    },
  },
  arts: {
    '自分の人生すらも捧げられる': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const targets = ctx.findHolomems('self', { name: '虎金妃笑虎' });
        if (targets.length === 0) return;
        const ok = yield ctx.confirm('エールデッキの上から1枚を〈虎金妃笑虎〉に送りますか？');
        if (!ok) return;
        const target = targets.length === 1
          ? targets[0]
          : yield ctx.chooseHolomem({ side: 'self', filter: { name: '虎金妃笑虎' }, title: 'エールを送る〈虎金妃笑虎〉を選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
