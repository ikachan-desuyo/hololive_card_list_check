/**
 * 宙科そぴあ (hSD20-010) 1st・青・#アソビ★まわり隊！
 * ブルームエフェクト「仲間を探すぞ～！」:
 *   自分のデッキの上から3枚を見る。その中から、#アソビ★まわり隊！を持つホロメン1枚を公開し、
 *   手札に加える。そして残ったカードを好きな順でデッキの下に戻す。
 * アーツ「面白いもの見つけたよ！」50:
 *   このホロメンのエール1枚を自分の他の#アソビ★まわり隊！を持つホロメンに付け替えられる。
 */
export default {
  number: 'hSD20-010',
  bloomEffect: {
    name: '仲間を探すぞ～！',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', tag: 'アソビ★まわり隊！' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        revealPicked: true,
      });
    },
  },
  arts: {
    '面白いもの見つけたよ！': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true, tag: 'アソビ★まわり隊！' },
          count: 1,
          optional: true,
        });
      },
    },
  },
  ai: {
    bloomValue: ({ player }) => (player.deck.length > 0 ? 18 : 0),
    roleTags: ['search'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
