/**
 * 風真いろは (hBP09-036) ホロメン・緑・1st (HP: 160)
 * コラボエフェクト「百万一心」:
 *   自分のステージの〈AZKi〉1人を選ぶ。自分のエールデッキから、選んだホロメンと同色の
 *   エール1枚を選んだホロメンに送る。そしてエールデッキをシャッフルする。
 * アーツ「助太刀、感謝でござる！」(無 20+):
 *   自分のセンターの〈AZKi〉のエール1枚につき、このアーツ+20。
 */
export default {
  number: 'hBP09-036',

  collabEffect: {
    name: '百万一心',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: 'AZKi' },
        title: '同色のエールを送る〈AZKi〉を選択',
      });
      if (!target) {
        ctx.shuffleCheerDeck();
        return;
      }
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: target.holomem },
        target: { only: target.holomem },
        count: 1,
        reveal: true,
        shuffle: true,
        title: '〈AZKi〉と同色のエールを選択',
      });
    },
  },

  arts: {
    '助太刀、感謝でござる！': {
      dmgBonus(ctx) {
        const c = ctx.player.center;
        if (!c || !ctx.nameIs(c.stack[0], 'AZKi')) return 0;
        return ctx.engine._cheerCountValue(c, ctx.playerIdx) * 20;
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['風真いろは', 'AZKi'], tags: ['秘密結社holoX', '0期生'] },
  },
};
