/**
 * 白銀ノエル (hBP09-030) ホロメン・緑・2nd (HP: 220)
 * コラボエフェクト「白銀聖騎士団を背負う者」:
 *   自分のアーカイブの〈牛丼〉1枚につき、自分のホロメン1人のHP10回復。
 * アーツ「頼もしき筋力」(緑無 100+):
 *   自分のアーカイブの〈牛丼〉1枚につき、このアーツ+10。
 */
export default {
  number: 'hBP09-030',

  collabEffect: {
    name: '白銀聖騎士団を背負う者',
    *run(ctx) {
      const amount = ctx.countCards('archive', { name: '牛丼' }) * 10;
      if (amount <= 0) return;
      yield* ctx.healHolomems({
        amount,
        count: 1,
        title: `HPを${amount}回復するホロメンを選択`,
      });
    },
  },

  arts: {
    '頼もしき筋力': {
      dmgBonus(ctx) {
        return ctx.countCards('archive', { name: '牛丼' }) * 10;
      },
    },
  },

  ai: {
    roleTags: ['wall', 'finisher'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
    collabValue: ({ engine, player }) => (player.archive.some((c) => engine._nameIs(c, '牛丼')) && engine._stageHolomems(player).some((h) => (h.damage || 0) > 0) ? 18 : 0),
  },
};
