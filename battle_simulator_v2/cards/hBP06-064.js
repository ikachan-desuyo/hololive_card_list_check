/** ロボ子さん (hBP06-064) 紫・1st */
export default {
  number: 'hBP06-064',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['ロボ子さん', 'ろぼさー'] }, collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, 'ロボ子さん') && player.hand.length > 0 && player.deck.length > 0 ? 22 : 0), },
  collabEffect: {
    name: 'いたずらしちゃうぞ～！',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, 'ロボ子さん')) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        min: 1,
        max: 2,
        optional: true,
        title: '手札1～2枚をアーカイブして、その枚数だけアーカイブの〈ろぼさー〉を手札に戻しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.recoverArchiveToHand({
        match: { name: 'ろぼさー' },
        count: paid.count,
        title: '手札に戻す〈ろぼさー〉を選択',
      });
    },
  },
};
