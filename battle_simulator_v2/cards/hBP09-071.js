/**
 * AZKi (hBP09-071) ホロメン・紫・1st (HP: 160)
 * コラボエフェクト「開拓の旅路を歩む少女」:
 *   自分のステージの〈風真いろは〉1人を選ぶ。このターンの間、自分のホロパワー1枚につき、
 *   選んだホロメンのアーツ+10。（解決時スナップショット / Q731, Q750）
 * アーツ「輝く出会い」(無 40):
 *   自分のステージに〈風真いろは〉がいるなら、自分のデッキを1枚引く。
 */
export default {
  number: 'hBP09-071',

  collabEffect: {
    name: '開拓の旅路を歩む少女',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '風真いろは' },
        title: 'アーツを上げる〈風真いろは〉を選択',
      });
      if (!target) return;
      const bonus = ctx.player.holoPower.length * 10;
      if (bonus <= 0) return;
      yield* ctx.addTurnBuff({
        target: { only: target.holomem },
        select: 'all',
        kind: 'artsPlus',
        amount: bonus,
        description: `開拓の旅路を歩む少女（${target.top.name} アーツ+${bonus}）`,
      });
    },
  },

  arts: {
    '輝く出会い': {
      *run(ctx) {
        if (ctx.findHolomems('self', { name: '風真いろは' }).length > 0) {
          ctx.draw(1);
        }
      },
    },
  },

  ai: {
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['AZKi', '風真いろは'], tags: ['0期生', '秘密結社holoX'] },
  },
};
