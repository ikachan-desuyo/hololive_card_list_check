/**
 * 熱千めら (hSD21-004) 1st・紫・#アソビ★まわり隊！
 * ギフト「防火対策 応用！」:
 *   このホロメンが受けるアーツダメージ-20。
 * アーツ「元気な頑張り屋」30:
 *   自分のデッキを1枚引き、手札1枚をアーカイブする。
 */
export default {
  number: 'hSD21-004',
  auraDamageDelta(src, target, _zone, _engine, kind) {
    return src === target && kind === 'arts' ? -20 : 0;
  },
  arts: {
    '元気な頑張り屋': {
      *run(ctx) {
        ctx.draw(1);
        if (ctx.player.hand.length === 0) return;
        const card = yield ctx.chooseCard({
          cards: [...ctx.player.hand],
          title: 'アーカイブする手札を1枚選択',
          optional: false,
          intent: 'discard',
        });
        if (card) yield* ctx.archiveHandCard(card);
      },
    },
  },
  ai: {
    roleTags: ['wall', 'draw'],
    synergyWith: { names: ['熱千めら'] },
  },
};
