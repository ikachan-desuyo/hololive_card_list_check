/** ブルームステージ (hBP06-090) サポート・イベント・LIMITED */
const canBloomStageTarget = (ctx) => (e) => e.holomem.bloomedTurn === ctx.state.turn
  && ctx.isBloomLevel(e.holomem, '1st')
  && !!e.holomem.stack[1] && ctx.isBloomLevel(e.holomem.stack[1], 'Debut')
  && ctx.player.hand.some((c) => ctx.canReBloom(e.holomem, c));

export default {
  number: 'hBP06-090',
  ai: {
    roleTags: ['draw', 'comboPiece'],
    supportValue: ({ player }) => (player.hand?.length ?? 7) <= 4 ? 24 : 14,
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0
      || (ctx.player.life.length <= 4 && ctx.holomems('self', canBloomStageTarget(ctx)).length > 0),
    *run(ctx) {
      ctx.draw(2);
      if (ctx.player.life.length > 4) return;
      const matches = canBloomStageTarget(ctx);
      const valid = ctx.holomems('self', matches);
      if (valid.length === 0) return;
      const entry = valid.length === 1
        ? valid[0]
        : yield ctx.chooseHolomem({ side: 'self', filter: matches, title: 'もう1回Bloomする1stホロメンを選択', optional: true });
      if (entry) yield* ctx.reBloom(entry.holomem, { title: `${entry.top.name} をもう1回Bloomするホロメンを選択`, optional: true });
    },
  },
};
