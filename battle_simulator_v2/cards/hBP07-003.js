/**
 * 大神ミオ (hBP07-003) 推しホロメン・緑
 * 推しスキル「神札の導き」[-1][T1]: デッキ上2枚→1枚手札・残り上戻し
 * SP推しスキル「みんなのママ」[-2][G1]: デッキ上6枚→3枚手札・残り好きな順で上戻し＋自全員HP50回復
 */
export default {
  number: 'hBP07-003',
  oshiSkill: {
    name: '神札の導き',
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    ai: {
      value({ player }) {
        if (player.deck.length === 0) return -20;
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 3 && player.hand.length >= 4) return -10;
        return 38;
      },
    },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 2, pick: 1, upTo: false, dest: 'hand', rest: 'top', orderRest: false,
        title: '手札に加えるカード1枚を選択',
      });
    },
  },
  spOshiSkill: {
    name: 'みんなのママ',
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      return p.deck.length === 0 && !engine._stageHolomems(p).some((h) => h.damage > 0);
    },
    ai: { value: 90 },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 6, pick: 3, upTo: false, dest: 'hand', rest: 'top', orderRest: true,
        title: '手札に加えるカードを選択（3枚）',
      });
      yield* ctx.healTargets({ target: {}, amount: 50, select: 'all' });
    },
  },
};
