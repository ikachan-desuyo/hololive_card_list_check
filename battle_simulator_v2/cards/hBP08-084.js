/**
 * 夏色まつり (hBP08-084) 黄・1st・HP190
 * コラボエフェクト「優雅なてぃーたいむ！」: ライフ3以下なら自#1期生全員アーツ+20
 * アーツ「まちゅだってお姫さま♡」(30+): 自ステージに#1期生2ndがいれば+30
 */
export default {
  number: 'hBP08-084',
  ai: { collabValue: ({ engine, player }) => (player.life.length <= 3 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('1期生')) ? 45 : 0) },
  collabEffect: {
    name: '優雅なてぃーたいむ！',
    *run(ctx) {
      if (ctx.player.life.length > 3) return;
      yield* ctx.buffHolomems({
        target: { tag: '1期生' }, kind: 'artsPlus', amount: 20,
        description: 'このターンの間、自分の#1期生を持つホロメン全員のアーツ+20',
      });
    },
  },
  arts: {
    'まちゅだってお姫さま♡': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { level: '2nd', tag: '1期生' }).length > 0 ? 30 : 0),
    },
  },
};
