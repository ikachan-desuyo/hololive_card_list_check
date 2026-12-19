/**
 * オーロ・クロニー (hBP07-050) 青・Debut・HP130
 * コラボエフェクト「この日が来た！」: 後攻1T目なら自センター〈オーロ・クロニー〉を手札の1stでBloom可
 */
export default {
  number: 'hBP07-050',
  ai: { collabValue: ({ engine, player }) => {
    const i = engine.state.players.indexOf(player);
    if (!(engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1)) return 0;
    const c = player.center;
    if (!c || !engine._nameIs(c.stack[0], 'オーロ・クロニー')) return 0;
    const canBloom = player.hand.some((card) => card.kind === 'holomen' && engine._hasBloomLevel(card, '1st') && engine._canBloom(c, card, { ignoreFirstTurn: true }));
    return canBloom ? 70 : 0;
  } },
  collabEffect: {
    name: 'この日が来た！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      const centerEntry = ctx.findHolomems('self', { zone: 'center', name: 'オーロ・クロニー' })[0];
      if (!centerEntry) return;
      const center = centerEntry.holomem;
      const candidates = ctx.player.hand.filter(
        (c) => c.kind === 'holomen' && ctx.isBloomLevel(c, '1st') && ctx.engine._canBloom(center, c, { ignoreFirstTurn: true }),
      );
      if (candidates.length === 0) return;
      const card = yield ctx.chooseCard({
        cards: candidates,
        title: 'センターをBloomさせる手札の1stホロメンを選択（任意）',
        optional: true,
        skipLabel: 'Bloomしない',
      });
      if (!card) return;
      ctx.removeFromHand(card);
      center.stack.unshift(card);
      center.bloomedTurn = ctx.state.turn;
      ctx.log(`${center.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にBloom（コラボエフェクト）`);
      const def = ctx.engine.registry.get(card.number)?.bloomEffect;
      if (def) {
        const bctx = ctx.engine._effectContext(ctx.playerIdx, { sourceCard: card, sourceHolomem: center });
        if (!def.canUse || def.canUse(bctx)) {
          ctx.log(`《ブルームエフェクト》${def.name}`);
          yield* def.run(bctx);
        }
      }
    },
  },
};
