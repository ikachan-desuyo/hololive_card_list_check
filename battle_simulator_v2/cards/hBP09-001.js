/**
 * 大空スバル (hBP09-001) 推しホロメン・白 (LIFE: 5)
 * 推しステージスキル「秩序を守る署長」:
 *   自分の〈大空スバル〉全員のアーツに必要な白-1。
 * 推しスキル「大空警察出動！」[ホロパワー：-2][ターンに1回]:
 *   相手のステージのホロメン1人を選ぶ。自分のデッキから、選んだホロメンと同じBloomレベルの
 *   〈大空スバル〉1枚をステージに出す。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-001',

  oshiStageSkill: {
    artsCostReduce(holomem, engine) {
      return engine._nameIs(holomem.stack[0], '大空スバル')
        ? [{ color: '白', amount: 1 }]
        : [];
    },
  },

  oshiSkill: {
    name: '大空警察出動！',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const opp = engine.state.players[1 - idx];
      return p.deck.length === 0 || engine._stageCount(p) >= 6 || engine._stageHolomems(opp).length === 0;
    },
    *run(ctx) {
      const oppTarget = yield ctx.chooseHolomem({
        side: 'opp',
        title: '同じBloomレベルの〈大空スバル〉を出す基準となる相手ホロメンを選択',
      });
      if (!oppTarget) {
        ctx.shuffleDeck();
        return;
      }
      const levels = ctx.engine.effects.effectiveBloomLevels(oppTarget.holomem);
      yield* ctx.searchDeckToStage({
        match: {
          kind: 'holomen',
          name: '大空スバル',
          where: (c) => levels.some((lv) => ctx.isBloomLevel(c, lv)),
        },
        count: 1,
        reveal: true,
        shuffle: true,
        title: `ステージに出す〈大空スバル〉（${levels.join('/')}）を選択`,
      });
    },
  },

  ai: {
    roleTags: ['ramp', 'search'],
    synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'], tags: ['2期生'] },
    confirmValue: 2,
  },
};
