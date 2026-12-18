/**
 * 角巻わため (hBP09-022) ホロメン・白・2nd (HP: 210)
 * ブルームエフェクト「わためいとの楽園」:
 *   相手のステージのホロメン1人を選ぶ。自分のホロパワーが10枚以上あるなら、
 *   このターンの間、選んだホロメンは2ndホロメンとしても扱う。（Q705-706 / Q766）
 * アーツ「花がきれいだねぇ」(白白 100+):
 *   自分のホロパワーが4枚以上あるなら、このアーツ+50。
 */
export default {
  number: 'hBP09-022',

  bloomEffect: {
    name: 'わためいとの楽園',
    *run(ctx) {
      const oppTarget = yield ctx.chooseHolomem({
        side: 'opp',
        title: '2ndホロメンとしても扱う相手ホロメンを選択',
      });
      if (!oppTarget) return;
      if (ctx.player.holoPower.length < 10) return;
      yield* ctx.addTurnBuff({
        side: 'opp',
        target: { only: oppTarget.holomem },
        select: 'all',
        kind: 'bloomLevelAlias',
        amount: 0,
        extra: { level: '2nd' },
        description: `このターン、${oppTarget.top.name} は2ndホロメンとしても扱う`,
      });
    },
  },

  arts: {
    '花がきれいだねぇ': {
      dmgBonus(ctx) {
        return ctx.player.holoPower.length >= 4 ? 50 : 0;
      },
    },
  },

  ai: {
    roleTags: ['comboPiece', 'finisher'],
    synergyWith: { names: ['角巻わため'], tags: ['4期生'] },
  },
};
