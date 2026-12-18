/**
 * ハコス・ベールズ (hBP08-045) 赤・2nd・HP200
 * コラボエフェクト「今年は豊作になりそうやねん！」: このターン〈ハコス・ベールズ〉能力のサイコロ目を倍化
 * アーツ「ボクはボクらしく生きたい。」(50+): 自1人を選びサイコロ1回→出目×10アーツ+
 */
export default {
  number: 'hBP08-045',
  ai: { collabValue: () => 50 },
  collabEffect: {
    name: '今年は豊作になりそうやねん！',
    *run(ctx) {
      ctx.addTurnModifier({
        kind: 'diceDouble', ownerIdx: ctx.playerIdx,
        match: (rollerCard) => !!rollerCard && ctx.nameIs(rollerCard, 'ハコス・ベールズ'),
        description: 'このターンの間、〈ハコス・ベールズ〉の能力で振るサイコロの目を倍として扱う',
      });
    },
  },
  arts: {
    'ボクはボクらしく生きたい。': {
      *run(ctx) {
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'アーツを上げるホロメンを選択' });
        if (!target) return;
        const value = yield* ctx.rollDice();
        yield* ctx.buffHolomems({
          target: { only: target.holomem }, kind: 'artsPlus', amount: value * 10,
          description: `このターンの間、${target.top.name}のアーツ+${value * 10}（サイコロ${value}）`,
        });
      },
    },
  },
};
