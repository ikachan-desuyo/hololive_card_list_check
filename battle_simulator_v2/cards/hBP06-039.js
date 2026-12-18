/** 百鬼あやめ (hBP06-039) 赤・2nd */
export default {
  number: 'hBP06-039',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['百鬼あやめ'] } },
  auraDamageImmune(src, _target, _zone, engine, kind) {
    if (kind !== 'arts' || engine._zoneOf(src) !== 'center') return false;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return false;
    return !!(engine.state.players[ownerIdx].collab && !engine.state.players[1 - ownerIdx].collab);
  },
  arts: {
    '百鬼乱舞 -朧月-': {
      canUse: (ctx) => !(ctx.inSourceZone('collab') && ctx.player.life.length > 2),
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '百鬼あやめ')) return;
        const max = Math.min(3, ctx.player.cheerDeck.length);
        if (max <= 0) return;
        const declared = yield {
          kind: 'choose',
          player: ctx.playerIdx,
          title: 'エールデッキの上から何枚アーカイブしますか？（このアーツ+40/枚）',
          buildOptions: () => [
            { id: 'n_0', label: 'アーカイブしない', value: 0 },
            ...Array.from({ length: max }, (_, i) => ({ id: `n_${i + 1}`, label: `${i + 1}枚`, value: i + 1 })),
          ],
        };
        if (!declared) return;
        const archived = ctx.archiveCheerDeckTop(declared);
        if (archived.length > 0) ctx.addArtBonus(archived.length * 40, `エール${archived.length}枚アーカイブ`);
      },
    },
  },
};
