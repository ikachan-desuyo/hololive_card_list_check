/** 百鬼あやめ (hBP06-037) 赤・1st */
import { KnowledgeTracker } from '../core/knowledge.js';

export default {
  number: 'hBP06-037',
  ai: { roleTags: ['recycle', 'removal'], bloomValue: ({ engine, player }) => (player.archive.some((c) => c.kind === 'cheer' && engine._hasColorCard(c, '赤')) ? 22 : 0), },
  bloomEffect: {
    name: 'お参りデート',
    *run(ctx) {
      const redCheers = ctx.player.archive.filter((c) => c.kind === 'cheer' && ctx.engine._hasColorCard(c, '赤'));
      if (redCheers.length === 0) return;
      const take = Math.min(2, redCheers.length);
      if (!(yield ctx.confirm(`アーカイブの赤エール${take}枚を好きな順でエールデッキの下に戻しますか？`))) return;
      const picked = yield ctx.chooseCards({
        cards: redCheers,
        count: take,
        title: `エールデッキの下に戻す赤エールを選択（${take}枚）`,
      });
      if (!picked || picked.length === 0) return;
      const ordered = picked.length > 1
        ? yield* ctx.orderCardsFlow(picked, 'エールデッキの下に戻す順番')
        : picked;
      for (const c of ordered) {
        ctx.removeFromArchive(c);
        ctx.player.cheerDeck.push(c);
      }
      ctx.log(`${ctx.player.name}: エール${ordered.length}枚をエールデッキの下に戻した`);
      if (ctx.engine.state?.knowledge) {
        KnowledgeTracker.notifyCheerToCheerDeckBottom(ctx.engine.state.knowledge, {
          ownerIdx: ctx.playerIdx,
          cards: ordered,
        });
      }
    },
  },
  arts: {
    'ずっと元気でいられますように…': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        if (!(yield ctx.confirm('エールデッキの上から1枚をアーカイブして特殊ダメージ30を与えますか？'))) return;
        const paid = yield* ctx.payCost({
          type: 'cheerDeckTop',
          count: 1,
          optional: false,
          title: 'エールデッキの上から1枚をアーカイブして特殊ダメージ30を与えますか？',
        });
        if (!paid.paid) return;
        for (const c of paid.items) ctx.flashReveal(c);
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 30,
          title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
