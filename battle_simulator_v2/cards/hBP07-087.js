/**
 * 虎金妃笑虎 (hBP07-087) 黄・Debut・HP120
 * コラボエフェクト「ニコたん出動！」: 後攻1T目ならエールデッキ上2枚アーカイブ可→自#FLOW#GLOW 1人アーツ+20
 */
export default {
  number: 'hBP07-087',
  ai: { collabValue: () => 45 },
  collabEffect: {
    name: 'ニコたん出動！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond() || ctx.player.cheerDeck.length < 2) return;
      if (ctx.findHolomems('self', { allTags: ['FLOW', 'GLOW'] }).length === 0) return;
      const ok = yield ctx.confirm('エールデッキの上から2枚をアーカイブして、ホロメン1人のアーツ+20しますか？');
      if (!ok) return;
      ctx.archiveCheerDeckTop(2);
      yield* ctx.buffHolomems({
        target: { allTags: ['FLOW', 'GLOW'] },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #FLOW #GLOW ホロメンを選択',
      });
    },
  },
};
