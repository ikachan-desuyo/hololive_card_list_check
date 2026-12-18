/** 一条莉々華 (hBP04-003) 推しホロメン */
export default {
  number: 'hBP04-003',
  ai: { roleTags: ['removal', 'search'], synergyWith: { names: ['一条莉々華', '限界飯'], tags: ['ReGLOSS'] } },
  oshiSkill: {
    name: 'Reach the top！',
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !!(p.center && (p.center.stack[0].tags || []).includes('ReGLOSS'));
    },
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[1 - ownerIdx].collab;
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, side: 'opp', amount: 50, select: 'unique' });
    },
  },
  onDownOshiSkill: {
    cost: 1,
    sp: true,
    title: 'SP推しスキル「かわいい！ ポジティブ！ ジーニアス！」: 〈一条莉々華〉と〈限界飯〉をデッキから手札に加えますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && !p.usedSpOshiSkillThisGame
        && p.holoPower.length >= 1
        && engine._nameIs(downedHolomem.stack[0], '一条莉々華');
    },
    *run(ctx) {
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { name: '一条莉々華' }, title: 'デッキから公開して手札に加える〈一条莉々華〉を選択' },
          { match: { name: '限界飯' }, title: 'デッキから公開して手札に加える〈限界飯〉を選択' },
        ],
      });
    },
  },
};
