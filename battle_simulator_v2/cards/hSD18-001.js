/** 森カリオペ (hSD18-001) 推しホロメン・紫 */
export default {
  number: 'hSD18-001',
  ai: { roleTags: ['draw', 'finisher'] },
  oshiSkill: {
    name: 'ライミング',
    aiSkip: (eng, idx) => eng.state.players[idx].deck.length === 0,
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, dest: 'archive' });
      ctx.draw(1);
    },
  },
  spOshiSkill: {
    name: '世界を繋げるラップ',
    aiSkip: (eng, idx) => eng.state.players[idx].archive.filter((c) => c?.kind === 'holomen').length < 6,
    *run(ctx) {
      if (ctx.countCards('archive', { kind: 'holomen' }) < 6) return;
      yield* ctx.addTurnBuff({ target: { name: '森カリオペ' }, select: 'all', kind: 'artsPlus', amount: 30, description: 'このターンの間、自分の〈森カリオペ〉全員のアーツ+30' });
    },
  },
};
