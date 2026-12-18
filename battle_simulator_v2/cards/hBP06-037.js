/** 百鬼あやめ (hBP06-037) 赤・1st */
export default {
  number: 'hBP06-037',
  ai: { roleTags: ['recycle', 'removal'] },
  bloomEffect: {
    name: 'お参りデート',
    *run(ctx) {
      yield* ctx.returnCheerToCheerDeckBottom({
        from: 'archive',
        match: { kind: 'cheer', color: '赤' },
        min: 0,
        max: 2,
        optional: true,
      });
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
          optional: true,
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
