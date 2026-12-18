/** ロボ子さん (hBP06-065) 紫・1st・Buzz */
export default {
  number: 'hBP06-065',
  ai: { roleTags: ['removal', 'ramp'] },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    return (owner?.downedCardsLastOppTurn || []).length > 0 ? [{ color: '無色', amount: 1 }] : [];
  },
  triggers: {
    *onArtsUse(ctx) {
      const h = ctx.sourceHolomem;
      if (!h || h.stack.length <= 1 || !ctx.isBloomLevel(h.stack[1], '1st')) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        side: 'opp',
        amount: 50,
        title: '特殊ダメージ50を与える相手ホロメンを選択（センターかコラボ）',
      });
    },
  },
};
