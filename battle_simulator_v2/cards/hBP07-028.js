/**
 * 大神ミオ (hBP07-028) 緑・2nd・HP200
 * コラボエフェクト「金瞳の綺羅星」: デッキ上2枚→1枚手札・残り上戻し
 * アーツ「天まで届け、みんなの願い」(90+): デッキ上1枚アーカイブ可、サポートなら+50
 */
export default {
  number: 'hBP07-028',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  collabEffect: {
    name: '金瞳の綺羅星',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 2, pick: 1, upTo: false, dest: 'hand', rest: 'top', orderRest: false,
        title: '手札に加えるカードを選択',
      });
    },
  },
  arts: {
    '天まで届け、みんなの願い': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から1枚をアーカイブしますか？（サポートカードならこのアーツ+50）');
        if (!ok) return;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: 1, useRevealBonus: false, match: () => true, dest: 'archive',
        });
        if (revealed[0]?.kind === 'support') ctx.addArtBonus(50, 'アーカイブしたカードがサポート');
      },
    },
  },
};
