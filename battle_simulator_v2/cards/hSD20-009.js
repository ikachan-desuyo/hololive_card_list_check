/**
 * 宙科そぴあ (hSD20-009) 1st・青・#アソビ★まわり隊！
 * ブルームエフェクト「面白さの探求」:
 *   自分のステージに#アソビ★まわり隊！を持つホロメンが3人以上いるなら、
 *   このホロメンのエール1枚をアーカイブできる：自分のデッキを2枚引く。
 */
export default {
  number: 'hSD20-009',
  bloomEffect: {
    name: '面白さの探求',
    *run(ctx) {
      if (ctx.findHolomems('self', { tag: 'アソビ★まわり隊！' }).length < 3) return;
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        count: 1,
        optional: true,
        title: 'このホロメンのエール1枚をアーカイブして2枚引きますか？',
      });
      if (paid.paid) ctx.draw(2);
    },
  },
  ai: {
    bloomValue: ({ engine, player, holomem }) => (player.deck.length > 0 && holomem && holomem.cheers.length >= 1 && engine._stageHolomems(player).filter((h) => (h.stack[0].tags || []).includes('アソビ★まわり隊！')).length >= 3 ? 12 : 0),
    confirmValue: ({ player }) => (player.deck.length >= 2 ? 1 : 0),
    roleTags: ['draw'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
