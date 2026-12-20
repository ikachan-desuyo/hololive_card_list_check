/** 大空スバル (hSD19-001) 推しホロメン・黄 */
export default {
  number: 'hSD19-001',
  ai: { roleTags: ['recycle', 'ramp'] },
  oshiSkill: {
    name: 'ごめんｹﾄﾞ',
    aiSkip: (eng, idx) => !eng.state.players[idx].archive.some((c) => c.kind === 'holomen'),
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({ match: { kind: 'holomen' }, count: 1, title: '手札に戻すホロメンをアーカイブから選択' });
    },
  },
  spOshiSkill: {
    name: 'おさんぽスバル',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      return !p.archive.some((c) => c.kind === 'cheer') || !eng._stageHolomems(p).some((h) => eng._nameIs(h.stack[0], '大空スバル'));
    },
    ai: {
      value({ engine, player }) {
        const cheers = player.archive.filter((c) => c.kind === 'cheer').length;
        const hosts = engine._stageHolomems(player).filter((h) => engine._nameIs(h.stack[0], '大空スバル')).length;
        if (cheers === 0 || hosts === 0) return -10;
        return 16 + Math.min(2, cheers, hosts) * 14;
      },
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({ target: { name: '大空スバル' }, min: 1, max: 2, eachTarget: true, title: '〈大空スバル〉に送るエールをアーカイブから選択' });
    },
  },
};
