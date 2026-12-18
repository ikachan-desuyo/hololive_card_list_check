/** 癒月ちょこ (hSD04-008) 紫・1st・HP230・Buzz */
export default {
  number: 'hSD04-008',
  arts: {
    '召し上がれ': {
      *run(ctx) {
        if (!ctx.hasCards('archive', { supportType: 'イベント', tag: '食べ物' })) return;
        const ok = yield ctx.confirm('アーカイブの#食べ物イベント1枚を手札に戻してこのアーツ+20しますか？');
        if (!ok) return;
        const picked = yield* ctx.recoverArchiveToHand({ match: { supportType: 'イベント', tag: '食べ物' }, count: 1, title: '手札に戻す #食べ物 のイベントを選択' });
        if (picked.length > 0) ctx.addArtBonus(20, '#食べ物イベントを手札へ');
      },
    },
  },
};
