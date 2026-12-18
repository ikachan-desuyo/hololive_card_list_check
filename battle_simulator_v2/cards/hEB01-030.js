/**
 * ホロライブ・サマー (hEB01-030) サポート・イベント・LIMITED
 *
 * 自分のデッキを2枚引く。その後、自分のステージに#サマーを持つホロメンが3人以上いるなら、
 * 自分のデッキの上から2枚を見る。その中から1枚を手札に加える。そして残ったカードをアーカイブする。
 */
export default {
  number: 'hEB01-030',
  support: {
    canUse(ctx) {
      return ctx.player.deck.length > 0;
    },
    *run(ctx) {
      ctx.draw(2);
      if (ctx.findHolomems('self', { tag: 'サマー' }).length >= 3) {
        yield* ctx.lookTopDeckAndPick({
          count: 2,
          pick: 1,
          upTo: false,
          match: null,
          dest: 'hand',
          rest: 'archive',
          orderRest: false,
          revealPicked: false,
        });
      }
    },
  },
  ai: {
    playValue: ({ player }) => (player.deck.length >= 2 ? 68 : 20),
    roleTags: ['draw', 'search'],
    synergyWith: { tags: ['サマー'] },
  },
};
