/** 凸待ち (hBP03-088) サポート・イベント・LIMITED */
export default {
  number: 'hBP03-088',
  ai: {
    roleTags: ['disrupt'],
    supportValue({ engine, player }) {
      const opp = engine.state.players.find((p) => p !== player);
      if (!opp || player.life.length >= opp.life.length) return 0;
      return !opp.collab && opp.back.length > 0 ? 18 : 0;
    },
  },
  support: {
    canUse(ctx) {
      if (ctx.player.life.length >= ctx.opponent.life.length) return false;
      return !ctx.opponent.collab && ctx.holomems('opp', { zone: 'back' }).length > 0;
    },
    *run(ctx) {
      if (ctx.opponent.collab) return;
      if (ctx.holomems('opp', { zone: 'back' }).length === 0) return;
      const entry = yield ctx.opponentChoosesHolomem({
        filter: (e) => e.pos.zone === 'back',
        title: 'コラボポジションに移動させるバックホロメンを選ぶ（凸待ち）',
      });
      if (entry) ctx.moveToCollabOwner(entry.holomem);
    },
  },
};
