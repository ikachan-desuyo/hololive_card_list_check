/** マヨネーズちゅっちゅっ (hBP06-092) サポート・イベント */
export default {
  number: 'hBP06-092',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['博衣こより'] } },
  support: {
    canUse: (ctx) => ctx.findHolomems('self', { name: '博衣こより' }).length > 0,
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { name: '博衣こより' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 30,
        title: 'このターン アーツ+30する〈博衣こより〉を選択',
      });
    },
  },
};
