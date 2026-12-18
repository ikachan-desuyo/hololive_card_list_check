/**
 * ハコス・ベールズ (hBP09-047) ホロメン・赤・Debut (HP: 100)
 * コラボエフェクト「FUNNY RAT」:
 *   自分のセンターが〈大空スバル〉なら、自分のデッキを1枚引く。
 * アーツ「風船はいかが？」(無 20+):
 *   自分のステージに〈大空スバル〉がいるなら、このアーツ+20。
 */
export default {
  number: 'hBP09-047',

  collabEffect: {
    name: 'FUNNY RAT',
    *run(ctx) {
      if (ctx.player.center && ctx.nameIs(ctx.player.center.stack[0], '大空スバル')) {
        ctx.draw(1);
      }
    },
  },

  arts: {
    '風船はいかが？': {
      dmgBonus(ctx) {
        return ctx.findHolomems('self', { name: '大空スバル' }).length > 0 ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['draw'],
    synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'], tags: ['Promise'] },
  },
};
