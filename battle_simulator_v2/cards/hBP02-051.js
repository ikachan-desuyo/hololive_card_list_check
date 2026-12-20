/** クレイジー・オリー (hBP02-051) 紫・1st */
export default {
  number: 'hBP02-051',
  ai: {
    roleTags: ['comboPiece', 'recycle'],
    synergyWith: { tags: ['ID2期生'] },
    bloomValue: ({ engine, idx, player }) => {
      if (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP02-051:限界化' && m.ownerIdx === idx)) return 0;
      const debutId2 = engine._stageHolomems(player).filter((h) => engine._hasBloomLevel(h, 'Debut') && (h.stack[0].tags || []).includes('ID2期生'));
      const hasTarget = player.archive.some((c) => c.kind === 'holomen' && debutId2.some((h) => engine._canBloom(h, c)));
      return hasTarget ? 32 : 0;
    },
  },
  bloomEffect: {
    name: '限界化！！',
    *run(ctx) {
      const key = 'hBP02-051:限界化';
      if (ctx.oncePerTurnUsed(key)) return;
      const done = yield* ctx.bloomFromArchiveFlow({
        targetFilter: (e) => ctx.isBloomLevel(e.holomem, 'Debut') && ctx.hasTag(e.top, 'ID2期生'),
        optional: true,
      });
      if (done) ctx.markOncePerTurn(key);
    },
  },
};
