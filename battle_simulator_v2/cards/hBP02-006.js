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
    ai: {
      value({ engine, idx, player }) {
        const targets = engine._stageHolomems(player).filter((h) => (h.stack[0].tags || []).includes('ID2期生'));
        const can2nd = player.archive.some((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, '2nd') && targets.some((h) => engine._canBloom(h, c)));
        const canAny = can2nd || player.archive.some((c) => c.kind === 'holomen' && targets.some((h) => engine._canBloom(h, c)));
        if (!canAny) return -12;
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4 && !can2nd) return -10;
        return can2nd ? 46 : 26;
      },
    },
    *run(ctx) {
      yield* ctx.bloomFromArchiveFlow({
        targetFilter: (e) => ctx.hasTag(e.top, 'ID2期生'),
        optional: false,
      });
    },
  },
  spOshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (p.deck.length === 0) return true;
      const stage = engine._stageHolomems(p);
      const hasArchiveTarget = p.archive.some((c) => c.kind === 'holomen' && stage.some((h) => engine._canBloom(h, c)));
      const hasHandTarget = p.hand.some((c) => c.kind === 'holomen' && stage.some((h) => engine._canBloom(h, c)));
      return !hasArchiveTarget && !hasHandTarget;
    },
    ai: {
      value({ engine, player }) {
        if (player.deck.length === 0) return -12;
        const stage = engine._stageHolomems(player);
        const archMatches = player.archive.filter((c) => c.kind === 'holomen' && stage.some((h) => engine._canBloom(h, c)));
        const handMatches = player.hand.filter((c) => c.kind === 'holomen' && stage.some((h) => engine._canBloom(h, c)));
        if (archMatches.length === 0 && handMatches.length === 0) return -12;
        const id2Targets = stage.filter((h) => (h.stack[0].tags || []).includes('ID2期生'));
        const canZombieRevive2nd = player.archive.some((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, '2nd') && id2Targets.some((h) => engine._canBloom(h, c)));
        if (canZombieRevive2nd) return 28; // 再利用可能な通常推しスキル(46)を先に使う
        const has2ndCombo = archMatches.some((c) => engine._hasBloomLevel(c, '2nd')) || handMatches.some((c) => engine._hasBloomLevel(c, '2nd'));
        return has2ndCombo ? 48 : 32;
      },
    },
    *run(ctx) {
      ctx.draw(4);
      const take = Math.min(2, ctx.player.hand.length);
      if (take > 0) {
        yield* ctx.payCost({
          type: 'hand',
          min: take,
          max: take,
          ability: false,
          discardForArchiveBloom: true,
          title: 'アーカイブする手札を選択（2枚）',
        });
      }
      yield* ctx.bloomFromArchiveFlow({ optional: true, bloomSourceSkill: 'SP推しスキル:蘇るオリー' });
    },
  },
};
