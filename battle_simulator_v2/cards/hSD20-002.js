/**
 * 百灯キョーコ (hSD20-002) Debut・赤・#アソビ★まわり隊！
 * アーツ「笑顔にさせちゃっていいですか！？？」「20+」:
 *   [センターポジション限定]自分のステージにエールが2枚以上あるなら、このアーツ+20。
 *   ※基本ダメージ20はコラボポジションでも使用可能。[センターポジション限定]は+20のボーナス効果のみ。
 */
export default {
  number: 'hSD20-002',
  arts: {
    '笑顔にさせちゃっていいですか！？？': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('center')) return 0;
        const total = ctx.holomems('self').reduce(
          (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
          0,
        );
        return total >= 2 ? 20 : 0;
      },
    },
  },
  ai: {
    roleTags: ['comboPiece'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
