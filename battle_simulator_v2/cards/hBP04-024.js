/** 儒烏風亭らでん (hBP04-024) 緑・1st */
export default {
  number: 'hBP04-024',
  ai: { roleTags: ['wall', 'ramp'] },
  auraDamageImmune(src, target, zone, engine) {
    if (src !== target || zone !== 'center') return false;
    const s = engine.state;
    if (s.step !== 'main') return false;
    const owner = s.players.findIndex((p) => engine._stageHolomems(p).includes(target));
    return owner >= 0 && s.turnPlayer !== owner;
  },
  arts: {
    '喝采反芻': {
      *run(ctx) {
        if (!ctx.sourceHolomem) return;
        yield* ctx.sendCheerFromArchive({
          target: { self: true },
          count: 1,
          optional: true,
          title: 'このホロメンに送るエールを選択（アーカイブ・任意）',
        });
      },
    },
  },
};
