/** 宝鐘マリン (hBP02-003) 推しホロメン・赤 */
export default {
  number: 'hBP02-003',
  ai: { roleTags: ['comboPiece', 'removal'], synergyWith: { names: ['宝鐘マリン'], tags: ['3期生'] } },
  oshiSkill: {
    name: 'Ahoy!',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !engine._stageHolomems(p).some((h) =>
        h.bloomedTurn === engine.state.turn
        && (h.stack[0].tags || []).includes('3期生')
        && p.hand.some((c) => engine._canBloom(h, c, { ignorePlacedThisTurn: true, ignoreBloomedThisTurn: true, ownerIdx })));
    },
    *run(ctx) {
      const matches = (e) => e.holomem.bloomedTurn === ctx.state.turn
        && ctx.hasTag(e.top, '3期生')
        && ctx.player.hand.some((c) => ctx.canReBloom(e.holomem, c));
      const valid = ctx.holomems('self', matches);
      if (valid.length === 0) return;
      const entry = valid.length === 1
        ? valid[0]
        : yield ctx.chooseHolomem({ side: 'self', filter: matches, title: 'もう1回Bloomさせる#3期生ホロメンを選択' });
      if (entry) yield* ctx.reBloom(entry.holomem, { title: `${entry.top.name} をもう1回Bloomするホロメンを選択`, optional: false });
    },
  },
  spOshiSkill: {
    name: '出航～！',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      if (!p.center || !engine._nameIs(p.center.stack[0], '宝鐘マリン') || p.center.stack.length <= 1) return true;
      const opp = engine.state.players[1 - ownerIdx];
      return !(opp.center || opp.collab);
    },
    *run(ctx) {
      const center = ctx.player.center;
      if (!center || !ctx.nameIs(center.stack[0], '宝鐘マリン')) return;
      const amount = (center.stack.length - 1) * 50;
      if (amount <= 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount,
        title: `特殊ダメージ${amount}を与える相手のセンターorコラボホロメンを選択`,
      });
    },
  },
};
