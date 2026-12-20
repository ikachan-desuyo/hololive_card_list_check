/** miComet (hBP05-040) 赤・1st */
export default {
  number: 'hBP05-040',
  ai: { roleTags: ['comboPiece', 'ramp'], synergyWith: { names: ['さくらみこ', '星街すいせい'] }, collabValue: ({ engine, player }) => (player.life.length <= 3 && player.center && player.center.bloomedTurn === engine.state.turn && (engine._nameIs(player.center.stack[0], 'さくらみこ') || engine._nameIs(player.center.stack[0], '星街すいせい')) && player.hand.some((c) => c.kind === 'holomen' && engine._canBloom(player.center, c, { ignorePlacedThisTurn: true, ignoreBloomedThisTurn: true })) ? 38 : 0), },
  collabEffect: {
    name: 'ビジネスフレンド',
    *run(ctx) {
      if (ctx.player.life.length > 3) return;
      const center = ctx.player.center;
      if (!center || center.bloomedTurn !== ctx.state.turn) return;
      const top = center.stack[0];
      if (!ctx.nameIs(top, 'さくらみこ') && !ctx.nameIs(top, '星街すいせい')) return;
      yield* ctx.reBloom(center, { title: `${top.name} をもう1回Bloomするホロメンを選択`, optional: true });
    },
  },
  arts: {
    'ビジネスパートナー': {
      *run(ctx) {
        yield* ctx.moveCheers({ from: { self: true }, to: { zone: 'back', excludeSelf: true }, count: 1, optional: true });
      },
    },
  },
};
