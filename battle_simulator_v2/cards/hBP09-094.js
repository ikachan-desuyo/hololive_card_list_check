/**
 * 大空警察 (hBP09-094) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈大空スバル〉で、
 * 前の相手のターンに自分のホロメンがダウンしていなければ使えない。
 * 相手のバックホロメン1人を選ぶ。選んだホロメンをお休みさせる。
 * そのホロメンは、次の相手のリセットステップでアクティブにならない。（Q738-739 / Q760）
 */
export default {
  number: 'hBP09-094',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '大空スバル')
        && (ctx.player.downedCardsLastOppTurn || []).length === 0
        && ctx.findHolomems('opp', { zone: 'back' }).length > 0;
    },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'opp',
        filter: { zone: 'back' },
        title: 'お休みにして次ターンアクティブにならない相手バックホロメンを選択',
      });
      if (!target) return;
      target.holomem.rested = true;
      target.holomem.skipNextReset = true;
      ctx.log(`${target.top.name} をお休みにした（次の相手のリセットステップでアクティブにならない）`);
    },
  },

  ai: {
    roleTags: ['disrupt'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
    playValue: ({ opp }) => (opp.back?.some((b) => b && !b.rested) ? 4 : 1),
  },
};
