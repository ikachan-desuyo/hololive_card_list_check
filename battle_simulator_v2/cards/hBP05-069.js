/** 白上フブキ (hBP05-069) 黄・1st */
export default {
  number: 'hBP05-069',
  ai: { roleTags: ['wall', 'ramp'] },
  auraDamageImmune(src, target, zone, engine, _kind, attacker) {
    if (src !== target || zone !== 'back') return false;
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    if (attacker && owner && engine._stageHolomems(owner).includes(attacker)) return false;
    return true;
  },
  arts: {
    '満点じゃい！': {
      *run(ctx) {
        if (!ctx.sourceHolomem || ctx.player.cheerDeck.length === 0) return;
        if (yield ctx.confirm('エールデッキの上から1枚をこのホロメンに送りますか？', '送る', '送らない')) {
          ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
        }
      },
    },
  },
};
