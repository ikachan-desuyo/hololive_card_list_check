/** 百鬼あやめ (hBP06-038) 赤・1st */
export default {
  number: 'hBP06-038',
  ai: { roleTags: ['recycle', 'removal'], synergyWith: { names: ['百鬼あやめ'] }, collabValue: ({ engine, player }) => (player.cheerDeck.length > 0 && player.archive.some((c) => engine._nameIs(c, '百鬼あやめ')) ? 22 : 0), },
  collabEffect: {
    name: 'たまに増える余',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      if (!(yield ctx.confirm('エールデッキの上から1枚をアーカイブして、アーカイブの〈百鬼あやめ〉1枚を手札に戻しますか？'))) return;
      const paid = yield* ctx.payCost({
        type: 'cheerDeckTop',
        count: 1,
        optional: false,
        title: 'エールデッキの上から1枚をアーカイブして、アーカイブの〈百鬼あやめ〉1枚を手札に戻しますか？',
      });
      if (!paid.paid) return;
      for (const c of paid.items) ctx.flashReveal(c);
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', name: '百鬼あやめ' },
        count: 1,
        title: '手札に戻す〈百鬼あやめ〉を選択',
      });
    },
  },
  arts: {
    'では参る！': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        if (!(yield ctx.confirm('エールデッキの上から1枚をアーカイブして、相手のセンター/コラボに特殊ダメージ20を与えますか？'))) return;
        const paid = yield* ctx.payCost({
          type: 'cheerDeckTop',
          count: 1,
          optional: false,
          title: 'エールデッキの上から1枚をアーカイブして、相手のセンター/コラボに特殊ダメージ20を与えますか？',
        });
        if (!paid.paid) return;
        for (const c of paid.items) ctx.flashReveal(c);
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 20,
          title: '特殊ダメージ20を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
