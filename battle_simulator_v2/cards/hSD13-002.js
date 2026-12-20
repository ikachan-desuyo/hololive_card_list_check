/** ジジ・ムリン (hSD13-002) 推しホロメン・黄 */
export default {
  number: 'hSD13-002',
  ai: { roleTags: ['disrupt', 'ramp'] },
  oshiSkill: {
    name: 'Boat Goes Binted',
    aiSkip: (eng, idx) => { const opp = eng.state.players[1 - idx]; return !opp.center || !opp.collab; },
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4 ? -10 : 22),
    },
    *run(ctx) {
      yield* ctx.swapStage('opp', { zone: 'center' }, { zone: 'collab' });
    },
  },
  spOshiSkill: {
    name: '自由奔放な『追跡者』',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      return (eng._stageCount(p) >= 6 || p.deck.length === 0) && !p.archive.some((c) => c.kind === 'cheer');
    },
    ai: {
      value({ engine, player }) {
        const cheers = player.archive.filter((c) => c.kind === 'cheer').length;
        const canSpawn = engine._stageCount(player) < 6 && player.deck.length > 0;
        if (!canSpawn && cheers === 0) return -10;
        return (canSpawn ? 38 : 0) + Math.min(4, cheers) * 8;
      },
    },
    *run(ctx) {
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: '2nd', name: 'ジジ・ムリン' },
        count: 2, triggerEnter: true,
        title: 'ステージに出す 2nd〈ジジ・ムリン〉を選択',
      });
      const members = ctx.holomems('self');
      if (members.length > 0) {
        yield* ctx.sendCheerFromArchive({
          target: { only: members.map((e) => e.holomem) },
          count: members.length, eachTarget: true,
        });
      }
    },
  },
};
