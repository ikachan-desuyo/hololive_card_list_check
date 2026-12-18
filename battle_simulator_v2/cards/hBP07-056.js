/**
 * オーロ・クロニー (hBP07-056) 青・2nd・HP200
 * ギフト「時界を統べし者」: [センター限定]自パフォーマンス開始時、自身以外の〈オーロ・クロニー〉を下スタックでBloom可
 * アーツ「You're not ready for me.」(80+): 自エール1枚を他の#Promiseへ付け替え可／推し〈オーロ・クロニー〉なら+100
 */
export default {
  number: 'hBP07-056',
  triggers: {
    *onPerformanceStepStart(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx || !ctx.inSourceZone('center')) return;
      const self = ctx.sourceHolomem;
      if (!ctx.nameIs(self.stack[0], 'オーロ・クロニー')) return;
      const bloomCards = self.stack.slice(1).filter((c) => c.kind === 'holomen');
      if (bloomCards.length === 0) return;
      const matches = (e) => e.holomem !== self && ctx.nameIs(e.top, 'オーロ・クロニー')
        && bloomCards.some((c) => ctx.engine._canBloomIgnoreName(e.holomem, c));
      if (ctx.holomems('self', matches).length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self', filter: matches, optional: true,
        title: 'Bloomさせる別の〈オーロ・クロニー〉を選択（任意）',
      });
      if (!entry) return;
      const target = entry.holomem;
      const card = yield ctx.chooseCard({
        cards: bloomCards.filter((c) => ctx.engine._canBloomIgnoreName(target, c)),
        optional: true, skipLabel: 'Bloomしない',
        title: '重なっているホロメンから使うカードを選択（任意）',
      });
      if (!card) return;
      const i = self.stack.indexOf(card);
      if (i === -1) return;
      self.stack.splice(i, 1);
      target.stack.unshift(card);
      target.bloomedTurn = ctx.state.turn;
      ctx.log(`時界を統べし者: ${target.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にBloom（重なりを使用）`);
      const def = ctx.engine.registry.get(card.number)?.bloomEffect;
      if (def) {
        const bctx = ctx.engine._effectContext(ctx.playerIdx, { sourceCard: card, sourceHolomem: target });
        if (!def.canUse || def.canUse(bctx)) {
          ctx.log(`《ブルームエフェクト》${def.name}`);
          yield* def.run(bctx);
        }
      }
    },
  },
  arts: {
    "You're not ready for me.": {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true, tag: 'Promise' },
          count: 1,
          optional: true,
          title: '付け替えるエールを選択',
        });
      },
      dmgBonus: (ctx) => (ctx.player.oshi && ctx.nameIs(ctx.player.oshi, 'オーロ・クロニー') ? 100 : 0),
    },
  },
};
