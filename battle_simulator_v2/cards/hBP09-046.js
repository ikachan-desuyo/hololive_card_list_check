/**
 * 百鬼あやめ (hBP09-046) ホロメン・赤・Debut (HP: 110)
 * コラボエフェクト「鬼の戯れ」:
 *   自分のエールデッキの上から1枚をアーカイブできる：
 *   自分のデッキから、Debut〈百鬼あやめ〉1枚をステージに出す。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-046',

  collabEffect: {
    name: '鬼の戯れ',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const ok = yield ctx.confirm('エールデッキの上から1枚をアーカイブしてDebut〈百鬼あやめ〉をステージに出しますか？', 'する', 'しない');
      if (!ok) return;
      const archived = ctx.archiveCheerDeckTop(1);
      if (archived.length === 0) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', name: '百鬼あやめ', level: 'Debut' },
        count: 1,
        reveal: true,
        shuffle: true,
        title: 'ステージに出すDebut〈百鬼あやめ〉を選択',
      });
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['百鬼あやめ'], tags: ['2期生'] },
    confirmValue: ({ player }) => (player.cheerDeck.length > 5 ? 2 : -1),
    collabValue: ({ engine, player }) => (player.cheerDeck.length > 0 && player.deck.length > 0 && engine._stageCount(player) < 6 ? 22 : 0),
  },
};
