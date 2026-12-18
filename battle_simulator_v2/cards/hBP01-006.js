/** 小鳥遊キアラ (hBP01-006) 推しホロメン・赤 */
export default {
  number: 'hBP01-006',
  ai: { roleTags: ['recycle', 'wall'] },
  oshiSkill: {
    name: 'フェニックステール',
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].archive.some((c) => c.kind === 'holomen');
    },
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' },
        title: 'アーカイブのホロメン1枚を手札に戻す',
      });
    },
  },
  onDownOshiSkill: {
    sp: true,
    cost: 2,
    title: 'SP推しスキル「Rise from the ashes」: 減るライフ-1し、重なっているホロメンすべてを手札に戻しますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && !p.usedSpOshiSkillThisGame
        && p.holoPower.length >= 2
        && engine._hasColor(downedHolomem, '赤');
    },
    *run(ctx) {
      const downed = ctx.downedHolomem;
      if (!downed) return;
      downed.lifeReductionOnDown = (downed.lifeReductionOnDown || 0) + 1;
      ctx.log('SP推しスキル「Rise from the ashes」: このダウンで減るライフ-1');
      const cards = [...downed.stack];
      downed.stack.length = 0;
      for (const c of cards) ctx.addToHand(c);
      ctx.log(`重なっているホロメン${cards.length}枚を手札に戻した`);
    },
  },
};
