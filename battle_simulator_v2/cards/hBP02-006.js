/** クレイジー・オリー (hBP02-006) 推しホロメン・紫 */
export default {
  number: 'hBP02-006',
  ai: { roleTags: ['draw', 'recycle'], synergyWith: { tags: ['ID2期生'] } },
  oshiSkill: {
    // Q260: コストでアーカイブするホロパワー中のホロメンも選択できるため canUse では弾かない
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const targets = engine._stageHolomems(p).filter((h) => (h.stack[0].tags || []).includes('ID2期生'));
      return !p.archive.some((card) => card.kind === 'holomen' && targets.some((h) => engine._canBloom(h, card)));
    },
    *run(ctx) {
      yield* ctx.bloomFromArchiveFlow({
        targetFilter: (e) => ctx.hasTag(e.top, 'ID2期生'),
        optional: false,
      });
    },
  },
  spOshiSkill: {
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    *run(ctx) {
      ctx.draw(4);
      const take = Math.min(2, ctx.player.hand.length);
      if (take > 0) {
        yield* ctx.payCost({
          type: 'hand',
          min: take,
          max: take,
          ability: false,
          title: 'アーカイブする手札を選択（2枚）',
        });
      }
      yield* ctx.bloomFromArchiveFlow({ optional: true, bloomSourceSkill: 'SP推しスキル:蘇るオリー' });
    },
  },
};
